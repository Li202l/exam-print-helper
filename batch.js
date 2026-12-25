// One group per PDF. Consecutive images form a single paper.
let papers=[];
const safeText=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
async function mediaDocument(file){
 if(!/\.(png|jpe?g)$/i.test(file.name)){
  return PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false}).catch(()=>{throw Error(tr('readFailed',file.name))});
 }
 const img=await createImageBitmap(file);
 try{
  const doc=await PDFDocument.create(),land=img.width>img.height;
  const page=doc.addPage(land?[A4[1],A4[0]]:A4);
  const k=Math.min(1,4500/Math.max(img.width,img.height));
  const {el,c}=sheetCanvas(Math.max(1,Math.round(img.width*k)),Math.max(1,Math.round(img.height*k)));
  c.drawImage(img,0,0,el.width,el.height);
  const jpeg=/\.jpe?g$/i.test(file.name);
  const blob=await new Promise(r=>el.toBlob(r,jpeg?'image/jpeg':'image/png',.97));
  el.width=0;
  if(!blob)throw Error(tr('imageError'));
  const ref=jpeg?await doc.embedJpg(await blob.arrayBuffer()):await doc.embedPng(await blob.arrayBuffer());
  const {width,height}=ref.scaleToFit(page.getWidth(),page.getHeight());
  page.drawImage(ref,{width,height,x:(page.getWidth()-width)/2,y:(page.getHeight()-height)/2});
  return doc;
 }finally{img.close()}
}
async function openFiles(files,append){
 const list=Array.from(files);
 if(!list.length)return;
 await lock(tr('loading'),async()=>{
  // Keep the original bytes for single PDFs, avoiding a redundant copy/save/reparse.
  if(!append&&list.length===1&&!/\.(png|jpe?g)$/i.test(list[0].name)){
    const file=list[0];
    return load(new Uint8Array(await file.arrayBuffer()),file.name.replace(/\.pdf$/i,''));
  }
  const merged=await PDFDocument.create(),groups=append?papers.map(g=>({...g})):[];
  async function add(doc){
    if(!doc.getPageCount())throw Error(tr('noSource'));
    const pages=await merged.copyPages(doc,doc.getPageIndices());
    pages.forEach(p=>merged.addPage(p));
    return pages.length;
  }
  if(append)await add(await PDFDocument.load(source));
  let lastImage=false;
  for(const file of list){
    const isImage=/\.(png|jpe?g)$/i.test(file.name);
    const count=await add(await mediaDocument(file));
    if(isImage&&lastImage){const g=groups.at(-1);g.count+=count;g.imageGroup=true}
    else groups.push({name:file.name.replace(/\.[^.]+$/,''),count});
    lastImage=isImage;
  }
  await load(await merged.save(),groupTitle(groups),false,groups,append);
 });
}
const groupName=g=>g.imageGroup?tr('images',g.count):g.name;
const groupTitle=groups=>groups.length===1?groupName(groups[0]):tr('files',groups.length);
function organize(){
 let offset=0;
 const draft=papers.map(g=>({name:g.name,imageGroup:g.imageGroup,items:Array.from({length:g.count},()=>({page:++offset,turn:0}))}));
 // History is bounded. A fully unwound stack can still contain edits to apply.
 const initialDraft=JSON.stringify(draft);
 const history=[];
 info(tr('organizeTitle'),`<p class="muted">${tr('organizeHelp')}</p>
 <div id="files"></div>
 <div class="between actions"><button id="undo" class="link">${tr('undo')}</button>
 <button id="append" class="secondary">${tr('append')}</button><button class="primary" id="apply">${tr('apply')}</button></div>`);
 function buttons(i,n,group){
  return `<div class="mini"><button aria-label="${tr('moveUp')}" data-op="up" ${i===0?'disabled':''}>↑</button>
   <button aria-label="${tr('moveDown')}" data-op="down" ${i===n-1?'disabled':''}>↓</button>
   ${group?'':`<button aria-label="${tr('clockwise')}" data-op="rotate">↻</button>`}
   <button aria-label="${tr('remove')}" data-op="remove" ${n===1?'disabled':''}>×</button></div>`;
 }
 let observer;
 function draw(open=-1){
  observer?.disconnect();
  $('files').innerHTML=draft.map((g,i)=>`<div class="group" data-group="${i}">
  <div class="between"><button class="toggle" data-op="toggle" aria-expanded="${open===i}">${open===i?'▾':'▸'}　${safeText(groupName({...g,count:g.items.length}))} (${tr('pages',g.items.length)})</button>${buttons(i,draft.length,true)}</div>
  ${i===open?g.items.map(({page,turn},j)=>`<div class="entry" data-index="${j}">
  <canvas data-num="${page}" style="transform:rotate(${turn}deg)" width="60" height="60"></canvas>
  <span>${tr('sourcePage',page)}${turn?' · '+turn+'°':''}</span>${buttons(j,g.items.length,false)}</div>`).join(''):''}
  </div>`).join('');
  $('undo').disabled=!history.length;
  observer=new IntersectionObserver(rows=>rows.forEach(async row=>{
    if(!row.isIntersecting)return;
    const el=row.target;observer.unobserve(el);
    try{
      const pg=await input.getPage(+el.dataset.num);
      const v=pg.getViewport({scale:1});
      try{if(el.isConnected)await paint(pg,150/Math.max(v.width,v.height),el,true)}finally{pg.cleanup()}
    }catch{ /* stale thumbnail */ }
  }));
  $('files').querySelectorAll('canvas').forEach(el=>observer.observe(el));
 }
 draw(0);
 $('dialog').addEventListener('close',()=>observer.disconnect(),{once:true});
 $('files').onclick=e=>{
  const b=e.target.closest('[data-op]');if(!b)return;
  const op=b.dataset.op,gi=+b.closest('.group').dataset.group,entry=b.closest('.entry');
  if(op==='toggle'){draw(b.getAttribute('aria-expanded')==='true'?-1:gi);return}
  history.push(structuredClone(draft));if(history.length>20)history.shift();
  const collection=entry?draft[gi].items:draft,i=entry?+entry.dataset.index:gi;
  const to=op==='up'?i-1:i+1;
  if(op==='remove')collection.splice(i,1);
  else if(op==='rotate')collection[i].turn=(collection[i].turn+90)%360;
  else [collection[i],collection[to]]=[collection[to],collection[i]];
  draw(entry?gi:-1);
 };
 $('undo').onclick=()=>{draft.splice(0,draft.length,...history.pop());draw(0)};
 async function apply(){
  $('dialog').close();
  if(JSON.stringify(draft)===initialDraft)return true;
  let ok=false;
  await lock(tr('updating'),async()=>{
    const original=await PDFDocument.load(source),merged=await PDFDocument.create();
    const entries=draft.flatMap(g=>g.items);
    const pages=await merged.copyPages(original,entries.map(item=>item.page-1));
    pages.forEach((pg,i)=>{pg.setRotation(degrees((pg.getRotation().angle+entries[i].turn)%360));merged.addPage(pg)});
    const groups=draft.map(g=>({name:g.name,imageGroup:g.imageGroup,count:g.items.length}));
    await load(await merged.save(),groupTitle(groups),false,groups,true);ok=true;
  });
  return ok;
 }
 $('apply').onclick=apply;
 $('append').onclick=async()=>{if(await apply())$('more').click()};
}

