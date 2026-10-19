// TEST DOUBLE ONLY: never executes submitted code; never deploy this as a judge.
import http from 'node:http';
import {randomUUID} from 'node:crypto';
const results = new Map();
http.createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json');
  if(req.method==='POST'){
    let raw='';for await(const c of req)raw+=c;
    const {submissions}=JSON.parse(raw);
    res.end(JSON.stringify(submissions.map(s=>{
      const token=randomUUID();const kind=['wrong','timeout','infra','compile'].find(k=>s.source_code.includes('fixture:'+k))||'correct';
      const [id,description]=({correct:[3,'Accepted'],wrong:[3,'Accepted'],timeout:[5,'Time Limit Exceeded'],infra:[13,'Internal Error'],compile:[6,'Compilation Error']})[kind];
      const [a,b]=s.stdin.trim().split(/\s+/).map(Number);
      results.set(token,{status:{id,description},stdout:kind==='correct'?`${a+b}\n`:kind==='wrong'?'0\n':null});return {token};
    })));
  }else{const ids=new URL(req.url,'http://localhost').searchParams.get('tokens').split(',');res.end(JSON.stringify({submissions:ids.map(t=>results.get(t))}));}
}).listen(2358,'127.0.0.1',()=>console.log('TEST DOUBLE on loopback :2358; no code execution'));
