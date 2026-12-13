export const FIELD=21888242871839275222246405745257275088548364400416034343698204186575808495617n;
export const utf8=s=>{if(typeof s!=='string')throw Error('Expected text');return new TextEncoder().encode(s);};
export const hex=b=>Array.from(b instanceof ArrayBuffer?new Uint8Array(b):b,n=>n.toString(16).padStart(2,'0')).join('');
export function unhex(s){if(typeof s!=='string'||s.length%2||!/^[a-f0-9]*$/.test(s))throw Error('Expected canonical hexadecimal');return Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));}
export function u32le(b){if(b.length%4)throw Error('Incomplete uint32');const v=new DataView(b.buffer,b.byteOffset,b.byteLength);return Array.from({length:b.length/4},(_,i)=>v.getUint32(4*i,true));}
export function canonical(value){
  const seen=new Set();
  function encode(v){
    if(v===null||typeof v==='string'||typeof v==='boolean')return JSON.stringify(v);
    if(typeof v==='number'){if(!Number.isSafeInteger(v))throw Error('Only safe integer protocol numbers');return JSON.stringify(v);}
    if(typeof v!=='object'||seen.has(v))throw Error('Unsupported or cyclic JSON');seen.add(v);
    let result;
    if(Array.isArray(v))result='['+Array.from({length:v.length},(_,i)=>encode(v[i])).join(',')+']';
    else{if(Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)throw Error('Expected plain JSON');if(Object.getOwnPropertySymbols(v).length)throw Error('Symbol keys unsupported');result='{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+encode(v[k])).join(',')+'}';}
    seen.delete(v);return result;
  }return encode(value);
}
export const sha256=async v=>hex(await crypto.subtle.digest('SHA-256',typeof v==='string'?utf8(v):v));
export function normalizeDictionary(input){
  const entries=typeof input==='string'?input.split(/[\s,]+/):input;if(!Array.isArray(entries))throw Error('Dictionary requires a list');
  const words=entries.map(w=>{if(typeof w!=='string')throw Error('Dictionary entries must be text');return w.trim().toLowerCase();}).filter(Boolean);
  if(words.some(w=>!/^[a-z0-9]{1,16}$/.test(w)))throw Error('Each dictionary word requires 1–16 ASCII letters or digits');
  const normalized=[...new Set(words)].sort();if(!normalized.length||normalized.length>256)throw Error('Choose 1–256 unique dictionary words');return normalized;
}
export function encodeWord(word){if(!/^[a-z0-9]{1,16}$/.test(word))throw Error('Invalid dictionary word');let v=0n;for(const c of word)v=v*128n+BigInt(c.charCodeAt(0));return v.toString();}
const encoded=words=>[...words.map(encodeWord),...Array(256-words.length).fill('0')];
export async function buildPolicy(input){const words=normalizeDictionary(input);const id=await sha256(canonical({version:1,matcher:'ascii-alphanumeric-whole-token-lowercase',maxMessageBytes:64,maxTokenBytes:16,words}));return {words,encoded:encoded(words),id};}
export function validateMessage(text){
  if(typeof text!=='string'||text.length<1||text.length>64)throw Error('Use a message of 1–64 ASCII characters');
  if(/[^\x09\x0a\x0d\x20-\x7e]/.test(text))throw Error('Only printable ASCII, tabs and line breaks are supported');
  const tokens=text.toLowerCase().match(/[a-z0-9]+/g)||[];if(tokens.some(w=>w.length>16))throw Error('Each alphanumeric word may contain at most 16 characters');
  return {text,bytes:utf8(text),length:text.length,tokens};
}
export function literalMatch(text,policy){const words=new Set(normalizeDictionary(policy.words||policy));return Number(validateMessage(text).tokens.some(t=>words.has(t)));}
function field(s){if(typeof s!=='string'||!/^(0|[1-9][0-9]*)$/.test(s)||BigInt(s)>=FIELD)throw Error('Invalid canonical public field');return s;}
export function expectedPublicSignals(match,e,policy){
  if(match!==0&&match!==1)throw Error('Match must be a bit');
  if(e.challenge.policyId!==policy.id)throw Error('Dictionary version mismatch');
  const nonce=unhex(e.challenge.nonce),cipher=unhex(e.ciphertext);
  if(nonce.length!==12||cipher.length!==64||!Number.isInteger(e.length)||e.length<1||e.length>64)throw Error('Invalid ciphertext, nonce or length');
  const words=normalizeDictionary(policy.words);if(canonical(words)!==canonical(policy.words)||canonical(encoded(words))!==canonical(policy.encoded))throw Error('Invalid policy encoding');
  return [String(match),field(e.challenge.keyCommitment),...u32le(nonce).map(String),...Array.from(cipher,String),String(e.length),...policy.encoded];
}
export function assertPublicBinding(e,policy,requiredMatch){
  const s=e?.publicSignals;if(!Array.isArray(s)||s.length!==326)throw Error('Expected 326 public signals');s.forEach(field);
  if(s[0]!=='0'&&s[0]!=='1')throw Error('Invalid match bit');const match=Number(s[0]);
  if(requiredMatch!==undefined&&match!==requiredMatch)throw Error('Unexpected public result');
  const expected=expectedPublicSignals(match,e,policy);for(let i=0;i<326;i++)if(s[i]!==expected[i])throw Error('Public signal binding mismatch at index '+i);return match;
}
