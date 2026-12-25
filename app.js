const $=id=>document.getElementById(id);
$('language').value=initialLanguage();
locale=resolveLanguage($('language').value);
const renderLabels=bindLabels();
renderLabels();
let isDemo=false;
const icons={
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2C6 7 6 17 12 22C18 17 18 7 12 2Z',
 pages:'M5 2h11v15H5z M9 20h10V6',
 moon:'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',
 folder:'M2 19V5h7l2 3h11v11z M3 11h18',
 print:'M6 9V3h12v6 M6 17H3V9h18v8h-3 M6 14h12v7H6z M17 11.5h1',
 down:'M12 3v12m-5-5 5 5 5-5 M4 16v5h16v-5',
 book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
 test:'M5 3h10l4 4v14H5z M14 3v5h5 M8 15l3 3 5-6',
 left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 one:'M5 2h14v20H5z M8 7h8M8 10h8M8 13h5',
 split:'M1 5h9v14H1z M14 5h9v14h-9z M12 2v2m0 3v2m0 3v2m0 3v2m0 2v1',
 join:'M1 5h22v14H1z M12 5v14 M4 9h5m-5 3h5m6-3h5m-5 3h5',
 handle:'m8 6-6 6 6 6m8-12 6 6-6 6'
};
const icon=name=>`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const moduleUrl=name=>URL.createObjectURL(new Blob([decode(assets[name])],{type:'text/javascript'}));
class LocalData{
  async fetch({filename}){if(!Object.hasOwn(assets,filename))throw Error(filename);return decode(assets[filename])}
}
let reader,input,source,output,readyKey='',outBytes,name=tr('demo'),mode='split',view='input',index=0,zoom=1,epoch=0,railKey='',generation=0,flags='',busy=false;
const grouping=()=>({mode,columns:+$('cols').value,groups:papers.map(g=>g.count),pad:papers.length>1&&$('pad').checked});
const settings=()=>({...grouping(),mark:$('pad').checked&&$('mark').checked,compat:$('compat').checked,size:$('paper').value,orientation:$('orientation').value,margin:+$('margin').value,ink:+$('ink').value,cut:Number($('cut').value)/100,rule:$('correct').checked?$('parity').value:'off',custom:$('custom').value});
const key=()=>locale+generation+JSON.stringify(settings());
let sourceShapes=[],layoutCache;
function plan(){
 const opts=grouping();
 const id=generation+JSON.stringify(opts);
 if(layoutCache?.id!==id)layoutCache={id,rows:sheetPlan(input.numPages,opts)};
 return layoutCache.rows;
}
function outputSizes(){
 const opts=settings();
 return plan().map(({i})=>outputSize(sourceShapes[i],opts));
}
const printSettings=()=>printPlan(outputSizes());
// A result belongs to one paper size, orientation and printer setup. Never persist it.
let calibration=null;
function syncCalibration(){
 $('calibration').hidden=!calibration;
 if(!calibration)return;
 const {size,on,reuse}=calibration;
 const sizes=outputSizes();
 const matches=firstMismatch(sizes)<0&&sizes.every(v=>samePaper(size,v));
 $('correct').checked=matches&&on;
 $('parity').value='even';
 const label=size.map(v=>Math.round(v/mm)).join(' × ')+' mm';
 $('calibrationNote').textContent=matches?
   tr('testState',tr(reuse?'sessionTest':'currentTest'),label,tr(on?'testOn':'testOff')):
   tr('paused',label);
}
const total=()=>plan().length;
const current=()=>view==='input'?input:output;
const length=()=>view==='input'?input.numPages:total();
const step=()=>view==='both'?2:1;
const position=()=>Math.floor(index/step())+1;
const limit=()=>Math.ceil(length()/step());
const flipSet=()=>rotations(total(),settings().rule,settings().custom);
const openDoc=data=>reader.getDocument({data:data.slice(),useWorkerFetch:false,BinaryDataFactory:LocalData,isEvalSupported:false,enableXfa:false}).promise;
function info(title,html){
  $('dialogTitle').textContent=title;$('body').innerHTML=html;
  if(!$('dialog').open)$('dialog').showModal();
}
document.querySelector('.close').onclick=()=>$('dialog').close();
function fail(e){
 console.error(e);
 info(tr('failed'),`<p id="errorText"></p><p class="muted">${tr('fileHint')}</p>`);
 $('errorText').textContent=e.message||String(e);
}
const busyText=label=>{$('busyLabel').textContent=label};
async function lock(label,fn){
 if(busy)return;
 $('app').inert=true;busy=true;busyText(label);$('busy').hidden=false;
 try{await fn()}catch(e){fail(e)}finally{busy=false;$('app').inert=false;$('busy').hidden=true}
}
function notify(t){$('status').textContent=t}
async function load(data,title,isSample=false,groups=null,retain=false,relocalize=false){
 const src=await PDFDocument.load(data,{updateMetadata:false}).catch(()=>{throw Error(tr('damaged'))});
 const pages=src.getPages();if(!pages.length)throw Error(tr('empty'));
 const shapes=pages.map(shape);
 const hasExtras=pages.some(pg=>pg.node.Annots()?.size()>0);
 const next=await openDoc(data);
 if(next.numPages!==pages.length){await next.destroy();throw Error(tr('mismatch'))}
 cancelPreparation();sourceShapes=shapes;clearTimeout(timer);
 epoch++;generation++;
 input?.destroy();output?.destroy();output=null;readyKey='';outBytes=null;
 input=next;source=data;name=title;
 papers=groups||[{name:title,count:pages.length}];
 $('badge').textContent=papers.length>1?papers.length:'';
 $('padLabel').hidden=papers.length===1;
 isDemo=isSample;describeSource();
 flags=hasExtras;
 if(relocalize){await refresh();return}
 $('compatPanel').open=hasExtras||(retain&&$('compat').checked);
 if(retain){view='input';index=0;zoom=1;refresh()}
 else reset(isSample||shapes.every(v=>v.W*v.unit>380*mm&&v.W>v.H)?'split':'keep');
}
function reset(choice){
 clearTimeout(timer);
 $('orientation').value='auto';$('paper').value='auto';$('ink').value='0';$('margin').value='0';$('cols').value='2';$('pad').checked=true;
 $('compat').checked=false;$('mark').checked=false;
 if(!calibration?.reuse)calibration=null;
 mode=choice;view='input';zoom=1;index=0;$('cut').value='50';$('correct').checked=false;$('parity').value='even';$('custom').value='';
 refresh();
}
function update(){
 syncCalibration();
 const split=mode==='split',s=settings(),rows=plan(),n=rows.length;
 $('orientPanel').hidden=mode!=='keep'||s.size==='auto';
 $('cutAdjust').hidden=s.columns===3;
 $('inkValue').textContent=s.ink?s.ink+'%':tr('off');
 $('marginValue').textContent=s.margin+' mm';
 $('paper').options[0].textContent=mode==='join'?tr('a3'):split?tr('a4'):tr('originalSize');
 $('cutPanel').hidden=!split;$('ratio').textContent=Number($('cut').value)+'%';
 $('modeInfo').textContent=split?'':mode==='join'?tr('joinInfo'):s.size==='auto'?tr('keepInfo'):tr('fitInfo');
 $('turn').hidden=s.rule==='off';$('custom').hidden=s.rule!=='custom';
 $('direction').textContent=s.rule==='off'?tr('direction'):tr('directionOn');
 $('count').textContent=tr('pages',length());$('railTitle').textContent=tr(view==='input'?'original':'output');
 const label=s.size==='auto'?tr(mode==='split'?'portraitA4':mode==='join'?'landscapeA3':'originalSize'):paperLabel(s.size);
 const blanks=rows.filter(r=>r.blank).length;
 $('markPanel').hidden=!blanks;
 $('markHint').textContent=s.mark?tr('markOn'):tr('markOff');
 $('stats').innerHTML=`<div class="between">${tr('paper')}<b>${label}</b></div><div class="between">${tr('changes')}<b>${tr('pages',input.numPages)} → ${tr('pages',n)}</b></div><div class="between">${tr('paperUse')}<b>${tr('perSet',Math.ceil(n/2))}</b></div>`;
 if(blanks)$('stats').innerHTML+=`<div class="between">${tr('blanks')}<b>${tr('pages',blanks)}</b></div>`;
 $('compatPanel').querySelector('summary').textContent=s.compat?tr('compatOn'):tr('compat');
 $('compatNote').textContent=s.compat?tr('compatInfo'):[flags?tr('extras'):'',tr('compatHelp')].filter(Boolean).join(' ');
 $('warning').textContent=[
  papers.length>1&&!s.pad&&rows.some((r,i)=>i%2&&r.group!==rows[i-1].group)&&tr('shared'),
  blanks&&!s.mark&&tr('skipBlank'),s.rule==='even'&&n===1&&tr('onePage')
 ].filter(Boolean).join(' ');
 document.querySelectorAll('[data-mode],[data-view]').forEach(btn=>{
   const selected=btn.dataset.mode===mode||btn.dataset.view===view;
   btn.classList.toggle('sel',selected);btn.setAttribute('aria-pressed',selected);
 });
 index=Math.min(length()-1,Math.max(0,index));
 const bySheet=view==='both';
 $('jump').value=position();
 $('jump').setAttribute('aria-label',view==='both'?tr('jumpSheet'):tr('jump'));
 $('prev').setAttribute('aria-label',tr(bySheet?'prevSheet':'prev'));$('next').setAttribute('aria-label',tr(bySheet?'nextSheet':'next'));
 $('jump').style.width=(Math.max(2,String(limit()).length)+1.8)+'ch';
 $('position').textContent='/ '+(bySheet?tr('sheetCount',limit()):limit());
 validateRange();
 $('prev').disabled=position()===1;$('next').disabled=position()===limit();
 $('fit').textContent=zoom===1?tr('fit'):Math.round(100*zoom)+'%';
}
function validateRange(){
 let message='';
 try{flipSet()}catch(e){message=e.message}
 $('rangeError').textContent=message;$('rangeError').hidden=!message;
 $('custom').setAttribute('aria-invalid',String(!!message));
 for(const id of ['export','print'])$(id).disabled=!!message;
 return !message;
}
// Share one conversion between preview, print and export. Never reuse a cancelled
// request, even if the user switches back to the exact same settings.
let pending=null;
function cancelPreparation(){
 if(pending)pending.cancelled=true;
}
async function prepared(){
 const id=key();
 if(pending?.id===id&&!pending.cancelled)return pending.promise;
 const previous=pending?.promise;
 cancelPreparation();
 if(id===readyKey&&output)return output;
 const opts=settings(),job={id,cancelled:false};
 const stale=()=>{
   if(id!==key())job.cancelled=true;
   return job.cancelled;
 };
 pending=job;
 job.promise=Promise.allSettled(previous?[previous]:[]).then(async()=>{
  if(stale())return null;
  try{return await prepare(id,opts,stale)}
  catch(error){if(!stale())throw error;return null}
 }).finally(()=>{if(pending===job)pending=null});
 return job.promise;
}
async function prepare(id,opts,stale){
 // Capture printable annotation appearances before the layout removes interactivity.
 const original=opts.compat?await rasterize(source,opts.ink,stale,true):source;
 if(!original||stale())return null;
 let bytes=await arrange(original,opts,stale);
 if(!bytes||stale())return null;
 if(opts.ink&&!opts.compat)bytes=await rasterize(bytes,opts.ink,stale,false,opts.mark);
 if(!bytes||stale())return null;
 const doc=await openDoc(bytes);
 if(stale()){await doc.destroy();return null}
 output?.destroy();output=doc;outBytes=bytes;readyKey=id;return doc;
}
async function paint(page,scale,canvas,original=false){
 const viewport=page.getViewport({scale});
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 await page.render({canvasContext:canvas.getContext('2d'),viewport,intent:original?'print':'display',annotationMode:original?1:0}).promise;
}
const lazy=new IntersectionObserver(entries=>{
 for(const item of entries){
   const el=item.target,doc=el.sourceDoc;
   if(!item.isIntersecting){
     if(el.drawn&&!el.rendering){el.width=0;el.height=0;el.drawn=false}
     continue;
   }
   if(!doc||el.rendering||el.drawn)continue;
   el.rendering=true;
   doc.getPage(+el.dataset.page).then(async pg=>{
     if(!el.isConnected)return;
     const v=pg.getViewport({scale:1});
     const k=Math.min(94/v.width,115/v.height);
     el.style.width=Math.round(k*v.width)+'px';
     el.style.aspectRatio=v.width+'/'+v.height;
     try{await paint(pg,k*2,el,doc===input);el.drawn=true}finally{pg.cleanup()}
   }).catch(()=>{}).finally(()=>{el.rendering=false});
 }
},{root:$('thumbs'),rootMargin:'150px'});
function rail(){
 const id=view==='input'?'i'+generation:readyKey;
 if(railKey!==id){
  lazy.disconnect();railKey=id;
  $('thumbs').innerHTML=Array.from({length:length()},(_,i)=>`<button aria-label="${tr('page',i+1)}" data-pos="${i}"><canvas width="94" height="78" data-page="${i+1}"></canvas>${i+1}</button>`).join('');
  $('thumbs').querySelectorAll('canvas').forEach(c=>{c.sourceDoc=current();lazy.observe(c)});
 }
 $('thumbs').querySelectorAll('.sel').forEach(el=>el.classList.remove('sel'));
 const list=$('thumbs').children,start=(position()-1)*step();
 list[start].classList.add('sel');
 if(view==='both')list[start+1]?.classList.add('sel');
 list[index].scrollIntoView({block:'nearest'});
}
function divider(el,pos){
 const handle=document.createElement('div');handle.className='divider';handle.innerHTML=icon('handle');
 handle.style.left=(pos||$('cut').value)+'%';el.append(handle);
 if(pos){handle.classList.add('fixed');handle.textContent='';return}
 handle.onpointerdown=e=>{handle.setPointerCapture(e.pointerId);e.preventDefault()};
 handle.onpointermove=e=>{
  if(!handle.hasPointerCapture(e.pointerId))return;
  const box=el.getBoundingClientRect();
  $('cut').value=(e.clientX-box.left)*100/box.width;
  adjustCut();
 };
}
async function refresh(){
 if(!input)return;
 const ticket=++epoch;update();
 const showing=view!=='input';
 if(!showing&&!busy)cancelPreparation();
 const wait=showing&&key()!==readyKey;
 if(wait){$('stage').replaceChildren();notify(tr('preparingPreview'))}
 try{
  if(showing&&!validateRange()){cancelPreparation();notify(tr('fixRange'));return}
  const doc=showing?await prepared():input;
  if(!doc||ticket!==epoch)return;
  rail();
  await renderPages(doc,ticket,showing);
 }catch(e){
  if(ticket!==epoch)return;
  $('stage').replaceChildren();notify(tr('badPreview'));fail(e);
 }
}
async function renderPages(doc,ticket,showing){
 const both=view==='both',start=both?index-index%2:index;
 const rows=showing?plan():null,turns=showing?flipSet():null;
 const pages=await Promise.all([doc.getPage(start+1),...(both&&start+1<doc.numPages?[doc.getPage(start+2)]:[])]);
 try{
  if(ticket!==epoch)return;
  const sizes=pages.map(pg=>pg.getViewport({scale:1}));
  if(both&&pages.length===1)sizes.push(sizes[0]);
  const ws=$('workspace'),css=getComputedStyle(ws);
  const width=ws.clientWidth-2*parseFloat(css.paddingLeft)-(both?18:0);
  const height=ws.clientHeight-2*parseFloat(css.paddingTop)-(both?54:0);
  const scale=Math.max(.01,Math.min(width/sizes.reduce((sum,v)=>sum+v.width,0),height/Math.max(...sizes.map(v=>v.height))))*zoom;
  const nodes=[];
  for(const [side,v] of sizes.entries()){
    const pg=pages[side],pos=start+side;
    const el=document.createElement(both&&pg?'button':'div');
    el.className=pg?'paper':'missing';
    el.style.width=Math.max(1,Math.floor(v.width*scale))+'px';
    el.style.height=Math.max(1,Math.floor(v.height*scale))+'px';
    if(pg){
      const canvas=document.createElement('canvas');el.append(canvas);
      await paint(pg,Math.min(scale*Math.max(2,devicePixelRatio),4600/Math.max(v.width,v.height)),canvas,!showing);
      if(ticket!==epoch)return;
    }else el.textContent=tr('noBack');
    if(!both){
      if(!showing&&mode==='split'){
        if(grouping().columns===3){divider(el,100/3);divider(el,200/3)}else divider(el);
      }
      nodes.push(el);break;
    }
    const wrap=document.createElement('div'),label=document.createElement('div'),note=document.createElement('span');
    wrap.className='side';wrap.style.width=el.style.width;label.className='caption';
    const row=rows[pos],title=tr(side?'back':'front')+(row?' · '+tr('page',pos+1):'');
    label.textContent=title;
    if(row){
      const turned=(!row.blank||settings().mark)&&turns.has(pos+1);
      const file=papers.length>1?groupName(papers[row.group]):'';
      note.textContent=[row.blank?(settings().mark?tr('marked'):tr('padded')):'',turned?tr('turned'):'',file].filter(Boolean).join(' · ')||tr('unchanged');
      if(turned)note.className='turned';
      el.title=tr('view',title)+' · '+note.textContent;
      el.onclick=()=>{if(ticket===epoch){index=pos;toView('output');refresh()}};
    }else note.textContent=tr('singleSide');
    note.title=note.textContent;
    label.append(note);wrap.append(el,label);nodes.push(wrap);
  }
  $('stage').replaceChildren(...nodes);
  if(both){
    const cross=rows[start+1]&&rows[start].group!==rows[start+1].group;
    notify(cross?tr('cross'):tr('sheetHint',start/2+1));
    return;
  }
  const row=rows?.[index];
  const group=showing?row.group:plan().find(r=>r.i===index||(r.pair&&r.i+1===index))?.group;
  const prefix=papers.length>1?groupName(papers[group])+' · ':'';
  const status=showing?[tr('outputPage',index+1),tr(index%2?'back':'front'),row.blank?tr(settings().mark?'marked':'padded'):turns.has(index+1)?tr('turned'):''].filter(Boolean).join(' · '):tr(mode==='split'&&grouping().columns===2?'dragCut':'dragFiles');
  notify(prefix+status);
 }finally{pages.forEach(pg=>pg.cleanup())}
}
function toView(to,rows=plan()){
 clearTimeout(timer);
 if(view===to)return;
 if(view==='input')index=rows.findIndex(r=>r.i===index||(r.pair&&r.i+1===index));
 else if(to==='input')index=rows[index]?.i||0;
 view=to;zoom=1;
}
function adjustCut(){
 $('ratio').textContent=Number($('cut').value)+'%';
 if(view!=='input'){toView('input');refresh()}
 const h=document.querySelector('.divider');if(h)h.style.left=$('cut').value+'%';
}
function previewTurn(){
 update();
 try{
  const flip=flipSet();
  const first=plan().findIndex((row,i)=>!row.blank&&flip.has(i+1))+1;
  if(view!=='both'){toView('output');if(first)index=first-1}
  refresh();
 }catch(e){notify(e.message);if(view!=='input'){$('stage').replaceChildren();epoch++}}
}
function download(data,title){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/pdf'}));
 a.download=title+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function offerPDF(message){
 info(tr('limited'),`<p id="printReason"></p><div class="between actions"><button class="secondary" id="review">${tr('review')}</button><button class="primary" id="printExport">${tr('export')}</button></div>`);
 $('printReason').textContent=message;
 $('review').onclick=()=>$('dialog').close();
 $('printExport').onclick=()=>{$('dialog').close();$('export').click()};
}
async function printDoc(spec,testDoc=null){
 const {dpi,w,h,error}=spec;
 if(error)throw Error(error);
 const box=$('sheets'),stop=$('abort');box.replaceChildren();
 let cancelled=false;
 stop.hidden=false;
 stop.onclick=()=>{
   cancelled=true;
   if(!testDoc){
     cancelPreparation();
     if(key()!==readyKey)toView('input');
   }
   busyText(tr('cancelling'));
 };
 try{
   const doc=testDoc||await prepared();
   if(!doc&&!cancelled)throw Error(tr('changed'));
   for(let n=1;!cancelled&&n<=doc.numPages;n++){
     busyText(`${tr('printing')} ${n} / ${doc.numPages} · ${dpi} dpi`);
     const page=await doc.getPage(n);
     if(cancelled){page.cleanup();break}
     const canvas=document.createElement('canvas');
     try{await paint(page,dpi/72,canvas)}finally{page.cleanup()}
     box.append(canvas);
   }
   if(cancelled){
     if(!testDoc&&view==='input')await refresh();
     notify(tr('cancelled'));return false;
   }
   $('paperSize').textContent=`@page{size:${w}pt ${h}pt;margin:0} @media print{#sheets canvas{width:${w-.5}pt;height:${h-.5}pt}}`;
   window.print();return true;
 }finally{
   for(const canvas of box.children)canvas.width=0;
   box.replaceChildren();stop.hidden=true;stop.onclick=null;
 }
}
$('open').onclick=()=>$('pick').click();
$('pick').onchange=e=>{openFiles(e.target.files,false);e.target.value=''};
const more=$('pick').cloneNode();more.id='more';document.body.append(more);
more.onchange=e=>{openFiles(e.target.files,true);e.target.value=''};
$('organize').onclick=organize;
$('copies').onclick=calculator;
function paperOptions(){
 const selected=$('paper').value||'auto';
 $('paper').replaceChildren(new Option(tr('originalSize'),'auto'),...Object.entries(paperSizes).map(([id,[w,h]])=>new Option(`${paperLabel(id)} · ${w}×${h} mm`,id)));
 $('paper').value=selected;
}
paperOptions();
async function switchLanguage(){
 const choice=$('language').value,next=resolveLanguage(choice);
 try{
   if(choice==='auto')localStorage.removeItem(preferenceKey);
   else localStorage.setItem(preferenceKey,choice);
 }catch{ /* This window still works without persistence. */ }
 if(next===locale)return;
 clearTimeout(timer);cancelPreparation();epoch++;railKey='';
 locale=next;renderLabels();paperOptions();
 theme(document.documentElement.classList.contains('dark'));
 // Only the untouched demo is generated again. Imported or edited PDFs stay intact.
 if(isDemo){
   await lock(tr('loadingDemo'),async()=>load(await sample(),tr('demo'),true,null,true,true));
 }else{
   describeSource();
   await refresh();
 }
}
$('language').onchange=switchLanguage;
window.addEventListener('languagechange',()=>{
 if($('language').value==='auto'&&!busy&&!$('dialog').open)switchLanguage();
});
function describeSource(){
 const p=sourceShapes[0];
 name=groupTitle(papers);
 $('fileTitle').textContent=name;$('fileTitle').title=name;
 $('sizes').textContent=`${tr('original')}  ${Math.round(p.W*p.unit/mm)} × ${Math.round(p.H*p.unit/mm)} mm${input.numPages>1?tr('firstPage'):''}`;
}
function applyLayout(){if(view==='input')toView('output');refresh()}
$('paper').onchange=$('orientation').onchange=applyLayout;
// The control already contains the new column count. Map the visible page using the old layout.
$('cols').onchange=()=>{toView('input',layoutCache?.rows);refresh()};
$('compat').onchange=applyLayout;
$('mark').onchange=()=>{
 clearTimeout(timer);
 toView('both');
 const blank=plan().findIndex(r=>r.blank);
 if(blank>=0)index=blank;
 refresh();
};
$('pad').onchange=()=>{
 const prev=layoutCache?.rows?.[index];
 if(view!=='input'&&prev){
   const found=plan().findIndex(row=>row.i===prev.i&&row.part===prev.part&&!row.blank);
   if(found>=0)index=found;
 }
 applyLayout();
};
for(const id of ['ink','margin']){
 $(id).oninput=()=>{update();clearTimeout(timer);timer=setTimeout(applyLayout,350)};
 $(id).onchange=()=>{clearTimeout(timer);applyLayout()};
}
function theme(dark){
 document.documentElement.classList.add('switching');
 document.documentElement.classList.toggle('dark',dark);
 requestAnimationFrame(()=>requestAnimationFrame(()=>document.documentElement.classList.remove('switching')));
 $('theme').setAttribute('aria-pressed',dark);
 $('theme').title=dark?tr('light'):tr('dark');
}
theme(matchMedia('(prefers-color-scheme: dark)').matches);
$('theme').onclick=()=>theme(!document.documentElement.classList.contains('dark'));
window.ondragover=e=>{e.preventDefault();if(!busy&&!$('dialog').open)$('drop').hidden=false};
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true};
window.ondrop=e=>{e.preventDefault();$('drop').hidden=true;if(!$('dialog').open)openFiles(e.dataTransfer.files,false)};
$('thumbs').onclick=e=>{const b=e.target.closest('button');if(b){index=Number(b.dataset.pos);refresh()}};
$('viewTabs').onclick=e=>{const b=e.target.closest('button');if(b){toView(b.dataset.view);refresh()}};
$('modes').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 toView('input');mode=b.dataset.mode;
 if(mode==='join')toView('output');refresh();
};
$('jump').onfocus=e=>e.target.select();
$('jump').onchange=e=>{
 const value=Number(e.target.value);
 if(Number.isInteger(value)&&value>=1&&value<=limit()){index=(value-1)*step();refresh()}
 else{e.target.value=position();notify(tr('badJump',limit()))}
};
$('jump').onkeydown=e=>{
 if(e.key==='Escape')e.target.value=position();
 if(e.key==='Enter'||e.key==='Escape')e.target.blur();
};
$('prev').onclick=()=>{index=(position()-2)*step();refresh()};
$('next').onclick=()=>{index=position()*step();refresh()};
$('plus').onclick=()=>{zoom=Math.min(4,zoom+.25);refresh()};
$('minus').onclick=()=>{zoom=Math.max(.5,zoom-.25);refresh()};
$('fit').onclick=()=>{zoom=1;refresh()};
$('cut').oninput=adjustCut;
$('center').onclick=()=>{$('cut').value=50;adjustCut()};
$('reset').onclick=()=>{calibration=null;reset('keep')};
$('forget').onclick=()=>{
 calibration=null;$('correct').checked=false;refresh();
};
$('correct').onchange=$('parity').onchange=()=>{calibration=null;clearTimeout(timer);previewTurn()};
let timer;
$('custom').oninput=()=>{clearTimeout(timer);validateRange();timer=setTimeout(previewTurn,420)};
$('print').onclick=()=>{
 const spec=printSettings();
 if(spec.error)return offerPDF(spec.error);
 lock(tr('preparingPrint'),()=>printDoc(spec));
};
$('export').onclick=()=>lock(tr('exporting'),async()=>{
 if(await prepared()){
   const tag=settings().size==='auto'?{keep:tr('originalSize'),split:'A4',join:'A3'}[mode]:paperLabel(settings().size);
   download(outBytes,name+' - '+tag+(flipSet().size?' '+tr('corrected'):'')+' - '+productName());
   notify(tr('saved'))
 }
});
function testResult(flipped,size){
 const action=rotate=>rotate?tr('rotateEven'):tr('disableFlip');
 info(tr('arrowTitle'),`<p>${tr('arrowHint')}</p>
 <div class="answers">
 <button class="secondary" id="arrowUp"><b>↑</b>${tr('up')}<span>${action(flipped)}</span></button>
 <button class="secondary" id="arrowDown"><b>↓</b>${tr('down')}<span>${action(!flipped)}</span></button>
 </div>
 <label><input type="checkbox" id="reuse"> ${tr('reuse')}</label>
 <p class="muted">${tr('reuseHint')}</p>
 <p class="muted">${tr('testConfirm',tr(flipped?'flipped':'notFlipped'))}</p>
 <button class="link" id="skipTest">${tr('skipTest')}</button>`);
 $('reuse').checked=calibration?.reuse??false;
 $('skipTest').onclick=()=>$('dialog').close();
 for(const [id,on] of [['arrowUp',flipped],['arrowDown',!flipped]]){
   $(id).onclick=()=>{
    calibration={size,on,reuse:$('reuse').checked};
    $('dialog').close();
    toView('both');index=0;zoom=1;refresh();
   };
 }
}
$('test').onclick=()=>{
 const sizes=outputSizes(),mismatch=firstMismatch(sizes);
 if(mismatch>=0){
  info(tr('unify'),`<p>${tr('testMismatch',mismatch+1)}</p><p>${tr('unifyHelp')}</p>`);
  return;
 }
 const size=sizes[0];
 info(tr('test'),`<p>${tr('testHint')}</p>
 <p id="testSize"></p>
 <p><label><input id="testFlip" type="checkbox"> ${tr('flipTest')}</label></p>
 <p class="muted">${tr('firstTest')}</p>
 <div class="between actions"><button class="secondary" id="getTest">${tr('saveTest')}</button><button id="doTest" class="primary">${tr('printTest')}</button></div>`);
 $('testSize').textContent=tr('testBased')+' · '+size.map(v=>Math.round(v/mm)).join(' × ')+' mm';$('testFlip').checked=settings().rule==='even';
 for(const id of ['getTest','doTest'])$(id).onclick=()=>{
  const land=size[0]>size[1],flip=$('testFlip').checked;
  $('dialog').close();
  lock(tr('generatingTest'),async()=>{
   const bytes=await testSheet(land,new Set(flip?[2]:[]),size);
   if(id==='getTest')download(bytes,productName()+' '+tr('duplexTitle')+(flip?' - '+tr('flipped'):''));
   else{const doc=await openDoc(bytes);try{if(!await printDoc(printPlan([size,size]),doc))return}finally{doc.destroy()}}
   testResult(flip,size);
  })
 };
};
$('guide').onclick=()=>{
 info(productName()+' · '+tr('guide'),`<h3>${tr('guide1')}</h3>
 <p>${tr('guide2')}</p>
 <p>${tr('guide3')}</p>
 <p>${tr('guide4')}</p>
 <h3>${tr('guide5')}</h3>
 <div class="example"><div><b>↑</b>${tr('front')}</div><div class="invert"><b>↑</b>${tr('back')}</div>→<div><b>↑</b>${tr('front')}</div><div><b>↑</b>${tr('back')}</div></div>
 <p>${tr('guide6')}</p>
 <p>${tr('guide7')}</p>
 <p>${tr('guide8')}</p>
 <p>${tr('guide9')}</p>
 <h3>${tr('guide10')}</h3>
 <p>${tr('guide11')}</p>
 <p>${tr('guide12')}</p>
 <p>${tr('guide13')}</p>
 <p>${tr('guide14')}</p>
 <p class="muted">${productName()}　0.5.0　｜　${tr('offline')}</p>
 <div class="between"><button class="link" id="demo">${tr('reopen')}</button><button class="link" id="licenses">${tr('licenses')}</button></div>`);
 $('licenses').onclick=()=>{info(tr('licenses'),`<p>${tr('licenseInfo')}</p><pre id="notices"></pre>`);$('notices').textContent=Object.entries(licenses).map(([k,v])=>k+'\n'+v).join('\n\n')};
 $('demo').onclick=()=>{$('dialog').close();lock(tr('loadingDemo'),async()=>load(await sample(),tr('demo'),true))};
};
window.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'){
   e.preventDefault();if(!busy&&!$('dialog').open)$('print').click();return;
 }
 if(busy||$('dialog').open||/INPUT|SELECT/.test(e.target.tagName))return;
 if(e.key==='ArrowRight')$('next').click();
 if(e.key==='ArrowLeft')$('prev').click();

});
let resizeTimer;window.onresize=()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(refresh,150)};
lock(tr('opening',productName()),async()=>{
 reader=await import(moduleUrl('pdf'));
 reader.GlobalWorkerOptions.workerSrc=moduleUrl('pdf.worker');
 await load(await sample(),tr('demo'),true);
});
