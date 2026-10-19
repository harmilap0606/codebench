// Requires unconfigured app :3000, fixture-configured app :3001, test double :2358.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
await mkdir('qa',{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/local/bin/chromium',headless:true,args:['--no-sandbox']});
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++};
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1050},colorScheme:'light'});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://localhost:3000');await p.getByRole('heading',{name:'01. Pair total'}).waitFor();await p.locator('.monaco-editor').waitFor();
 await p.screenshot({path:'qa/desktop-ready.png',fullPage:true});check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'desktop overflow');
 await p.getByRole('button',{name:'Run samples'}).click();await p.locator('.error').waitFor();check((await p.locator('.error').innerText()).includes('not been run'),'unconfigured does not fake execution');
 await p.screenshot({path:'qa/desktop-unconfigured.png',fullPage:true});
 const policy=await p.evaluate(async()=>{
  async function send(url,method,body){const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return r.status;}
  const invalid=await send('/api/evaluations','POST',{language:'shell',source:'x',mode:'run'});
  const saved=await send('/api/draft','PUT',{language:'python',source:'print(10)\n'});
  const huge=await send('/api/draft','PUT',{language:'python',source:'x'.repeat(45000)});
  const d=await(await fetch('/api/workspace')).json();return {invalid,saved,huge,source:d.drafts.python,problem:d.problem};
 });
 check(policy.invalid===400,'unsupported language rejected');check(policy.saved===200&&policy.source==='print(10)\n','draft persistence');check(policy.huge===413,'body bound');check(!('fixtures'in policy.problem),'private fixtures excluded');
 await p.reload();await p.locator('.monaco-editor').waitFor();await p.waitForFunction(()=>document.querySelector('.monaco-editor')?.innerText.includes('print(10)'));check(true,'draft restored');
 await p.getByRole('button',{name:'Activity'}).click();await p.getByRole('heading',{name:'Recent activity'}).waitFor();await p.screenshot({path:'qa/desktop-history-empty.png',fullPage:true});
 await p.getByRole('button',{name:'Description'}).click();await p.getByLabel('Language',{exact:true}).selectOption('javascript');await p.waitForFunction(()=>document.querySelector('.monaco-editor')?.innerText.replace(/\u00a0/g,' ').includes('const fs'));check(true,'language starter');
 await p.setViewportSize({width:390,height:844});await p.screenshot({path:'qa/mobile-ready.png',fullPage:true});check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile overflow');
 await p.emulateMedia({colorScheme:'dark'});await p.waitForTimeout(600);await p.screenshot({path:'qa/mobile-dark.png',fullPage:true});check(errors.length===0,'no browser errors');
 const c=await browser.newContext({viewport:{width:1440,height:1050},colorScheme:'light'});const q=await c.newPage();await q.goto('http://localhost:3001');await q.locator('.monaco-editor').waitFor();
 async function submission(marker){
  const created=await q.evaluate(async marker=>{const r=await fetch('/api/evaluations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language:'python',source:'# fixture:'+marker,mode:'submit'})});return {status:r.status,data:await r.json()};},marker);
  check(created.status===202,'mock created '+marker);return await q.evaluate(async id=>(await fetch('/api/evaluations/'+id)).json(),created.data.id);
 }
 const correct=await submission('correct');check(correct.state==='completed'&&correct.passed===6,'mock accepted aggregation');check(correct.cases.slice(2).every(c=>!('actual'in c)&&!('input'in c)&&!('expected'in c)),'hidden case redaction');
 await q.reload();await q.getByRole('button',{name:'Activity'}).click();await q.getByRole('button',{name:/Accepted/}).click();await q.getByText('6 / 6 passed').waitFor();await q.getByText('View sample output').first().click();await q.screenshot({path:'qa/mock-accepted.png',fullPage:true});
 const out=await browser.newContext();const o=await out.newPage();await o.goto('http://localhost:3001');await o.getByRole('heading',{name:'01. Pair total'}).waitFor();check(await o.evaluate(async id=>(await fetch('/api/evaluations/'+id)).status,correct.id)===404,'cross-session denial');await out.close();
 await q.waitForTimeout(3100);const wrong=await submission('wrong');check(wrong.state==='completed'&&wrong.verdict==='Wrong answer','mock wrong answer');await q.reload();await q.getByRole('button',{name:'Activity'}).click();await q.getByRole('button',{name:/Wrong answer/}).click();await q.screenshot({path:'qa/mock-wrong.png',fullPage:true});
 await q.waitForTimeout(3100);const infra=await submission('infra');check(infra.state==='error'&&infra.cases.length===0,'mock infra no score');await q.reload();await q.getByRole('button',{name:'Activity'}).click();await q.getByRole('button',{name:/Execution service failure/}).click();await q.screenshot({path:'qa/mock-infrastructure-error.png',fullPage:true});
 await q.waitForTimeout(3100);const timeout=await submission('timeout');check(timeout.state==='completed'&&timeout.verdict==='Time Limit Exceeded','mock timeout verdict');
 const forbidden=await fetch('http://localhost:3000/api/draft',{method:'PUT',headers:{Origin:'https://evil.example','Content-Type':'application/json'},body:'{}'});check(forbidden.status===403,'origin enforcement');
 console.log(JSON.stringify({passed:checks,realExecutionTested:false,provider:'test double',screenshots:'qa/'},null,2));
}finally{await browser.close();}
