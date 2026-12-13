import './polyfills.js';
import { canonical, utf8, hex, unhex, u32le, buildPolicy, validateMessage, assertPublicBinding } from './protocol.js';
import { ml_kem768, ml_dsa65, chacha20, random, sign, checkSignature, deriveKey, commitKey, unsigned } from './crypto.js';
import { prove, verifyProof, getManifest } from './proof.js';

let role,signing,kem,key,session,policy,ack;
const usedNonces=new Set(),challenges=new Map();
const hash=async v=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof v==='string'?utf8(v):v)));
const need=r=>{if(role!==r)throw Error('Role is not authorized for this operation');};
function checkSession(e) {
  if(e.version!==1||e.challenge.sessionId!==session.sessionId||e.challenge.recipientId!==session.recipientId||e.challenge.keyCommitment!==session.keyCommitment||e.challenge.policyId!==policy.id)throw Error('Envelope does not match the pinned recipient, session, key or policy');
  if(e.claimedClear!==true||e.consent?.accepted!==true||e.consent.claim!=='no-dictionary-words'||e.consent.termsVersion!=='sealed-message-consent-v1')throw Error('The signed agreement is missing');
  if(!checkSignature(unsigned(e),e.signature,session.alicePublicKey))throw Error('Alice signature is invalid');
  assertPublicBinding(e,policy);
}
async function evaluate(e,audit=false) {
  need('messaging-application');const started=performance.now();
  const result={accepted:false,proofValid:false,match:null,audit,checks:[],reason:''};
  try {
    checkSession(e);result.checks.push('Pinned session, recipient, policy, ciphertext inputs and ML-DSA signature');
    const issued=challenges.get(e.challenge.id);
    if(!issued||canonical(issued.challenge)!==canonical(e.challenge))throw Error('Challenge was not issued by Messaging Application');
    if(!audit&&(issued.consumed||Date.now()>e.challenge.expiresAt))throw Error(issued.consumed?'Challenge replay rejected':'Challenge expired');
    if(!audit)issued.consumed=true;
    if(!await verifyProof(e))throw Error('Zero-knowledge proof is invalid for these public inputs');
    result.proofValid=true;result.match=Number(e.publicSignals[0]);result.checks.push('Groth16 proof of encryption and exact dictionary predicate');
    result.accepted=!audit&&result.match===0;
    result.reason=result.match===1?'Valid proof: dictionary match; agreement violated. Delivery blocked.':audit?'Historical proof validated; audit does not deliver.':'Valid proof: no dictionary match. Delivery authorized.';
  } catch(error){result.reason=error.message;}
  result.verifyMs=performance.now()-started;
  return result;
}
const handlers={
  async init({as}) {role=as;if(!['alice','messaging-application','joe'].includes(as))throw Error('Unknown role');return {role};},
  async identity() {
    need('joe');signing=ml_dsa65.keygen();kem=ml_kem768.keygen();
    return {joePublicKey:hex(kem.publicKey),joeSigningPublicKey:hex(signing.publicKey),recipientId:await hash(kem.publicKey)};
  },
  async establish({identity,words}) {
    need('alice');signing=ml_dsa65.keygen();policy=await buildPolicy(words);
    const encapsulation=ml_kem768.encapsulate(unhex(identity.joePublicKey));
    const sessionId=hex(random(16)),salt=hex(random(32));
    key=await deriveKey(encapsulation.sharedSecret,salt,sessionId);encapsulation.sharedSecret.fill(0);
    session={version:1,sessionId,recipientId:identity.recipientId,joePublicKey:identity.joePublicKey,joeSigningPublicKey:identity.joeSigningPublicKey,alicePublicKey:hex(signing.publicKey),capsule:hex(encapsulation.cipherText),salt,keyCommitment:await commitKey(key),policyId:policy.id};
    usedNonces.clear();return session;
  },
  async acknowledge({transcript,words}) {
    need('joe');policy=await buildPolicy(words);
    if(transcript.policyId!==policy.id||transcript.joePublicKey!==hex(kem.publicKey)||transcript.joeSigningPublicKey!==hex(signing.publicKey)||transcript.recipientId!==await hash(kem.publicKey))throw Error('Recipient identity or policy mismatch');
    const shared=ml_kem768.decapsulate(unhex(transcript.capsule),kem.secretKey);
    key=await deriveKey(shared,transcript.salt,transcript.sessionId);shared.fill(0);
    if(await commitKey(key)!==transcript.keyCommitment)throw Error('Alice and Joe key confirmation failed');
    session=transcript;ack={transcript,signature:sign(transcript,signing.secretKey)};return ack;
  },
  async pin({confirmation,words}) {
    need('messaging-application');policy=await buildPolicy(words);const t=confirmation.transcript;
    if(t.policyId!==policy.id||!checkSignature(t,confirmation.signature,t.joeSigningPublicKey)||t.recipientId!==await hash(unhex(t.joePublicKey)))throw Error('Joe key confirmation is invalid');
    session=t;ack=confirmation;challenges.clear();return {confirmed:true};
  },
  async challenge() {
    need('messaging-application');if(!session)throw Error('Session not established');
    const c={id:hex(random(16)),sessionId:session.sessionId,recipientId:session.recipientId,policyId:policy.id,keyCommitment:session.keyCommitment,nonce:hex(random(12)),expiresAt:Date.now()+300000};
    challenges.set(c.id,{challenge:c,consumed:false});return c;
  },
  async seal({message,challenge,consent}) {
    need('alice');validateMessage(message);
    if(!consent?.accepted||consent.claim!=='no-dictionary-words')throw Error('Explicit agreement is required');
    if(challenge.sessionId!==session.sessionId||challenge.policyId!==policy.id||challenge.keyCommitment!==session.keyCommitment||challenge.recipientId!==session.recipientId||challenge.expiresAt<Date.now())throw Error('Challenge does not match this session');
    if(!/^[a-f0-9]{24}$/.test(challenge.nonce)||usedNonces.has(challenge.nonce))throw Error('Encryption nonce reuse refused');
    usedNonces.add(challenge.nonce);
    const bytes=new Uint8Array(64);bytes.set(utf8(message));const nonce=unhex(challenge.nonce);
    const start=performance.now();const ciphertext=chacha20(key,nonce,bytes,undefined,1);const encryptMs=performance.now()-start;
    const input={key:u32le(key),message:Array.from(bytes),keyCommitment:session.keyCommitment,nonce:u32le(nonce),ciphertext:Array.from(ciphertext),length:message.length,dictionary:policy.encoded};
    self.postMessage({event:'progress',text:'Creating the private proof. First use downloads about 59 MiB of public proof artifacts.'});
    const pstart=performance.now();const {proof,publicSignals}=await prove(input);const proveMs=performance.now()-pstart;
    const envelope={version:1,challenge,ciphertext:hex(ciphertext),length:message.length,claimedClear:true,consent,proof,publicSignals};
    assertPublicBinding(envelope,policy);envelope.signature=sign(envelope,signing.secretKey);
    return {envelope,timings:{encryptMs,proveMs}};
  },
  async verify({envelope}) {return evaluate(envelope);},
  async audit({envelope}) {return evaluate(envelope,true);},
  async resign({envelope}) {need('alice');const e=unsigned(envelope);return {...e,signature:sign(e,signing.secretKey)};},
  async open({envelope}) {
    need('joe');checkSession(envelope);
    if(envelope.publicSignals[0]!=='0'||!await verifyProof(envelope))throw Error('Joe refused an unverified or noncompliant envelope');
    const bytes=chacha20(key,unhex(envelope.challenge.nonce),unhex(envelope.ciphertext),undefined,1);
    return {message:new TextDecoder().decode(bytes.subarray(0,envelope.length))};
  },
  async manifest(){return getManifest();}
};
self.onmessage=async({data:{id,method,args}})=>{
  try{if(!handlers[method])throw Error('Unknown operation');self.postMessage({id,result:await handlers[method](args||{})});}
  catch(error){self.postMessage({id,error:error.message});}
};
