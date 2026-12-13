import {mkdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
await mkdir('build',{recursive:true});
const p=spawnSync(process.execPath,['node_modules/circom2/cli.js','circuits/policy.circom','--r1cs','--wasm','--sym','--O1','-o','build'],{stdio:'inherit'});
if(p.error)throw p.error;if(p.status!==0)throw Error('Circuit compilation failed');
await writeFile('build/policy_js/package.json','{"type":"commonjs"}');
