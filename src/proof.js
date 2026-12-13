import { Buffer } from 'buffer';
import { groth16 } from 'snarkjs';
import { buildBn128 } from 'ffjavascript';
import { hex } from './protocol.js';
globalThis.Buffer=Buffer;
let manifestPromise,proverPromise,vkPromise,curvePromise;
const digest=async b=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',b)));
async function checkedFile(spec) {
  const r=await fetch('/proof/'+spec.file);if(!r.ok)throw Error('Proof artifact unavailable: '+spec.file);
  const b=new Uint8Array(await r.arrayBuffer());
  if(b.length!==spec.bytes||await digest(b)!==spec.sha256)throw Error('Proof artifact integrity check failed');
  return b;
}
export const getManifest=()=>manifestPromise??=fetch('/proof/manifest.json').then(r=>{if(!r.ok)throw Error('Proof manifest unavailable');return r.json();});
async function curve(){curvePromise??=buildBn128(true).then(c=>{globalThis.curve_bn128=c;return c;});return curvePromise;}
export async function loadProver() {
  return proverPromise??=(async()=>{
    await curve();const m=await getManifest();
    const [wasm,parts]=await Promise.all([checkedFile(m.wasm),Promise.all(m.zkey.chunks.map(checkedFile))]);
    const zkey=new Uint8Array(m.zkey.bytes);let i=0;for(const p of parts){zkey.set(p,i);i+=p.length;}
    if(i!==m.zkey.bytes||await digest(zkey)!==m.zkey.sha256)throw Error('Proving key integrity check failed');
    return {wasm,zkey};
  })();
}
export async function prove(input) {
  const {wasm,zkey}=await loadProver();
  return groth16.fullProve(input,wasm,zkey,undefined,{sanityCheck:true},{singleThread:true});
}
export async function verifyProof(envelope) {
  await curve();vkPromise??=(async()=>JSON.parse(new TextDecoder().decode(await checkedFile((await getManifest()).verificationKey))))();
  try{return await groth16.verify(await vkPromise,envelope.publicSignals,envelope.proof);}catch{return false;}
}
