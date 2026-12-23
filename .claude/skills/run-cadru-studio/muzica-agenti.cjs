const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'../../..');const OUT=path.join(__dirname,'shots');fs.mkdirSync(OUT,{recursive:true});
const srv=http.createServer((q,r)=>{const f=path.join(ROOT,decodeURIComponent(q.url.split(/[?#]/)[0]).replace(/\/$/,'/index.html'));if(!fs.existsSync(f)){r.writeHead(404);return r.end()}
 const ct=f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.json')?'application/json':f.endsWith('.mp3')?'audio/mpeg':'application/octet-stream';r.writeHead(200,{'content-type':ct});fs.createReadStream(f).pipe(r)});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const U=`http://127.0.0.1:${srv.address().port}/`;
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1366,height:900}})).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(U+'muzica/index.html');await p.waitForSelector('#mzGo');
 const run=async(lbl,tema)=>{if(tema)await p.fill('#mzTema',tema);const t0=Date.now();await p.click(lbl==='alt'?'#mzAlt':'#mzGo');await p.waitForFunction(()=>!document.querySelector('#mzGo').disabled&&/Gata|nu a mers/.test(document.querySelector('#mzNote').textContent),null,{timeout:240000});
  console.log('\n=== '+(tema||lbl)+' ('+((Date.now()-t0)/1000).toFixed(0)+' s): '+await p.textContent('#mzNote'));for(const k of ['prod','comp','aranj','sunet','mix','qc','pub'])console.log('['+k+'] '+(await p.locator(`.mza[data-k="${k}"] .out`).textContent().catch(()=>'')));};
 await run('go','Ploaie liniștită într-o pădure de pini, pian lent pentru somn, 10 minute');
 await p.locator('.mzteam').screenshot({path:OUT+'/muzica-echipa.png'});
 await run('go','Muzică energică de studiu cu chitară, 3 minute');
 await run('alt');
 await p.click('#mzFab');await p.waitForTimeout(500);console.log('fabrica:',await p.inputValue('#mzTema'),'|',await p.textContent('#mzNote'));await run('go');await p.locator('.mzteam').screenshot({path:OUT+'/muzica-fabrica.png'});
 console.log('errors:',errs.length?errs:'none');await b.close();srv.close()})();
