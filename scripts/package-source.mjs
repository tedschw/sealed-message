import {spawnSync} from 'node:child_process';
import {stat,rm} from 'node:fs/promises';
const listed=spawnSync('npm',['ls','--all','--omit=dev','--parseable'],{encoding:'utf8'});if(listed.error)throw listed.error;if(listed.status!==0)throw Error('Cannot enumerate runtime source');
const all=[...new Set(listed.stdout.trim().split('\n').filter(p=>p.includes('/node_modules/')).map(p=>'node_modules/'+p.split('/node_modules/').slice(1).join('/node_modules/')))];
const deps=all.filter(p=>!all.some(other=>other!==p&&p.startsWith(other+'/')));
if(deps.length<6)throw Error('Incomplete dependency source listing');
const files=['bin','src','circuits','scripts','tests','docs','index.html','vite.config.js','package.json','package-lock.json','README.md','LICENSE','THIRD_PARTY_NOTICES.md','public/favicon.svg','public/docs',...deps];
const p=spawnSync('tar',['-cJf','public/source.tar.xz',...files],{stdio:'inherit'});if(p.error)throw p.error;if(p.status!==0)throw Error('Source packaging failed');
const s=await stat('public/source.tar.xz');if(s.size>24*1024*1024)throw Error('Source archive exceeds static hosting limit');await rm('public/source.tar.gz',{force:true});console.log(`Corresponding source archive: ${(s.size/1048576).toFixed(1)} MiB`);
