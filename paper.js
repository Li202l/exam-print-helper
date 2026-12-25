// Dimensions are points. Normalize input rotation before clipping in visible coordinates.
const {PDFDocument,PDFName,degrees,pushGraphicsState,popGraphicsState,concatTransformationMatrix,rectangle,clip,endPath}=PDFLib;
const mm=72/25.4,A4=[210*mm,297*mm],A3=[420*mm,297*mm];
const productName='试卷打印助手';
async function newOutput(){
  const doc=await PDFDocument.create();
  doc.setProducer(productName);
  doc.setCreator(productName);
  return doc;
}
// Match PDF.js: show only the intersection of the crop and physical media.
function visibleBox(p){
  const edges=({x,y,width,height})=>[
    Math.min(x,x+width),Math.min(y,y+height),
    Math.max(x,x+width),Math.max(y,y+height)
  ];
  const media=edges(p.getMediaBox()),crop=edges(p.getCropBox());
  const [l,b,r,t]=media.map((v,i)=>i<2?Math.max(v,crop[i]):Math.min(v,crop[i]));
  return r>l&&t>b?[l,b,r,t]:media;
}
function shape(p){
  const [x,y,right,top]=visibleBox(p);
  const w=right-x,h=top-y;
  const r=(p.getRotation().angle%360+360)%360;
  const raw=p.node.lookup(PDFName.of('UserUnit'))?.asNumber();
  const unit=raw>0?raw:1;
  if(!(w>0&&h>0&&unit>0)||r%90)throw Error('原稿尺寸或旋转角度异常。');
  const [W,H]=r%180?[h,w]:[w,h];
  const [dx,dy]=({0:[0,0],90:[0,w],180:[w,h],270:[h,0]})[r];
  return {W,H,dx,dy,r,unit,box:{left:x,bottom:y,right:x+w,top:y+h}};
}
function rotations(n,rule,custom){
  const set=new Set();
  if(rule==='custom'){
    for(const token of custom.trim().split(/[,，、\s]+/)){
      if(!/^\d+(-\d+)?$/.test(token))throw Error('请填写输出页码，例如 2, 4, 6-8。');
      let [a,b=a]=token.split('-').map(Number);
      if(a<1||b>n||b<a)throw Error('请检查页码范围，当前输出共 '+n+' 页。');
      for(let i=a;i<=b;i++)set.add(i);
    }
  }else if(rule!=='off')for(let j=rule==='even'?2:1;j<=n;j+=2)set.add(j);
  return set;
}
// One source of truth for preview, sheet counts, padding, and export.
const paperSizes={
 A4:[210,297], A3:[297,420], 'B5 (ISO)':[176,250], 'B4 (ISO)':[250,353],
 'B5 (JIS)':[182,257], 'B4 (JIS)':[257,364],
 '16 开':[185,260], '8 开':[260,368], '大 16 开':[210,285], '大 8 开':[285,420]
};
function sheetPlan(n,{groups=[n],mode,pad=false,columns=2}){
 if(groups.some(v=>!Number.isInteger(v)||v<1)||groups.reduce((a,b)=>a+b,0)!==n)throw Error('分卷页数与原稿不符。');
 const plan=[];
 let start=0;
 for(const [group,count] of groups.entries()){
   const end=start+count;
   for(let i=start;i<end;i+=mode==='join'?2:1){
     if(mode==='split'){
       for(let part=0;part<columns;part++)plan.push({i,group,part});
     }else plan.push({i,group,pair:mode==='join'&&i+1<end});
   }
   // Never put the next paper on the right half or back of this one.
   if(pad&&plan.length%2)plan.push({i:end-1,group,blank:true});
   start=end;
 }
 return plan;
}
function outputSize({W,H,unit},{mode,size,orientation='auto'}){
 if(!size||size==='auto')return mode==='join'?A3:mode==='split'?A4:[W*unit,H*unit];
 const dims=paperSizes[size].map(n=>n*mm);
 const landscape=mode==='join'||(mode==='keep'&&(orientation==='land'||(orientation==='auto'&&W>H)));
 return landscape?dims.reverse():dims;
}
// PDF files often round paper dimensions to a whole point.
function samePaper([w,h],[a,b]){
  return Math.abs(a-w)<=1&&Math.abs(b-h)<=1;
}
function firstMismatch(sizes){
  return sizes.findIndex(size=>!samePaper(sizes[0],size));
}
// Bound the sum of RGBA canvas surfaces, not the browser's total memory.
function printPlan(sizes){
  const [w,h]=sizes[0];
  const mixed=firstMismatch(sizes);
  if(mixed>=0)return {error:'第 '+(mixed+1)+' 页的纸张尺寸或方向与首页不同。请在「单页」中选择具体纸型和统一方向，或导出 PDF 分组打印。'};
  const budget=84000000;
  const maxW=Math.max(...sizes.map(s=>s[0])),maxH=Math.max(...sizes.map(s=>s[1]));
  for(let dpi=220;dpi>=144;dpi--){
    const width=Math.ceil(maxW*dpi/72),height=Math.ceil(maxH*dpi/72);
    const pixels=width*height*sizes.length;
    if(width<=4500&&height<=4500&&pixels<=budget)return {dpi,pixels,w,h};
  }
  return {error:'这份文件共 '+sizes.length+' 页。为避免占用过多内存或降低试题清晰度，请导出 PDF 后用阅读器打印。'};
}
async function arrange(bytes,options,stale=()=>false){
  const {mode,cut=.5,rule='off',custom='',margin=0,columns=2}=options;
  if(!['keep','join','split'].includes(mode)||![2,3].includes(columns)||!(cut>0&&cut<1)||!Number.isFinite(margin)||margin<0)throw Error('排版参数无效。');
  const src=await PDFDocument.load(bytes,{updateMetadata:false});
  if(stale())return null;
  const pages=src.getPages(),info=pages.map(shape);
  const plan=sheetPlan(pages.length,options), flip=rotations(plan.length,rule,custom);
  const out=await newOutput();
  const valid=[];
  pages.forEach((p,i)=>{
    // Layout copies printed page content, not links/actions or interactive controls.
    p.node.delete(PDFName.of('Annots'));
    if(p.node.Contents())valid.push(i);
  });
  const refs=await out.embedPages(valid.map(i=>pages[i]),valid.map(i=>info[i].box));
  if(stale())return null;
  const forms=new Map(valid.map((i,j)=>[i,refs[j]]));
  function place(page,i,left,right,x,y,width,height){
    if(!forms.has(i))return;
    const {H,r,dx,dy}=info[i];
    const k=Math.min(width/(right-left),height/H);
    const px=x+(width-(right-left)*k)/2,py=y+(height-H*k)/2;
    page.pushOperators(pushGraphicsState(),rectangle(px,py,(right-left)*k,H*k),clip(),endPath());
    page.drawPage(forms.get(i),{x:px+(dx-left)*k,y:py+dy*k,xScale:k,yScale:k,rotate:degrees(-r)});
    page.pushOperators(popGraphicsState());
  }
  // Only generated padding gets a visible label. Preserve blank pages in the source.
  let mark;
  if(options.mark&&plan.some(row=>row.blank)){
    const {el,text}=sheetCanvas(640,144);
    text('此页留白',320,104,88,500,'center');
    const png=await new Promise(resolve=>el.toBlob(resolve,'image/png'));
    if(!png)throw Error('无法绘制补白标记，请关闭标记后重试。');
    mark=await out.embedPng(await png.arrayBuffer());
  }
  const border=margin*mm;
  for(const [j,{i,part,pair,blank}] of plan.entries()){
    if(j&&j%32===0)await new Promise(resolve=>setTimeout(resolve,0));
    if(stale())return null;
    const {W}=info[i];
    const [w,h]=outputSize(info[i],options);
    const sheet=out.addPage([w,h]);
    if(blank&&!mark)continue;
    const frame=mode==='join'?w/2:w;
    if(Math.min(frame,h)<=2*border)throw Error('页边距过大，请减小留白。');
    sheet.pushOperators(pushGraphicsState());
    if(flip.has(j+1))sheet.pushOperators(concatTransformationMatrix(-1,0,0,-1,w,h));
    if(blank){
      const dim=mark.scaleToFit(Math.min(112,w-2*border),h-2*border);
      sheet.drawImage(mark,{...dim,x:(w-dim.width)/2,y:(h-dim.height)/2});
      sheet.pushOperators(popGraphicsState());
      continue;
    }
    const cuts=mode!=='split'?[0,1]:columns===3?[0,1/3,2/3,1]:[0,cut,1];
    const k=part||0;
    place(sheet,i,W*cuts[k],W*cuts[k+1],border,border,frame-2*border,h-2*border);
    if(pair)place(sheet,i+1,0,info[i+1].W,frame+border,border,frame-2*border,h-2*border);
    sheet.pushOperators(popGraphicsState());
  }
  return out.save();
}

