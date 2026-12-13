import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const browser=await chromium.launch({executablePath:'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message);});
  page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});
  await mkdir('test-results',{recursive:true});

  async function desktopLayout(state){
    for(const viewport of [{width:1440,height:900},{width:1366,height:768},{width:1280,height:720}]){
      await page.setViewportSize(viewport);
      const {alice,joe,relay,spinner,workspace,overflow,chatOverflow}=await page.evaluate(()=>{
        const box=id=>{const {x,y,width,height,right,bottom}=document.getElementById(id).getBoundingClientRect();return {x,y,width,height,right,bottom};};
        const {x,right}=document.querySelector('.workspace').getBoundingClientRect();
        return {alice:box('alice-card'),joe:box('joe-card'),relay:box('messaging-application-card'),spinner:box('proof-spinner'),workspace:{x,right},overflow:{x:document.documentElement.scrollWidth-innerWidth,y:document.documentElement.scrollHeight-innerHeight},chatOverflow:[...document.querySelectorAll('.chat-canvas')].map(element=>element.scrollHeight-element.clientHeight)};
      });
      const context=`${state} at ${viewport.width}×${viewport.height}`;
      assert.ok(Math.abs(alice.y-joe.y)<=1,`Alice and Joe share a row: ${context}`);
      assert.ok(alice.right<=joe.x+1,`Alice is beside Joe: ${context}`);
      assert.ok(relay.y>=Math.max(alice.bottom,joe.bottom)-1,`Application is beneath both conversations: ${context}`);
      assert.ok(Math.abs(relay.x-workspace.x)<=1&&Math.abs(relay.right-workspace.right)<=1,`Application spans the workspace: ${context}`);
      assert.ok(relay.x<=alice.x+1&&relay.right>=joe.right-1,`Application spans both phone views: ${context}`);
      if(state==='proving'){
        assert.equal(await page.locator('#proof-spinner').isVisible(),true,`Proof spinner is visible: ${context}`);
        assert.ok(spinner.x>=alice.right-1&&spinner.right<=joe.x+1,`Proof spinner is between the phones: ${context}`);
        assert.ok(spinner.y>=Math.max(alice.y,joe.y)-1&&spinner.bottom<=Math.min(alice.bottom,joe.bottom)+1,`Proof spinner fits within the phone row: ${context}`);
      }
      assert.ok(overflow.x<=1&&overflow.y<=1,`Desktop fits viewport: ${context}; overflow=${JSON.stringify(overflow)}`);
      assert.ok(chatOverflow.every(overflow=>overflow<=1),`Chat content fits without internal scrolling: ${context}; overflow=${chatOverflow}`);
      await page.screenshot({path:`test-results/${state}-${viewport.width}.png`,fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
  }

  async function assertJoeEmpty(target=page){
    assert.equal(await target.locator('#joe-message').textContent(),'No message delivered yet.');
    assert.equal(await target.locator('#joe-delivery-note').isVisible(),false);
  }

  await page.goto(process.env.DEMO_URL||'http://127.0.0.1:5173');
  assert.equal(await page.locator('#alice-card .identity h3').textContent(),'Alice');
  assert.equal(await page.locator('#joe-card .identity h3').textContent(),'Joe');
  assert.equal(await page.locator('label[for="message-input"]').textContent(),'Alice’s message to Joe');
  assert.equal(await page.locator('#message-input').evaluate(element=>element.closest('#alice-card')!==null),true);
  assert.equal(await page.locator('#joe-card textarea, #joe-card input').count(),0);
  assert.equal(await page.locator('#proof-progress').isVisible(),false);
  assert.equal(await page.locator('#proof-spinner').isVisible(),false);
  await page.fill('#message-input','See you at the cafe.');
  assert.equal(await page.locator('#alice-preview').textContent(),'See you at the cafe.');
  await page.click('#sample-allowed');
  assert.equal(await page.locator('#alice-preview').textContent(),await page.locator('#message-input').inputValue());
  await assertJoeEmpty();
  await desktopLayout('initial');
  await page.click('#generate-session');
  await page.waitForFunction(()=>document.querySelector('#session-status').textContent==='Session ready'||document.querySelector('#result-title').textContent==='The action could not complete',{},{timeout:120000});
  console.log('SESSION',await page.locator('#result-detail').textContent());
  assert.equal(await page.locator('#session-status').textContent(),'Session ready');
  await assertJoeEmpty();

  async function send(sample,{captureProof=false}={}){
    await page.click(sample);
    assert.equal(await page.locator('#alice-preview').textContent(),await page.locator('#message-input').inputValue());
    await page.click('#compose-button');
    assert.equal(await page.locator('#consent-accepted').isChecked(),false);
    assert.equal(await page.locator('#consent-submit').isDisabled(),true);
    for(const id of ['consent-how-it-works','consent-dictionary-details'])assert.equal(await page.locator('#'+id).evaluate(element=>element.open),false);
    await page.check('#consent-accepted');
    assert.equal(await page.locator('#consent-submit').isEnabled(),true);
    await page.evaluate(()=>{
      window.proofStages=[];
      window.proofStageObserver?.disconnect();
      const stage=document.getElementById('proof-progress-stage');
      window.proofStageObserver=new MutationObserver(()=>window.proofStages.push(stage.textContent));
      window.proofStageObserver.observe(stage,{childList:true,subtree:true,characterData:true});
    });
    await page.click('#consent-submit');
    await assertJoeEmpty();
    assert.equal(await page.locator('#proof-progress').isVisible(),true,'Proof activity appears immediately after authorization');
    assert.equal(await page.locator('#proof-spinner').isVisible(),true,'Proof spinner appears immediately after authorization');
    for(const preference of ['no-preference','reduce']){
      await page.emulateMedia({reducedMotion:preference});
      assert.equal(await page.locator('#proof-spinner .proof-spinner-ring').evaluate(ring=>new Promise(resolve=>{
        const before=getComputedStyle(ring).transform,start=performance.now();
        function frame(){
          const transform=getComputedStyle(ring).transform;
          if(transform!=='none'&&transform!==before)return resolve(true);
          if(performance.now()-start>1500)return resolve(false);
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      })),true,`Proof spinner visibly rotates with ${preference} motion settings`);
    }
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await page.locator('#proof-progress-bar').evaluate(element=>element instanceof HTMLProgressElement),true);
    assert.equal(await page.locator('#proof-progress-bar').getAttribute('value'),null,'Proof activity is indeterminate');
    await page.waitForFunction(()=>document.getElementById('proof-progress-stage').textContent.includes('Creating the private proof'),{},{timeout:120000});
    assert.ok(new Set(await page.evaluate(()=>window.proofStages)).size>=2,'Proof activity advances to the worker’s actual proof stage');
    if(captureProof)await desktopLayout('proving');
    await page.waitForFunction(()=>document.querySelector('.workspace').getAttribute('aria-busy')==='false',{},{timeout:240000});
    assert.equal(await page.locator('#proof-progress').isVisible(),false,'Proof activity clears after completion');
    assert.equal(await page.locator('#proof-spinner').isVisible(),false,'Proof spinner clears after completion');
    console.log('RESULT',await page.locator('#result-title').textContent(),await page.locator('#result-detail').textContent());
  }

  await send('#sample-allowed',{captureProof:true});
  assert.equal(await page.locator('#result-title').textContent(),'Promise verified. Message delivered.');
  assert.equal(await page.locator('#joe-message').textContent(),'Please bring the blue notebook to our meeting.');
  assert.equal(await page.locator('#joe-delivery-note').isVisible(),true);
  await desktopLayout('accepted');
  await page.click('#receipt-button');
  const receipt=JSON.parse(await page.locator('#receipt-output').textContent());
  assert.equal(receipt.decision.proofValid,true);
  assert.equal(receipt.decision.match,0);
  assert.equal(JSON.stringify(receipt).includes('blue notebook'),false);
  await writeFile('test-results/accepted-receipt.json',JSON.stringify(receipt,null,2));
  await page.click('[data-close="receipt-dialog"]');

  for(const kind of ['alter-ciphertext','replay','wrong-policy','false-claim']){
    await page.click('[data-open="diagnostics-dialog"]');
    await page.click('#attack-'+kind);
    assert.equal(await page.locator('#diagnostics-dialog').isVisible(),false);
    await page.waitForFunction(()=>document.querySelector('.workspace').getAttribute('aria-busy')==='false',{},{timeout:120000});
    const text=await page.locator('#result-detail').textContent();
    console.log('ATTACK',kind,text);
    assert.equal(await page.locator('#messaging-application-status').textContent(),'Rejected');
    if(kind==='replay')assert.match(text,/replay/i);
    if(['alter-ciphertext','false-claim'].includes(kind))assert.match(text,/proof is invalid/);
  }

  await send('#sample-violation');
  assert.equal(await page.locator('#result-title').textContent(),'Valid proof. Agreement violated.');
  assert.equal(await page.locator('#joe-status').textContent(),'Not delivered');
  await assertJoeEmpty();
  await desktopLayout('blocked');

  await page.setViewportSize({width:390,height:844});
  const mobile=await page.evaluate(()=>{
    const box=id=>{const {y,bottom}=document.getElementById(id).getBoundingClientRect();return {y,bottom};};
    return {alice:box('alice-card'),joe:box('joe-card'),relay:box('messaging-application-card'),overflow:document.documentElement.scrollWidth-innerWidth};
  });
  assert.ok(mobile.joe.y>=mobile.alice.bottom-1,'Joe follows Alice on mobile');
  assert.ok(mobile.relay.y>=mobile.joe.bottom-1,'Application follows both conversations on mobile');
  assert.ok(mobile.overflow<=1,'Mobile has no horizontal overflow');
  await page.screenshot({path:'test-results/mobile.png',fullPage:true});

  const failed=await browser.newPage({viewport:{width:1366,height:768}});
  failed.on('pageerror',error=>errors.push(error.message));
  await failed.route('**/proof/manifest.json',route=>route.fulfill({status:503,contentType:'text/plain',body:'Unavailable for the proof failure check'}));
  await failed.goto(process.env.DEMO_URL||'http://127.0.0.1:5173');
  await failed.click('#generate-session');
  await failed.waitForFunction(()=>document.getElementById('session-status').textContent==='Session ready',{},{timeout:120000});
  await failed.click('#compose-button');
  await failed.check('#consent-accepted');
  await failed.click('#consent-submit');
  await failed.waitForFunction(()=>document.getElementById('result-title').textContent==='The action could not complete'&&document.querySelector('.workspace').getAttribute('aria-busy')==='false',{},{timeout:120000});
  assert.match(await failed.locator('#result-detail').textContent(),/Proof manifest unavailable/);
  assert.equal(await failed.locator('#proof-progress').isVisible(),false,'Failed proof clears activity');
  assert.equal(await failed.locator('#proof-spinner').isVisible(),false,'Failed proof clears spinner');
  for(const id of ['generate-session','message-input','compose-button'])assert.equal(await failed.locator('#'+id).isEnabled(),true,`Failed proof restores ${id}`);
  await assertJoeEmpty(failed);
  await failed.screenshot({path:'test-results/proof-failure.png',fullPage:true});
  await failed.close();
  assert.deepEqual(errors,[]);
  console.log('Browser tests passed.');
}finally{
  await browser.close();
}
