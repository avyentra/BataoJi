import {procedural,validAI,modeNames} from './engine.js';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
const json=(x,status=200,extra={})=>new Response(JSON.stringify(x),{status,headers:{...headers,...extra}});
const s=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const run=(env,sql,...args)=>s(env,sql,...args).run();
const first=(env,sql,...args)=>s(env,sql,...args).first();
const all=async(env,sql,...args)=>(await s(env,sql,...args).all()).results;
const validId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const cookie=(request)=>request.headers.get('Cookie')?.match(/(?:^|;\s*)bj=([a-f0-9-]{36})(?:;|$)/)?.[1];
const getRun=(env,id,owner)=>first(env,'SELECT * FROM runs WHERE id=? AND owner=?',id,owner);
const safeOrigin=env=>{try{let u=new URL(env.SITE_URL);return u.protocol==='https:'?u.origin:null}catch{return null}};
const publicQ=(q,deadline)=>({id:q.id,mode:q.mode,text:q.text,options:q.options,art:q.art?'/assets/'+q.art+'.webp':null,source:q.source,deadline});
async function questionFor(env,r){
 if(r.current){const x=await first(env,'SELECT body FROM questions WHERE id=?',r.current);if(x)return publicQ(JSON.parse(x.body),r.deadline)}
 const mode=r.mode===4?r.count%4:r.mode;
 const row=await first(env,"SELECT body FROM questions WHERE mode=? AND id NOT IN(SELECT q FROM player_seen WHERE owner=?) ORDER BY CASE WHEN json_extract(body,'$.art') IS NOT NULL THEN 0 ELSE 1 END,rowid LIMIT 1",mode,r.owner);
 let q=row?JSON.parse(row.body):null;
 if(!q){for(let i=0;i<8;i++){let candidate=procedural(mode);if(!await first(env,'SELECT 1 FROM player_seen WHERE owner=? AND q=?',r.owner,candidate.id)){q=candidate;break}}if(!q){for(let i=0;i<24;i++){const candidate=procedural(mode);if(!await first(env,'SELECT 1 FROM answer_receipts WHERE run=? AND q=?',r.id,candidate.id)){q=candidate;break}}if(!q)throw Error('Practice pool busy, retry')}}
 const deadline=Date.now()+20000;
 const writes=await env.DB.batch([s(env,'INSERT OR IGNORE INTO questions VALUES(?,?,?)',q.id,mode,JSON.stringify(q)),s(env,'UPDATE runs SET current=?,deadline=? WHERE id=? AND current IS NULL AND finished=0',q.id,deadline,r.id)]);
 const current=await getRun(env,r.id,r.owner);if(!current?.current)throw Error('Run ended');
 await run(env,'INSERT OR IGNORE INTO player_seen VALUES(?,?)',r.owner,current.current);
 if(current.current!==q.id){const x=await first(env,'SELECT body FROM questions WHERE id=?',current.current);q=JSON.parse(x.body)}
 return publicQ(q,current.deadline);
}
async function draftBatch(env,mode){
 if(!((env.GEMINI_API_KEY&&env.GEMINI_MODEL)||(env.GROQ_API_KEY&&env.GROQ_MODEL)))return;
 const day=new Date().toISOString().slice(0,10),cap=Math.min(12,Math.max(0,Number(env.AI_DAILY_BATCH_LIMIT)||0));if(!cap)return;
 const budget=await run(env,'INSERT INTO usage(day,kind,n) VALUES(?,\'ai\',1) ON CONFLICT(day,kind) DO UPDATE SET n=n+1 WHERE n<?',day,cap);if(!budget.meta.changes)return;
 const prior=(await all(env,'SELECT body FROM drafts WHERE mode=? ORDER BY created DESC LIMIT 25',mode)).map(x=>JSON.parse(x.body).text);
 const prompt='Generate 8 family-friendly Hindi quiz questions on '+modeNames[mode]+'. JSON only: {"questions":[{"question":"...","options":["a","b","c","d"],"answerIndex":0,"explanation":"...","imagePrompt":"optional decorative illustration"}]}. Stable facts, no real prices, no politics or sensitive data. Avoid repeats: '+JSON.stringify(prior)+'. All factual claims will require editorial review.';
 let text;const signal=()=>AbortSignal.timeout(18000);
 if(env.GEMINI_API_KEY&&env.GEMINI_MODEL)try{const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(env.GEMINI_MODEL)+':generateContent',{method:'POST',headers:{'x-goog-api-key':env.GEMINI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens:3000}}),signal:signal()});if(r.ok)text=(await r.json()).candidates?.[0]?.content?.parts?.map(x=>x.text).join('')}catch{}
 if(!text&&env.GROQ_API_KEY&&env.GROQ_MODEL)try{const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+env.GROQ_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:env.GROQ_MODEL,messages:[{role:'user',content:prompt}],response_format:{type:'json_object'},max_tokens:3000}),signal:signal()});if(r.ok)text=(await r.json()).choices?.[0]?.message?.content}catch{}
 if(!text)return;
 let items;try{items=JSON.parse(text).questions}catch{return}if(!Array.isArray(items))return;
 for(const item of items.slice(0,8)){const q=validAI(mode,item);if(q&&!await first(env,'SELECT 1 FROM questions WHERE id=?',q.id))await run(env,'INSERT OR IGNORE INTO drafts VALUES(?,?,?,?)',q.id,mode,JSON.stringify(q),Date.now())}
}
async function api(req,env){
 const p=new URL(req.url).pathname;let who=cookie(req),extra={};if(!who){who=crypto.randomUUID();extra={'Set-Cookie':`bj=${who}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${new URL(req.url).protocol==='https:'?'; Secure':''}`}}
 const reply=(x,status)=>json(x,status,extra);
 if(req.method==='GET'){
 if(p==='/api/status')return reply({aiConfigured:!!((env.GEMINI_API_KEY&&env.GEMINI_MODEL)||(env.GROQ_API_KEY&&env.GROQ_MODEL)),aiReviewRequired:true});
 if(p==='/api/history')return reply({personal:await all(env,'SELECT mode,score,count,best,created FROM runs WHERE owner=? AND count>0 ORDER BY created DESC LIMIT 30',who),leaderboard:await all(env,'SELECT substr(owner,1,8) player,max(best) best,max(score) score FROM runs WHERE count>0 GROUP BY owner ORDER BY best DESC,score DESC LIMIT 20')});
 if(p==='/api/campaigns')return reply({items:await all(env,'SELECT id,title,description,url,kind FROM campaigns WHERE active=1 LIMIT 12')});
 if(p==='/api/contact')return reply({email:env.CONTACT_EMAIL||null});
 return reply({error:'Not found'},404)}
 if(req.method!=='POST')return reply({error:'Method'},405);
 if(req.headers.get('Origin')!==new URL(req.url).origin||req.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'JSON required'},415);
 const raw=await req.text();if(raw.length>2048)return reply({error:'Too large'},413);let b;try{b=JSON.parse(raw)}catch{return reply({error:'Invalid JSON'},400)}
 if(p==='/api/start'){if(!Number.isInteger(b.mode)||b.mode<0||b.mode>4)return reply({error:'Invalid mode'},400);const recent=await first(env,'SELECT count(*) n FROM runs WHERE owner=? AND created>?',who,Date.now()-60000);if(recent.n>=5)return reply({error:'Please wait before starting again'},429);const id=crypto.randomUUID();await env.DB.batch([s(env,'UPDATE runs SET finished=1 WHERE owner=? AND finished=0',who),s(env,'INSERT INTO runs(id,owner,mode,created) VALUES(?,?,?,?)',id,who,b.mode,Date.now())]);return reply({id,question:await questionFor(env,await getRun(env,id,who))})}
 if(!validId(b.id))return reply({error:'Invalid run'},400);let r=await getRun(env,b.id,who);if(!r)return reply({error:'Run not found'},404);
 if(p==='/api/finish'){await run(env,'UPDATE runs SET finished=1 WHERE id=?',r.id);return reply({score:r.score,count:r.count,best:r.best,coins:r.score/10})}
 if(r.finished)return reply({error:'Run ended'},409);
 if(p==='/api/next')return reply({question:await questionFor(env,r)});
 if(p==='/api/answer'){
 if(typeof b.questionId!=='string'||!Number.isInteger(b.choice)||b.choice< -1||b.choice>3)return reply({error:'Invalid answer'},400);
 const receipt=await first(env,'SELECT body FROM answer_receipts WHERE run=? AND q=?',r.id,b.questionId);if(receipt)return reply(JSON.parse(receipt.body));
 if(r.current!==b.questionId)return reply({error:'Invalid answer'},409);
 const q=JSON.parse((await first(env,'SELECT body FROM questions WHERE id=?',r.current)).body),choice=Date.now()>r.deadline+1000?-1:b.choice,ok=choice===q.answer,streak=ok?r.streak+1:0,best=Math.max(r.best,streak),score=r.score+(ok?100:0);
 const result={correct:q.answer,choice,ok,explanation:q.explanation,score,count:r.count+1,streak,best,coins:score/10};
 await env.DB.batch([s(env,'INSERT OR IGNORE INTO answer_receipts SELECT id,current,? FROM runs WHERE id=? AND current=? AND finished=0',JSON.stringify(result),r.id,q.id),s(env,'UPDATE runs SET current=NULL,count=count+1,score=?,streak=?,best=? WHERE id=? AND current=? AND finished=0 AND EXISTS(SELECT 1 FROM answer_receipts WHERE run=? AND q=? AND body=?)',score,streak,best,r.id,q.id,r.id,q.id,JSON.stringify(result))]);
 const saved=await first(env,'SELECT body FROM answer_receipts WHERE run=? AND q=?',r.id,q.id);return saved?reply(JSON.parse(saved.body)):reply({error:'Answer not saved'},409);
 }
 return reply({error:'Not found'},404);
}
const paths=['/','/how-to-play.html','/guess-india.html','/desi-food.html','/india-iq.html','/india-ka-bill.html','/about.html','/privacy.html','/terms.html','/editorial.html','/partners.html','/rewards.html'];
export default {async fetch(req,env){try{let p=new URL(req.url).pathname;if(p.startsWith('/api/'))return await api(req,env);const origin=safeOrigin(env);if(p==='/robots.txt')return new Response('User-agent: *\nDisallow: /api/\n'+(origin?'Sitemap: '+origin+'/sitemap.xml\n':'Disallow: /\n'),{headers:{'Content-Type':'text/plain'}});if(p==='/sitemap.xml'){if(!origin)return new Response('Configure SITE_URL',{status:404});return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(x=>'<url><loc>'+origin+x+'</loc></url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml'}})}if(p==='/ads.txt')return new Response('No authorized sellers configured',{status:404});if(p==='/index.html')return Response.redirect(new URL('/',req.url),308);if(p==='/'){const u=new URL(req.url);u.pathname='/index.html';return env.ASSETS.fetch(new Request(u,req))}return env.ASSETS.fetch(req)}catch(e){console.error(String(e));return json({error:'Temporary service limit or connection issue. Please retry.'},503)}},async scheduled(event,env,ctx){ctx.waitUntil(draftBatch(env,Math.floor(event.scheduledTime/21600000)%4))}};