// Optional grayscale levels adjustment. Unmodified documents keep vector forms.
function cleanPixels(data,strength){
 const white=255-1.22*strength,black=.55*strength;
 const ramp=Uint8ClampedArray.from({length:256},(_,n)=>255*(n-black)/(white-black));
 for(let j=0;j<data.length;j+=4){
   const value=ramp[(77*data[j]+150*data[j+1]+29*data[j+2])>>8];
   data[j]=data[j+1]=data[j+2]=value;
 }
}
async function rasterize(bytes,value,stale,original=false,mark=false){
 const doc=await openDoc(bytes),out=await newOutput();
 try{
  if(stale())return null;
  const layout=original?null:plan();
  for(let i=1;i<=doc.numPages;i++){
    if(stale())return null;
    const progress=(original?tr('rendering'):tr('cleaning'))+' · '+i+' / '+doc.numPages;
    if(busy)busyText(progress);else if(view!=='input')notify(progress);
    const page=await doc.getPage(i),v=page.getViewport({scale:1});
    if(stale()){page.cleanup();return null}
    const sheet=out.addPage([v.width,v.height]);
    if(!mark&&layout?.[i-1].blank){page.cleanup();continue}
    const canvas=document.createElement('canvas');
    try{
      const ctx=canvas.getContext('2d',{willReadFrequently:!!value});
      await paint(page,Math.min(220/72,4200/Math.max(v.width,v.height)),canvas,original);
      if(stale())return null;
      // Process narrow bands to avoid holding a second full-size readback.
      if(value)for(let y=0;y<canvas.height;y+=128){
        const band=ctx.getImageData(0,y,canvas.width,Math.min(128,canvas.height-y));
        cleanPixels(band.data,value);
        ctx.putImageData(band,0,y);
      }
      const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.96));
      if(stale())return null;
      if(!blob)throw Error(tr('rasterFailed',i));
      const image=await out.embedJpg(await blob.arrayBuffer());
      sheet.drawImage(image,{width:v.width,height:v.height});
    }finally{page.cleanup();canvas.width=0}
  }
  return stale()?null:await out.save();
 }finally{await doc.destroy()}
}
function calculator(){
 const n=total();
 info(tr('copies'),`<label>${tr('classSizes')}<input id="students" value="45, 48, 46"></label>
 <label class="between">${tr('spares')}<input type="number" id="spare" min="0" max="500" value="2"></label>
 <p class="muted">${tr('estimateHint',n)}</p><div id="estimate" aria-live="polite"></div>`);
 function count(){
   const counts=$('students').value.trim().split(/[,，、\s]+/).map(Number);
   const extra=$('spare').valueAsNumber;
   if(!counts.every(v=>Number.isInteger(v)&&v>0&&v<=10000)||!Number.isInteger(extra)||extra<0||extra>500){
     $('estimate').textContent=tr('badCount');return
   }
   const sets=counts.reduce((a,n)=>a+n+extra,0);
   $('estimate').innerHTML=`<b>${tr('estimateTotal',sets,sets*Math.ceil(n/2))}</b>`+
     counts.map((v,i)=>`<div class="between"><span>${tr('classLine',i+1,v+extra)}</span>${tr('sheetCount',(v+extra)*Math.ceil(n/2))}</div>`).join('');
 }
 $('spare').oninput=$('students').oninput=count;count();
}
