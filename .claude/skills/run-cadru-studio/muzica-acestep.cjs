const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');const ROOT=path.resolve(__dirname,'../../..');
const MP3=process.env.ACE_MOCK_MP3;const MOCK=process.argv[2]==='mock';
const srv=http.createServer((q,r)=>{const f=path.join(ROOT,decodeURIComponent(q.url.split(/[?#]/)[0]));if(!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':f.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream'});fs.createReadStream(f).pipe(r)});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const b=await chromium.launch();const ctx=await b.newContext({acceptDownloads:true,viewport:{width:1300,height:900}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const seen=[];
if(MOCK)await p.route('**/ace-music-ace-step-v1-5.hf.space/**',async rt=>{const u=rt.request().url(),h=rt.request().headers();seen.push(rt.request().method()+' '+u.replace(/^https:\/\/[^/]+/,'')+' auth='+(h['x-hf-authorization']||'').slice(0,10));
  const C={'access-control-allow-origin':'*'};
  if(u.endsWith('/gradio_api/info'))return rt.fulfill({status:200,headers:C,contentType:'application/json',body:fs.readFileSync(path.join(__dirname,'ace-info.json'))});
  if(/call\/generation_wrapper$/.test(u)){const d=JSON.parse(rt.request().postData()).data;seen.push('nargs='+d.length+' prompt='+d[4].slice(0,40)+' lyrics='+d[5]+' dur='+d[15]+' model='+d[0]);return rt.fulfill({status:200,headers:C,contentType:'application/json',body:'{"event_id":"abc"}'})}
  if(/generation_wrapper\/abc$/.test(u)){const out=Array(38).fill(null);out[0]={path:'/tmp/gradio/x.mp3',url:'https://ace-music-ace-step-v1-5.hf.space/gradio_api/file=/tmp/gradio/x.mp3'};out[9]='**Generation done**';return rt.fulfill({status:200,headers:C,contentType:'text/event-stream',body:'event: generating\ndata: null\n\nevent: complete\ndata: '+JSON.stringify(out)+'\n\n'})}
  if(/file=/.test(u))return rt.fulfill({status:200,headers:C,contentType:'audio/mpeg',body:fs.readFileSync(MP3)});
  rt.fulfill({status:404,headers:C,body:''})});
await p.goto(`http://127.0.0.1:${srv.address().port}/muzica/index.html`);await p.waitForSelector('#mzGo');
await p.fill('#mzTema','Ploaie liniștită într-o pădure de pini, pian lent pentru somn, 432 Hz, 10 minute');await p.click('#mzGo');
await p.waitForFunction(()=>!document.querySelector('#mzGo').disabled&&/Gata|nu a mers/.test(document.querySelector('#mzNote').textContent),null,{timeout:300000});
if(MOCK){await p.fill('#aceKey','hf_TESTTESTTESTTESTTESTTEST');await p.click('#aceSave');await p.fill('#aceN','2');}
console.log('token:',await p.textContent('#aceKeyNote'));
await p.click('#aceGo');await p.waitForFunction(()=>/Gata|ACE-Step:/.test(document.querySelector('#aceNote').textContent),null,{timeout:200000});
console.log('note:',await p.textContent('#aceNote'));
if(MOCK){console.log(await p.textContent('#aceOut pre'));console.log(seen.join('\n'));const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#aceOut .row .btn')]);await dl.saveAs(path.join(__dirname,'shots','ace.wav'));await p.locator('#mzAce').screenshot({path:path.join(__dirname,'shots','muzica-acestep.png')})}
if(MOCK){console.log('pre-prompt:',(await p.inputValue('#lyPrompt')).slice(0,400));
 await p.click('#aceOut button:has-text("Îmi place")');console.log('retete:',await p.textContent('#mzRetN'),'|',await p.textContent('#aceOut button:has-text("Păstrată")'));
 await p.fill('#mzTema','Noapte liniștită cu pian lent pentru somn, 3 minute');await p.click('#lyPrep');console.log('prompt din rețetă:',(await p.inputValue('#lyPrompt')).slice(0,160),'...',(await p.inputValue('#lyPrompt')).slice(-70));
 await p.click('#mzRetBox summary');await p.locator('#mzLy').screenshot({path:path.join(__dirname,'shots','muzica-retete.png')})}
console.log('errors:',errs.length?errs:'none');await b.close();srv.close()})();
