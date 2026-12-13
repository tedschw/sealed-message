import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { chacha20 } from '@noble/ciphers/chacha';
import { buildPoseidon } from 'circomlibjs';
import { canonical, utf8, hex, unhex, u32le } from './protocol.js';

export { ml_kem768, ml_dsa65, chacha20 };
export const random = n => crypto.getRandomValues(new Uint8Array(n));
export const sign = (value, secret) => hex(ml_dsa65.sign(utf8(canonical(value)),secret));
export function checkSignature(value, signature, publicKey) {
  try { return ml_dsa65.verify(unhex(signature),utf8(canonical(value)),unhex(publicKey)); } catch { return false; }
}
export async function deriveKey(sharedSecret,salt,sessionId) {
  const k=await crypto.subtle.importKey('raw',sharedSecret,'HKDF',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:unhex(salt),info:utf8('sealed-message-v1/'+sessionId)},k,256));
}
let poseidon;
export async function commitKey(key) {
  poseidon??=await buildPoseidon();
  return poseidon.F.toObject(poseidon(u32le(key))).toString();
}
export function unsigned(envelope) { const {signature,...value}=envelope;return value; }
