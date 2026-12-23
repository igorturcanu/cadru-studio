const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');const ROOT=path.resolve(__dirname,'../../..');
const srv=http.createServer((q,r)=>{const f=path.join(ROOT,decodeURIComponent(q.url.split(/[?#]/)[0]));if(!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':f.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream'});fs.createReadStream(f).pipe(r)});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const b=await chromium.launch();const ctx=await b.newContext({acceptDownloads:true,viewport:{width:1300,height:900}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
p.on('dialog',d=>{console.log('confirm:',d.message());d.accept()});
const MOCK=process.argv[2]==='mock';const bodies=[];
if(MOCK)await p.route('**/generativelanguage.googleapis.com/**',async rt=>{bodies.push(JSON.parse(rt.request().postData()));const h=rt.request().headers();bodies.at(-1).key=h['x-goog-api-key'];
  await rt.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({candidates:[{content:{parts:[{text:'Calm piano piece.'},{inlineData:{mimeType:'audio/mpeg',data:fs.readFileSync(process.env.LYRIA_MOCK_MP3).toString('base64')}}]}}]})})});
await p.goto(`http://127.0.0.1:${srv.address().port}/muzica/index.html`);await p.waitForSelector('#mzGo');
await p.fill('#mzTema','Ploaie liniștită într-o pădure de pini, pian lent pentru somn, 432 Hz, 10 minute');await p.click('#mzGo');
await p.waitForFunction(()=>!document.querySelector('#mzGo').disabled&&/Gata|nu a mers/.test(document.querySelector('#mzNote').textContent),null,{timeout:300000});
console.log('prompt:',await p.inputValue('#lyPrompt'));
await p.fill('#lyKey',MOCK?'AIzaTESTTESTTESTTESTTEST123':(process.env.GEMINI_API_KEY||process.env.GEMENI_API_KEY));await p.click('#lySave');console.log('keynote:',await p.textContent('#lyKeyNote'),'| input empty:',await p.inputValue('#lyKey')==='');
await p.fill('#lyN',MOCK?'2':'1');await p.click('#lyGo');
console.log('keynote2',await p.textContent('#lyKeyNote'));await p.waitForFunction(()=>/Gata|Lyria:|Pune/.test(document.querySelector('#lyNote').textContent),null,{timeout:60000}).catch(()=>{});
console.log('note:',await p.textContent('#lyNote'));
if(MOCK){console.log(await p.textContent('#lyOut pre'));console.log('reqs:',bodies.length,bodies.map(x=>x.key.slice(0,6)+' '+x.contents[0].parts[0].text.slice(-60)).join(' || '));
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#lyDl')]);await dl.saveAs(path.join(__dirname,'shots','lyria.wav'));
 await p.locator('#mzLy').screenshot({path:path.join(__dirname,'shots','muzica-lyria.png')})}
console.log('errors:',errs.length?errs:'none');await b.close();srv.close()})();