// Original fictional practice sheet and duplex calibration sheets.
function sheetCanvas(w,h){
  const el=document.createElement('canvas');el.width=w;el.height=h;
  const c=el.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,w,h);c.fillStyle='#202126';
  function text(s,x,y,sz=22,weight=400,align='left'){
    c.font=weight+' '+sz+'px "Microsoft YaHei","PingFang SC",sans-serif';
    c.textAlign=align;c.fillText(s,x,y);
  }
  function line(x,y,x2,y2,l=1){
    c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle='#35363a';c.lineWidth=l;c.stroke();
  }
  return {el,c,text,line};
}
async function addCanvas(doc,el,size){
  const data=await new Promise(r=>el.toBlob(r,'image/png'));
  const image=await doc.embedPng(await data.arrayBuffer());
  const page=doc.addPage(size);page.drawImage(image,{width:size[0],height:size[1]});
}
async function sample(){
 const doc=await PDFDocument.create();
 for(let j=0;j<2;j++){
  const {el,c,text,line}=sheetCanvas(1680,1188);
  for(let k=0;k<2;k++){
   const n=j*2+k+1,t=n*3;
   c.save();c.translate(k*840,0);
   text('七年级数学　·　综合练习',72,72,17);text('练习卷  /  0'+n,766,72,17,400,'right');line(72,90,766,90,2);
   if(n===1){
    text('七年级数学单元练习',420,162,40,650,'center');
    text('班级 __________　 姓名 __________　 日期 __________',420,222,21,400,'center');
   }else{
    text(['','', '几何与测量','方程与应用','综合与探究'][n],72,164,36,650);
    text('请在相应区域内填写答案，并写出必要的解题过程。',72,217,21);
   }
   text('一、填空题',72,297,26,650);
   text(`1.   若  2x + ${t} = ${t+8}，则 x 的值为 __________ 。`,74,362);
   text(`2.   一个正方形的边长为 ${t} cm，它的面积是 __________ cm²。`,74,425);
   text('二、计算题',72,512,26,650);
   text(`3.   计算： (−${t}) × 4 + 18 ÷ 3`,74,576);
   text(`4.   解方程： 3(x − 2) = ${t} + x`,425,576);
   line(72,719,378,719);line(420,719,766,719);
   text('三、图形与应用',72,808,26,650);
   text(`5.   如图，三角形 ABC 的底边 BC 长 ${t+2} cm，`,74,871,21);
   text('       高 AD 为 6 cm。求三角形 ABC 的面积。',74,915,21);
   line(534,996,751,996,2);line(534,996,617,853,2);line(617,853,751,996,2);
   c.setLineDash([7,5]);line(617,853,617,996);c.setLineDash([]);
   line(617,981,632,981);line(632,981,632,996);
   text('A',609,842,19);text('B',514,1004,19);text('C',758,1004,19);text('D',609,1023,19);
   line(72,1080,766,1080);text(`第 ${n} 页　共 4 页`,420,1124,17,400,'center');
   c.restore();
  }
  await addCanvas(doc,el,A3);
 }
 return doc.save();
}
async function testSheet(landscape,flip,size){
 const doc=await newOutput();
 for(let i=0;i<2;i++){
  const [w,h]=landscape?[1680,1188]:[840,1188];
  const {el,c,text,line}=sheetCanvas(w,h);
  if(flip.has(i+1)){c.translate(w,h);c.rotate(Math.PI)}
  c.strokeStyle='#333';c.lineWidth=2;c.strokeRect(52,52,w-104,h-104);
  text(productName+'    /    双面打印测试',84,115,23,600);
  text((i+1)+' / 2',w-85,115,23,500,'right');line(84,146,w-84,146);
  const mid=w/2;line(mid,445,mid,262,12);line(mid-66,333,mid,262,12);line(mid+66,333,mid,262,12);
  text('上 边',mid,512,32,600,'center');
  text(i?'背面   02':'正面   01',mid,690,80,650,'center');
  text(i?'如果箭头朝下，请切换背面倒置纠正后再试。':'请按平时阅读试卷的方式翻到背面。',mid,810,28,400,'center');
  line(84,1025,w-84,1025);text('下边',mid,1088,24,400,'center');
  await addCanvas(doc,el,size||(landscape?A3:A4));
 }
 return doc.save();
}
