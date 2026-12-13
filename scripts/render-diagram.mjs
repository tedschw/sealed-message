import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';

// The generated SVG is a standalone image; Mermaid is only needed to regenerate it.
const bundle=process.env.MERMAID_BUNDLE;
if(!bundle)throw Error('Set MERMAID_BUNDLE to the local mermaid/dist/mermaid.min.js file. See docs/README.md.');
const source=await readFile('docs/application-flow.mmd','utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage();
  await page.route('**/*',route=>route.abort());
  await page.setContent('<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body></body></html>');
  await page.addScriptTag({path:resolve(bundle)});
  const svg=await page.evaluate(async text=>{
    mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'neutral',fontFamily:'Arial, sans-serif',sequence:{useMaxWidth:false,mirrorActors:false,wrap:true,width:220,actorMargin:90,messageMargin:40}});
    const {svg}=await mermaid.render('application-flow',text);
    const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
    if(doc.querySelector('parsererror'))throw Error('Generated diagram is not valid SVG');
    const root=doc.documentElement;
    root.setAttribute('role','img');root.setAttribute('aria-labelledby','flow-title flow-description');
    root.setAttribute('style','background:#ffffff');
    const title=doc.createElementNS('http://www.w3.org/2000/svg','title');title.id='flow-title';title.textContent='Sealed Message application process flow';
    const desc=doc.createElementNS('http://www.w3.org/2000/svg','desc');desc.id='flow-description';desc.textContent='Sequence diagram showing Alice, the Messaging Application, and Joe establishing a shared key, authorizing a dictionary check, proving and verifying an encrypted message, and either delivering it for decryption or blocking delivery.';
    root.prepend(title,desc);
    return new XMLSerializer().serializeToString(root);
  },source);
  await mkdir('public/docs',{recursive:true});await writeFile('public/docs/application-flow.svg',svg);
  console.log('Rendered public/docs/application-flow.svg');
}finally{await browser.close();}
