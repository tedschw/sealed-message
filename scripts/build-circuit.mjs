import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { buildBn128 } from 'ffjavascript';
import { zKey } from 'snarkjs';

const run=(args)=>{const p=spawnSync(process.execPath,args,{stdio:'inherit'});if(p.error)throw p.error;if(p.status!==0)throw Error('Circuit compilation failed');};
await mkdir('build',{recursive:true});await mkdir('public/proof',{recursive:true});
if(!process.argv.includes('--skip-compile'))run(['scripts/compile-circuit.mjs']);
const ptau=process.env.PTAU_PATH||'/tmp/powersOfTau28_hez_final_17.ptau';
const tau=await readFile(ptau);
const pinned='6247a3433948b35fbfae414fa5a9355bfb45f56efa7ab4929e669264a0258976741dfbe3288bfb49828e5df02c2e633df38d2245e30162ae7e3bcca5b8b49345';
if(createHash('blake2b512').update(tau).digest('hex')!==pinned)throw Error('Public ceremony parameter hash mismatch');
console.log('Public ceremony parameters verified. Creating circuit-specific demo setup.');
globalThis.curve_bn128=await buildBn128(true);
await zKey.newZKey('build/policy.r1cs',ptau,'build/initial.zkey');
console.log('Adding fresh local contribution.');
await zKey.contribute('build/initial.zkey','build/policy.zkey','Sealed Message demo setup',randomBytes(64).toString('hex'));
const vk=await zKey.exportVerificationKey('build/policy.zkey');
await writeFile('public/proof/verification-key.json',JSON.stringify(vk));
await copyFile('build/policy_js/policy.wasm','public/proof/policy.wasm');
const sha=b=>createHash('sha256').update(b).digest('hex');
const artifact=async name=>{const b=await readFile('public/proof/'+name);return {file:name,bytes:b.length,sha256:sha(b)};};
const zk=await readFile('build/policy.zkey');const chunks=[];
for(let i=0;i<zk.length;i+=8*1024*1024){const name=`policy-${chunks.length}.zkey`;await writeFile('public/proof/'+name,zk.subarray(i,i+8*1024*1024));chunks.push(await artifact(name));}
const manifest={version:1,scheme:'Groth16 / BN254 (classical)',setup:'Public Hermez Powers of Tau 17 plus fresh local circuit-specific contribution. Demo setup; trust the local setup environment.',ptau:{source:'https://circom.info/powersOfTau28_hez_final_17.ptau',blake2b512:pinned},compiler:'circom2 0.2.22 / Circom 2.2.2',circuitSha256:sha(await readFile('circuits/policy.circom')),wasm:await artifact('policy.wasm'),verificationKey:await artifact('verification-key.json'),zkey:{bytes:zk.length,sha256:sha(zk),chunks}};
await writeFile('public/proof/manifest.json',JSON.stringify(manifest,null,2));
await writeFile('build/policy_js/package.json','{"type":"commonjs"}');
console.log(`Proof artifacts ready: ${(zk.length/1048576).toFixed(1)} MiB, ${chunks.length} chunks.`);
