import test,{before} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {buildPoseidon} from 'circomlibjs';import {chacha20} from '@noble/ciphers/chacha';import {u32le,encodeWord} from '../src/protocol.js';
let calculator,poseidon;const require=createRequire(import.meta.url);
before(async()=>{const builder=require('../build/policy_js/witness_calculator.js');calculator=await builder(await readFile(new URL('../build/policy_js/policy.wasm',import.meta.url)));poseidon=await buildPoseidon();});
const key=Uint8Array.from({length:32},(_,i)=>i+1),nonce=Uint8Array.from({length:12},(_,i)=>160+i);
const commit=k=>poseidon.F.toObject(poseidon(k)).toString();
function fixture(text,dict=['bomb','weapon']){const message=Array(64).fill(0);Array.from(Buffer.from(text)).forEach((n,i)=>message[i]=n);const dictionary=Array(256).fill('0');dict.forEach((w,i)=>dictionary[i]=w?encodeWord(w):'0');return{key:u32le(key),message,keyCommitment:commit(u32le(key)),nonce:u32le(nonce),ciphertext:Array.from(chacha20(key,nonce,Uint8Array.from(message),undefined,1)),length:text.length,dictionary};}
async function check(input,match){const w=await calculator.calculateWitness(input,true);assert.equal(w[1],BigInt(match));assert.deepEqual(w.slice(2,327),[input.keyCommitment,...input.nonce,...input.ciphertext,input.length,...input.dictionary].map(BigInt));}
for(const [label,text,match] of [['ordinary','ordinary friendly message',0],['lowercase','there is a bomb here',1],['uppercase','A BOMB, safely discussed.',1],['punctuation','weapon?!',1],['last byte',' '.repeat(60)+'bomb',1],['multiple','bomb and weapon',1],['whole token','bombastic weaponized bombs',0],['maximum length', '. '.repeat(32),0]])test(label,()=>check(fixture(text),match));
test('sixteen-character word in final dictionary slot',async()=>{const d=Array(255).fill('');d.push('abcdefghijklmnop');await check(fixture('ABCDEFGHIJKLMNOP!',d),1);});
test('reject malformed witnesses directly',async()=>{
  const cases=[x=>x.ciphertext[17]^=1,x=>x.keyCommitment=(BigInt(x.keyCommitment)+1n).toString(),x=>x.length=65,x=>{x.message[5]=1;x.ciphertext=Array.from(chacha20(key,nonce,Uint8Array.from(x.message),undefined,1));},x=>{x.message[0]=128;x.ciphertext=Array.from(chacha20(key,nonce,Uint8Array.from(x.message),undefined,1));},x=>{x.key[0]=4294967296;x.keyCommitment=commit(x.key);}];
  for(const mutate of cases){const x=fixture('hello');mutate(x);await assert.rejects(()=>calculator.calculateWitness(x,true));}
  await assert.rejects(()=>calculator.calculateWitness(fixture('abcdefghijklmnopq',['abcdefghijklmnop']),true));
});
