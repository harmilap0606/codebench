// UI smoke against the TEST DOUBLE app. No real program execution.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/local/bin/chromium',headless:true,args:['--no-sandbox']});
try{
 const p=await b.newPage({viewport:{width:1440,height:1050},colorScheme:'light'});await p.goto('http://localhost:3001');await p.waitForFunction(()=>document.querySelector('.monaco-editor')?.innerText.includes('import'));
 await p.locator('.monaco-editor').click({position:{x:160,y:35}});await p.keyboard.press('Control+a');await p.keyboard.type('# fixture:correct\nprint(10)\n',{delay:20});
 await p.getByText('Saved locally',{exact:true}).waitFor();await p.waitForTimeout(900);
 const d=await p.evaluate(async()=>await(await fetch('/api/workspace')).json());assert.equal(d.drafts.python,'# fixture:correct\nprint(10)\n');
 await p.getByRole('button',{name:'Run samples'}).click();await p.getByText('Checking execution status…').waitFor();await p.screenshot({path:'qa/mock-pending.png',fullPage:true});
 await p.getByText('2 / 2 passed').waitFor();
 await p.setViewportSize({width:390,height:844});await p.getByText('View sample output').first().click();await p.screenshot({path:'qa/mock-mobile-results.png',fullPage:true});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 p.on('dialog',d=>d.accept());await p.getByRole('button',{name:'Reset code'}).click();await p.waitForTimeout(1200);const reset=await p.evaluate(async()=>(await(await fetch('/api/workspace')).json()).drafts.python);assert.ok(reset.startsWith('import sys'));
 console.log('3 additional UI checks passed: actual editor autosave, run polling, reset. Mock execution only.');
}finally{await b.close();}
