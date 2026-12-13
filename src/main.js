import {initUI} from './ui.js';
import {buildPolicy,validateMessage,unhex,hex} from './protocol.js';

class Participant {
  constructor(role){this.pending=new Map();this.counter=0;this.worker=new Worker(new URL('./role.worker.js',import.meta.url),{type:'module'});
    this.worker.onmessage=({data})=>{if(data.event==='progress'){ui.setStage('alice',{status:'busy',title:'Proving',detail:data.text});return;}const p=this.pending.get(data.id);if(!p)return;this.pending.delete(data.id);data.error?p.reject(Error(data.error)):p.resolve(data.result);};
    this.worker.onerror=e=>{for(const p of this.pending.values())p.reject(Error(e.message||'Cryptographic worker failed'));this.pending.clear();};
    this.ready=this.call('init',{as:role});
  }
  call(method,args={}){const id=++this.counter;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});this.worker.postMessage({id,method,args});});}
  stop(){this.worker.terminate();}
}
let alice,messagingApplication,joe,confirmation,lastEnvelope,lastReceipt,lastTimings,policy;
const ui=initUI({onGenerateSession:generate,onCompose:compose,onPolicyChange:async()=>{if(alice)await generate();else{policy=await buildPolicy(ui.getPolicyWords());ui.setPolicy({policyId:policy.id});}},onAttack:attack});
ui.setMessage('Please bring the blue notebook to our meeting.');
buildPolicy(ui.getPolicyWords()).then(p=>{policy=p;ui.setPolicy({policyId:p.id});});

