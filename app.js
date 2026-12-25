const $=id=>document.getElementById(id);
const icons={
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
let reader,input,source,output,readyKey='',outBytes,name='数学练习卷 · 示例',mode='split',view='input',index=0,zoom=1,epoch=0,railKey='',generation=0,flags='',busy=false;
const grouping=()=>({mode,columns:+$('cols').value,groups:papers.map(g=>g.count),pad:papers.length>1&&$('pad').checked});
const settings=()=>({...grouping(),mark:$('pad').checked&&$('mark').checked,compat:$('compat').checked,size:$('paper').value,orientation:$('orientation').value,margin:+$('margin').value,ink:+$('ink').value,cut:Number($('cut').value)/100,rule:$('correct').checked?$('parity').value:'off',custom:$('custom').value});
const key=()=>generation+JSON.stringify(settings());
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
   (reuse?'本窗口沿用':'本卷使用')+label+' 试印结果，'+(on?'旋转偶数页。':'无需旋转。')+'更换打印机或翻转方式后请重新试印。':
   '当前纸张尺寸或方向与 '+label+' 试印不一致，已暂停纠正。请按新设置试印。';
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
 info('暂时无法处理','<p id="errorText"></p><p class="muted">请检查文件是否为未加密的标准 PDF。复杂表单或特殊编码的文件，可先用原软件另存为普通 PDF。</p>');
 $('errorText').textContent=e.message||String(e);
}
const busyText=label=>{$('busyLabel').textContent=label};
async function lock(label,fn){
 if(busy)return;
 $('app').inert=true;busy=true;busyText(label);$('busy').hidden=false;
 try{await fn()}catch(e){fail(e)}finally{busy=false;$('app').inert=false;$('busy').hidden=true}
}
function notify(t){$('status').textContent=t}
async function load(data,title,isSample=false,groups=null,retain=false){
 const src=await PDFDocument.load(data,{updateMetadata:false}).catch(()=>{throw Error('文件已加密、损坏或格式不支持。请使用可正常打开的未加密 PDF。')});
 const pages=src.getPages();if(!pages.length)throw Error('文件没有可用页面。');
 const shapes=pages.map(shape),p=shapes[0];
 const hasExtras=pages.some(pg=>pg.node.Annots()?.size()>0);
 const next=await openDoc(data);
 if(next.numPages!==pages.length){await next.destroy();throw Error('无法核对文件页数，请重新保存为标准 PDF。')}
 cancelPreparation();sourceShapes=shapes;clearTimeout(timer);
 epoch++;generation++;
 input?.destroy();output?.destroy();output=null;readyKey='';outBytes=null;
 input=next;source=data;name=title;
 papers=groups||[{name:title,count:pages.length}];
 $('badge').textContent=papers.length>1?papers.length:'';
 $('padLabel').hidden=papers.length===1;
 $('fileTitle').textContent=name;$('fileTitle').title=name;
 flags=hasExtras?'检测到批注、链接或表单。默认只输出正文。':'';
 $('compatPanel').open=hasExtras||(retain&&$('compat').checked);
 $('sizes').textContent=`原稿  ${Math.round(p.W*p.unit/mm)} × ${Math.round(p.H*p.unit/mm)} mm${pages.length>1?'（首页）':''}`;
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
 $('inkValue').textContent=s.ink?s.ink+'%':'关闭';
 $('marginValue').textContent=s.margin+' mm';
 $('paper').options[0].textContent=mode==='join'?'默认 · A3':split?'默认 · A4':'原尺寸';
 $('cutPanel').hidden=!split;$('ratio').textContent=Number($('cut').value)+'%';
 $('modeInfo').textContent=split?'':mode==='join'?'每两页左右并排，末页不足时右侧留白。':s.size==='auto'?'保持原稿纸张尺寸和阅读方向。':'内容按比例缩放，横竖混排时可统一纸张方向。';
 $('turn').hidden=s.rule==='off';$('custom').hidden=s.rule!=='custom';
 $('direction').textContent=s.rule==='off'?'如果双面打印后背面上下颠倒，请开启纠正，保留原打印机的翻转设置。':'按排版后的页码旋转。请勿同时更改打印机的翻转设置。';
 $('count').textContent=length()+' 页';$('railTitle').textContent=view==='input'?'原稿':'输出';
 const label=s.size==='auto'?(mode==='split'?'A4 纵向':mode==='join'?'A3 横向':'原尺寸'):s.size;
 const blanks=rows.filter(r=>r.blank).length;
 $('markPanel').hidden=!blanks;
 $('markHint').textContent=s.mark?'标记只加在自动补白页上。先试印一套，确认打印机保留了这些页。':'如果打印机跳过空白页，可开启标记后试印。';
 $('stats').innerHTML=`<div class="between">输出纸张<b>${label}</b></div><div class="between">页数变化<b>${input.numPages} 页 → ${n} 页</b></div><div class="between">双面用纸<b>每份约 ${Math.ceil(n/2)} 张</b></div>`;
 if(blanks)$('stats').innerHTML+=`<div class="between">防串页补白<b>${blanks} 页</b></div>`;
 $('compatPanel').querySelector('summary').textContent=s.compat?'PDF 兼容模式 · 已开启':'PDF 兼容模式';
 $('compatNote').textContent=s.compat?'整卷将转成图片，文字无法选取。请核对批注和表单是否完整。':flags+'如需保留可打印的批注或填表内容，请开启后核对预览。';
 $('warning').textContent=(papers.length>1&&!s.pad&&rows.some((r,i)=>i%2&&r.group!==rows[i-1].group)?'有两份试卷共用一张纸。双面打印建议开启分卷补白。':'')+(blanks&&!s.mark?' 请关闭打印机的「跳过空白页」，以免试卷串页。':'')+(s.rule==='even'&&n===1?' 当前只有一页，无背面可旋转。':'');
 document.querySelectorAll('[data-mode],[data-view]').forEach(btn=>{
   const selected=btn.dataset.mode===mode||btn.dataset.view===view;
   btn.classList.toggle('sel',selected);btn.setAttribute('aria-pressed',selected);
 });
 index=Math.min(length()-1,Math.max(0,index));
 const unit=view==='both'?'张':'页';
 $('jump').value=position();
 $('jump').setAttribute('aria-label',view==='both'?'跳转到第几张纸':'跳转页码');
 $('prev').setAttribute('aria-label','上一'+unit);$('next').setAttribute('aria-label','下一'+unit);
 $('jump').style.width=(Math.max(2,String(limit()).length)+1.8)+'ch';
 $('position').textContent='/ '+limit()+(view==='both'?' 张':'');
 validateRange();
 $('prev').disabled=position()===1;$('next').disabled=position()===limit();
 $('fit').textContent=zoom===1?'适合窗口':Math.round(100*zoom)+'%';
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
  $('thumbs').innerHTML=Array.from({length:length()},(_,i)=>`<button aria-label="第 ${i+1} 页" data-pos="${i}"><canvas width="94" height="78" data-page="${i+1}"></canvas>${i+1}</button>`).join('');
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
 if(wait){$('stage').replaceChildren();notify('正在生成打印预览…')}
 try{
  if(showing&&!validateRange()){cancelPreparation();notify('请修改旋转页码');return}
  const doc=showing?await prepared():input;
  if(!doc||ticket!==epoch)return;
  rail();
  await renderPages(doc,ticket,showing);
 }catch(e){
  if(ticket!==epoch)return;
  $('stage').replaceChildren();notify('预览失败，请检查设置或原稿');fail(e);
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
    }else el.textContent='无背页';
    if(!both){
      if(!showing&&mode==='split'){
        if(grouping().columns===3){divider(el,100/3);divider(el,200/3)}else divider(el);
      }
      nodes.push(el);break;
    }
    const wrap=document.createElement('div'),label=document.createElement('div'),note=document.createElement('span');
    wrap.className='side';wrap.style.width=el.style.width;label.className='caption';
    const row=rows[pos],title=(side?'背面':'正面')+(row?' · 第 '+(pos+1)+' 页':'');
    label.textContent=title;
    if(row){
      const turned=(!row.blank||settings().mark)&&turns.has(pos+1);
      const file=papers.length>1?papers[row.group].name:'';
      note.textContent=[row.blank?(settings().mark?'补白标记':'分卷补白'):'',turned?'已旋转 180°':'',file].filter(Boolean).join(' · ')||'方向不变';
      if(turned)note.className='turned';
      el.title='查看'+title+' · '+note.textContent;
      el.onclick=()=>{if(ticket===epoch){index=pos;toView('output');refresh()}};
    }else note.textContent='本张仅印正面';
    note.title=note.textContent;
    label.append(note);wrap.append(el,label);nodes.push(wrap);
  }
  $('stage').replaceChildren(...nodes);
  if(both){
    const cross=rows[start+1]&&rows[start].group!==rows[start+1].group;
    notify(cross?'两份试卷共用一张纸，可开启「分卷补白防串页」':'第 '+(start/2+1)+' 张 · 点击纸面查看单页');
    return;
  }
  const row=rows?.[index];
  const group=showing?row.group:plan().find(r=>r.i===index||(r.pair&&r.i+1===index))?.group;
  const prefix=papers.length>1?papers[group].name+' · ':'';
  notify(prefix+(showing?`输出第 ${index+1} 页 · ${index%2?'背面':'正面'}${row.blank?(settings().mark?' · 补白标记':' · 补白'):turns.has(index+1)?' · 已旋转 180°':''}`:mode==='split'&&grouping().columns===2?'拖动蓝线调整裁切位置':'可拖入多份 PDF 或图片'));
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
 info('直接打印受限','<p id="printReason"></p><div class="between actions"><button class="secondary" id="review">返回设置</button><button class="primary" id="printExport">导出 PDF</button></div>');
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
   busyText('正在取消…');
 };
 try{
   const doc=testDoc||await prepared();
   if(!doc&&!cancelled)throw Error('排版设置已更改，请核对预览后重新打印。');
   for(let n=1;!cancelled&&n<=doc.numPages;n++){
     busyText(`准备打印 ${n} / ${doc.numPages} · ${dpi} dpi`);
     const page=await doc.getPage(n);
     if(cancelled){page.cleanup();break}
     const canvas=document.createElement('canvas');
     try{await paint(page,dpi/72,canvas)}finally{page.cleanup()}
     box.append(canvas);
   }
   if(cancelled){
     if(!testDoc&&view==='input')await refresh();
     notify('已取消打印');return false;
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
$('paper').innerHTML='<option value="auto">原尺寸</option>'+Object.entries(paperSizes).map(([name,[w,h]])=>`<option value="${name}">${name} · ${w}×${h} mm</option>`).join('');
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
 $('theme').title=dark?'切换到浅色':'切换到深色';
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
 else{e.target.value=position();notify('请输入 1 至 '+limit()+' 之间的数字')}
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
 lock('准备打印…',()=>printDoc(spec));
};
$('export').onclick=()=>lock('导出 PDF…',async()=>{
 if(await prepared()){
   const tag=settings().size==='auto'?{keep:'原尺寸',split:'A4',join:'A3'}[mode]:settings().size;
   download(outBytes,name+' - '+tag+(flipSet().size?' 已纠正':'')+' - '+productName);
   notify('已生成打印副本，原稿未修改')
 }
});
function testResult(flipped,size){
 const action=rotate=>rotate?'旋转偶数页 180°':'关闭倒置纠正';
 info('背面的箭头朝哪边？',`<p>先让正面箭头朝上，按平时的习惯翻到背面。选下方的实际结果，应用到当前试卷。</p>
 <div class="answers">
 <button class="secondary" id="arrowUp"><b>↑</b>朝上<span>${action(flipped)}</span></button>
 <button class="secondary" id="arrowDown"><b>↓</b>朝下<span>${action(!flipped)}</span></button>
 </div>
 <label><input type="checkbox" id="reuse"> 本窗口换卷时沿用试印结果</label>
 <p class="muted">仅适用于相同纸张尺寸、方向和打印机设置。刷新页面即清除。</p>
 <p class="muted">本次测试${flipped?'已旋转背面 180°':'未旋转背面'}。选择结果会替换当前的旋转规则。请保持打印机设置不变，再试印一张确认。</p>
 <button class="link" id="skipTest">尚未试印，保留原设置</button>`);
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
  info('请先统一纸张',`<p>输出第 ${mismatch+1} 页与首页的尺寸或方向不同，一张测试纸无法代表整卷。</p><p>在「单页」中选择具体纸型并统一方向，或将不同规格的试卷分开测试。</p>`);
  return;
 }
 const size=sizes[0];
 info('双面测试页',`<p>用一张纸确认方向。请在打印窗口开启双面打印，选择每面 1 页。保持和正式打印相同的纸张方向、翻转方式和纸张尺寸。</p>
 <p id="testSize"></p>
 <p><label><input id="testFlip" type="checkbox"> 将测试页的背面旋转 180°</label></p>
 <p class="muted">首次测试请先取消勾选。试印后按习惯翻页，再选择背面箭头的实际方向。</p>
 <div class="between actions"><button class="secondary" id="getTest">保存测试 PDF</button><button id="doTest" class="primary">打印测试页</button></div>`);
 $('testSize').textContent='按输出首页测试 · '+size.map(v=>Math.round(v/mm)).join(' × ')+' mm';$('testFlip').checked=settings().rule==='even';
 for(const id of ['getTest','doTest'])$(id).onclick=()=>{
  const land=size[0]>size[1],flip=$('testFlip').checked;
  $('dialog').close();
  lock('生成双面测试页…',async()=>{
   const bytes=await testSheet(land,new Set(flip?[2]:[]),size);
   if(id==='getTest')download(bytes,productName+' 双面测试'+(flip?' - 背面已旋转':''));
   else{const doc=await openDoc(bytes);try{if(!await printDoc(printPlan([size,size]),doc))return}finally{doc.destroy()}}
   testResult(flip,size);
  })
 };
};
$('guide').onclick=()=>{
 info(productName+' 使用手册',`<h3>01　打开与排版</h3>
 <p>拖入多份 PDF、JPG 或 PNG。连续的图片组成一份。点「整理」可追加文件、调整文件顺序，展开每一份就能移动、旋转和删除单页。</p>
 <p>「单页」保留原尺寸或等比缩放。「拆分」默认 A4，支持统一蓝线或三等分。「拼版」按顺序左右并排，默认 A3，每份独立拼版。选择 8 开或 16 开时请按毫米核对实物规格。</p>
 <p>多份文件默认启用「分卷补白防串页」，排版后的奇数页卷末补一页白纸，包括最后一份。请关闭打印机的「跳过空白页」。无法关闭时，可给补白页印上「此页留白」，先试印确认。原稿自带的空白页不会添加标记。若关闭补白，前一份末页和下一份首页可能共用一张纸。</p>
 <h3>02　背面上下颠倒怎么办？</h3>
 <div class="example"><div><b>↑</b>正面</div><div class="invert"><b>↑</b>背面</div>→<div><b>↑</b>正面</div><div><b>↑</b>背面</div></div>
 <p>像书一样左右翻时，通常纵向选长边、横向选短边。如果打印机无法调整，用「双面测试页」试一张。翻到背面，在弹窗里选箭头朝上或朝下，工具会据此开启或关闭偶数页旋转。保持打印机设置不变。</p>
 <p>勾选「本窗口换卷时沿用试印结果」后，相同尺寸和方向的试卷会自动套用最近一次结果。更换打印机或翻转方式后，请清除并重试。手动更改旋转规则、点「还原」或刷新页面都会清除记录。</p>
 <p>「正反对照」从第 1 页开始，两页一张。下方输入张数可跳转，点击纸面查看单页。补白会导出空白页，「无背页」不会增加页数。实际翻转方向要用测试页确认。</p>
 <p>按最终输出页码旋转。预览中的背面会倒置，这是给打印机的补偿。请从第 1 页起印，每面 1 页，关闭打印机的自动旋转和额外拼版。</p>
 <h3>03　扫描件与打印</h3>
 <p>在「页边距与扫描优化」中可调整留白。开启「黑白去灰底」会把整份试卷转为灰度图，文字不能选取，强度过高可能让浅色字消失。</p>
 <p>准备打印期间可点「取消打印」，当前页转换结束后停止。系统打印窗口出现后，请在该窗口取消。</p>
 <p>原稿按打印外观显示，默认导出仅保留正文。需要打印批注或已填写的表单时，开启「PDF 兼容模式」将整卷转为图片。请在「打印预览」逐页核对，部分批注、表单和图层仍可能缺失，无法保留数字签名效力。裁切只隐藏画面外的内容，不能用于隐去敏感信息。请使用有权处理的普通试卷。</p>
 <p>在底部输入页码可跳页。直接打印会按页数和尺寸自动选择 144 至 220 dpi，超过预算时请导出 PDF。打印时需自行设置双面、纸张和缩放。建议导出 PDF 后复核边距，复杂或较长的卷子优先用阅读器打印。导出不会覆盖原稿。</p>
 <p class="muted">试卷打印助手　0.4.2　｜　离线版 · 文件只在内存中处理</p>
 <div class="between"><button class="link" id="demo">重新打开示例</button><button class="link" id="licenses">开源许可</button></div>`);
 $('licenses').onclick=()=>{info('开源许可','<p>试卷打印助手采用 MIT 许可。第三方组件分别适用下列许可条款。</p><pre id="notices"></pre>');$('notices').textContent=Object.entries(licenses).map(([k,v])=>k+'\n'+v).join('\n\n')};
 $('demo').onclick=()=>{$('dialog').close();lock('载入示例…',async()=>load(await sample(),'数学练习卷 · 示例',true))};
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
lock('正在打开 '+productName+'…',async()=>{
 reader=await import(moduleUrl('pdf'));
 reader.GlobalWorkerOptions.workerSrc=moduleUrl('pdf.worker');
 await load(await sample(),'数学练习卷 · 示例',true);
});
