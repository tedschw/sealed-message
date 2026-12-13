export const DEFAULT_POLICY_WORDS=['weapon','bomb','explosive','ammunition','firearm','rifle','pistol','grenade','detonator','poison','malware','ransomware','phishing','botnet','keylogger','rootkit','spyware','trojan','exploit','backdoor','credential','password','secret','token','ssn','passport','extortion','blackmail','sabotage','assassinate','terrorism','contraband'];
export function initUI(callbacks={}){
  const $=id=>document.getElementById(id),state={busy:false,ready:false,envelope:false,receipt:null,pending:null,words:[...DEFAULT_POLICY_WORDS]},attacks=['alter-ciphertext','replay','wrong-policy','false-claim'];
  const put=(id,v)=>{$(id).textContent=v??'—';},open=id=>{if(!$(id).open)$(id).showModal();};
  const messageError=()=>{const m=$('message-input').value;return /[^\x09\x0a\x0d\x20-\x7e]/.test(m)?'Use printable ASCII, spaces or line breaks.':m.length>64?'Keep the message to 64 characters.':(m.match(/[a-z0-9]+/gi)||[]).some(t=>t.length>16)?'Each alphanumeric word may contain at most 16 characters.':'';};
  const valid=()=>!!$('message-input').value&&!messageError();
  function controls(){
    $('generate-session').disabled=state.busy;$('compose-button').disabled=state.busy||!state.ready||!valid();
    for(const id of ['message-input','sample-allowed','sample-violation','policy-button'])$(id).disabled=state.busy;
    for(const k of attacks)$('attack-'+k).disabled=state.busy||!state.envelope;
    for(const id of ['receipt-button','download-receipt'])$(id).disabled=state.busy||!state.receipt;
    $('consent-submit').disabled=state.busy||!$('consent-accepted').checked;
  }
  function dictionary(){put('policy-count',state.words.length);$('policy-words').value=state.words.join(', ');put('consent-policy-words',state.words.join(' · '));}
  function refresh(){const err=messageError();put('message-counter',$('message-input').value.length+' / 64');put('alice-preview',$('message-input').value||'Your draft will appear here.');put('message-error',err);$('message-error').hidden=!err;$('message-input').setAttribute('aria-invalid',String(!!err));state.pending=null;controls();}
  async function call(name,...args){try{return await callbacks[name]?.(...args);}catch(e){ui.setBusy(false);ui.setResult({kind:'error',title:'The action could not complete',detail:e.message});}}
  const ui={
    setSession({ready=true,sessionId,alicePublicKey,joePublicKey}={}){state.ready=ready;put('session-status',ready?'Session ready':'Ready to begin');for(const [id,v]of[['session-id',sessionId],['alice-key',alicePublicKey],['joe-key',joePublicKey]])if(v!=null){put(id,v);$(id).title=v;}controls();},
    setMessage(v){$('message-input').value=v;refresh();},getMessage:()=>$('message-input').value,getPolicyWords:()=>[...state.words],
    setPolicy({words,policyId}={}){if(words){state.words=[...words];state.pending=null;dictionary();}if(policyId){put('policy-id',policyId);$('policy-id').title=policyId;put('consent-policy-id','Policy SHA-256: '+policyId);}},
    setBusy(v,status){state.busy=!!v;document.querySelector('.workspace').setAttribute('aria-busy',String(state.busy));put('session-status',status||(state.ready?'Session ready':'Ready to begin'));controls();},
    setProofProgress(active,stage='Preparing encrypted message…'){$('proof-progress').hidden=!active;$('proof-spinner').hidden=!active;put('proof-progress-stage',stage);$('proof-progress-bar').removeAttribute('value');},
    setStage(role,{status='idle',title,detail}={}){$(role+'-card').dataset.state=status;put(role+'-status',title||'Waiting');if(detail!=null)put(role+'-detail',detail);},
    setEnvelope({ciphertext,nonce,policyId,signature}={}){state.envelope=ciphertext!=null;put('ciphertext-output',ciphertext||'The sealed envelope will appear here.');put('nonce-output',nonce);put('policy-id',policyId);put('signature-output',signature||'No signature yet.');controls();},
    setTimings(v={}){for(const [id,key]of[['prove-timing','proveMs'],['verify-timing','verifyMs'],['encrypt-timing','encryptMs']])put(id,typeof v[key]==='number'?(v[key]/1000).toFixed(2)+'s':'—');},
    setJoeMessage(v){put('joe-message',v??'No message delivered yet.');$('joe-message').classList.toggle('empty',v==null);$('joe-delivery-note').hidden=v==null;},
    setReceipt(v){state.receipt=v;put('receipt-output',v?JSON.stringify(v,null,2):'No receipt yet.');controls();},
    setResult({kind='info',title,detail}={}){$('result-banner').hidden=!title&&!detail;$('result-banner').dataset.kind=kind;put('result-title',title||'');put('result-detail',detail||'');}
  };
  $('generate-session').onclick=()=>call('onGenerateSession');$('message-input').oninput=refresh;
  $('sample-allowed').onclick=()=>ui.setMessage('Please bring the blue notebook to our meeting.');$('sample-violation').onclick=()=>ui.setMessage('Bring the bomb disposal training notes.');
  $('policy-button').onclick=()=>{dictionary();$('policy-error').hidden=true;open('policy-dialog');};
  $('policy-form').onsubmit=async e=>{e.preventDefault();const words=[...new Set($('policy-words').value.toLowerCase().split(/[\s,]+/).filter(Boolean))].sort();const err=!words.length||words.length>256?'Choose 1–256 unique words.':words.some(w=>!/^[a-z0-9]{1,16}$/.test(w))?'Use 1–16 ASCII letters or digits per word.':'';put('policy-error',err);$('policy-error').hidden=!err;if(err)return;state.words=words;state.pending=null;dictionary();$('policy-dialog').close();await call('onPolicyChange',words);};
  $('compose-button').onclick=()=>{if(!valid()||state.busy||!state.ready)return;state.pending={message:ui.getMessage(),policyWords:[...state.words]};$('consent-accepted').checked=false;$('consent-how-it-works').open=false;$('consent-dictionary-details').open=false;dictionary();controls();open('consent-dialog');};
  $('consent-accepted').onchange=controls;
  $('consent-policy-link').onclick=e=>{e.preventDefault();$('consent-dictionary-details').open=true;$('consent-dictionary-details').scrollIntoView({block:'nearest'});};
  $('consent-form').onsubmit=async e=>{e.preventDefault();const p=state.pending;if(!p||!$('consent-accepted').checked||p.message!==ui.getMessage()||p.policyWords.join('\n')!==state.words.join('\n'))return;state.pending=null;$('consent-dialog').close();await call('onCompose',{...p,consent:{accepted:true,claim:'no-dictionary-words',acceptedAt:new Date().toISOString(),termsVersion:'sealed-message-consent-v1'}});};
  for(const kind of attacks)$('attack-'+kind).onclick=()=>{$('diagnostics-dialog').close();return call('onAttack',kind);};
  $('receipt-button').onclick=()=>open('receipt-dialog');$('download-receipt').onclick=()=>{if(!state.receipt)return;const url=URL.createObjectURL(new Blob([JSON.stringify(state.receipt,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='sealed-message-receipt.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  for(const b of document.querySelectorAll('[data-open]'))b.onclick=()=>open(b.dataset.open);
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).close();$('consent-dialog').addEventListener('close',()=>{state.pending=null;});dictionary();refresh();return ui;
}