async function generate(){
  ui.setBusy(true,'Generating post-quantum session keys');ui.setSession({ready:false});ui.setResult({});ui.setEnvelope({});ui.setJoeMessage(null);ui.setReceipt(null);ui.setTimings({});lastEnvelope=null;lastReceipt=null;
  try{
    alice?.stop();messagingApplication?.stop();joe?.stop();alice=new Participant('alice');messagingApplication=new Participant('messaging-application');joe=new Participant('joe');await Promise.all([alice.ready,messagingApplication.ready,joe.ready]);
    const words=ui.getPolicyWords();policy=await buildPolicy(words);const identity=await joe.call('identity');
    const transcript=await alice.call('establish',{identity,words});confirmation=await joe.call('acknowledge',{transcript,words});await messagingApplication.call('pin',{confirmation,words});
    ui.setSession({ready:true,sessionId:transcript.sessionId,alicePublicKey:transcript.alicePublicKey,joePublicKey:identity.joePublicKey});ui.setPolicy({policyId:policy.id});
    ui.setStage('alice',{status:'success',title:'Keys ready',detail:'Alice and Joe confirmed the same secret key using ML-KEM-768. Alice keeps her key inside her worker.'});
    ui.setStage('messaging-application',{status:'idle',title:'Ready to challenge',detail:'Joe signed the agreed key commitment. Messaging Application holds public keys and a dictionary, and can now issue a fresh challenge.'});
    ui.setStage('joe',{status:'idle',title:'Keys confirmed',detail:'Joe independently confirmed the shared key. He will verify accepted evidence before opening the message.'});
  }finally{ui.setBusy(false);}
}
async function compose({message,consent}){
  validateMessage(message);ui.setBusy(true,'Creating encrypted evidence');ui.setJoeMessage(null);ui.setResult({kind:'info',title:'Alice is preparing the proof',detail:'The first proof downloads about 59 MiB of public artifacts. The proof is created in Alice’s worker; Messaging Application receives no message text or secret key.'});
  try{
    const challenge=await messagingApplication.call('challenge');ui.setStage('alice',{status:'busy',title:'Proving',detail:'Binding the exact message, ciphertext, recipient key, dictionary and challenge.'});
    ui.setStage('messaging-application',{status:'idle',title:'Challenge issued',detail:'Messaging Application chose a fresh nonce. It is waiting for Alice’s signed encrypted envelope and proof.'});
    ui.setStage('joe',{status:'idle',title:'Waiting',detail:'Joe has not received this message.'});
    const {envelope,timings}=await alice.call('seal',{message,challenge,consent});lastEnvelope=envelope;lastTimings=timings;
    ui.setEnvelope({ciphertext:envelope.ciphertext,nonce:challenge.nonce,policyId:policy.id,signature:envelope.signature});
    ui.setStage('alice',{status:'success',title:'Proof created',detail:'Alice signed her no-match assertion together with the ciphertext and real zero-knowledge proof.'});
    ui.setStage('messaging-application',{status:'busy',title:'Verifying',detail:'Checking the signature, pinned public inputs, challenge freshness and proof.'});
    const result=await messagingApplication.call('verify',{envelope});await show(result,envelope);
  }finally{ui.setBusy(false);}
}
async function show(result,envelope,attackKind){
  ui.setTimings({...lastTimings,verifyMs:result.verifyMs});
  ui.setStage('messaging-application',{status:result.accepted?'success':'error',title:result.accepted?'Verified clear':result.proofValid?'Match · blocked':'Rejected',detail:result.reason});
  if(result.accepted){const opened=await joe.call('open',{envelope});ui.setJoeMessage(opened.message);ui.setStage('joe',{status:'success',title:'Decrypted',detail:'Joe independently verified the same signed proof and decrypted the exact accepted ciphertext.'});}
  else if(!attackKind){ui.setJoeMessage(null);ui.setStage('joe',{status:'idle',title:'Not delivered',detail:result.proofValid?'Messaging Application blocked delivery because the exact dictionary rule was violated.':'Messaging Application has no valid evidence authorizing delivery.'});}
  const manifest=await messagingApplication.call('manifest');
  lastReceipt={protocol:'sealed-message-v1',createdAt:new Date().toISOString(),mode:attackKind?'historical adversarial audit':'transport decision',attack:attackKind||null,decision:result,policy:{id:policy.id,words:policy.words,semantics:'Complete ASCII alphanumeric tokens, case insensitive; max 16 characters per token.'},confirmation,envelope,crypto:{keyExchange:'ML-KEM-768 + HKDF-SHA-256',envelopeSignature:'ML-DSA-65',messageEncryption:'ChaCha20-256, counter 1, signed envelope',proof:'Groth16 / BN254; classical security',setup:manifest.setup,circuitSha256:manifest.circuitSha256,verificationKeySha256:manifest.verificationKey.sha256},timings:{...lastTimings,verifyMs:result.verifyMs},disclosures:['Dictionary match bit','Message length','Public dictionary','Ciphertext and session metadata'],limitations:['Single-browser role simulation','Exact words do not establish malicious intent','Groth16 and key commitment are classical','Demo trusted setup']};
  ui.setReceipt(lastReceipt);
  ui.setResult({kind:result.accepted?'success':attackKind?'info':'error',title:attackKind?'Adversarial check: '+(result.accepted?'unexpected acceptance':'rejected'):result.accepted?'Promise verified. Message delivered.':result.proofValid?'Valid proof. Agreement violated.':'Evidence rejected.',detail:result.reason});
}
async function attack(kind){
  if(!lastEnvelope)return;ui.setBusy(true,'Testing altered evidence');
  try{
    let e=structuredClone(lastEnvelope),result;
    if(kind==='replay')result=await messagingApplication.call('verify',{envelope:e});
    else{
      if(kind==='alter-ciphertext'){const c=unhex(e.ciphertext);c[0]^=1;e.ciphertext=hex(c);e.publicSignals[5]=String(c[0]);}
      if(kind==='wrong-policy'){e.publicSignals[70]=(BigInt(e.publicSignals[70])+1n).toString();}
      if(kind==='false-claim')e.publicSignals[0]=e.publicSignals[0]==='0'?'1':'0';
      e=await alice.call('resign',{envelope:e});result=await messagingApplication.call('audit',{envelope:e});
    }
    await show(result,e,kind);
  }finally{ui.setBusy(false);}
}
