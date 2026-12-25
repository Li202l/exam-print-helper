// Local file workflow, synthetic data only. Use EXAM_PRINT_EDGE for installed Windows Edge.
const {chromium}=require('playwright');
const {PDFDocument,degrees}=require('pdf-lib');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const wait=n=>new Promise(r=>setTimeout(r,n));
let edge, browser;
async function launch(){
 if(!process.env.EXAM_PRINT_EDGE)return chromium.launch();
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'exam-print-browser-'));
 edge=spawn(process.env.EXAM_PRINT_EDGE,['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-sync','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:'ignore'});
 const endpoint=path.join(dir,'DevToolsActivePort');
 for(let i=0;i<150&&!fs.existsSync(endpoint);i++)await wait(100);
 const [port,url]=fs.readFileSync(endpoint,'utf8').trim().split(/\r?\n/);
 return chromium.connectOverCDP('ws://127.0.0.1:'+port+url);
}
async function fixture(name,count,{mixed=false,crop=false}={}){
 const doc=await PDFDocument.create();
 for(let n=1;n<=count;n++){
  const pg=doc.addPage([595.28,841.89]);
  if(mixed&&n===2)pg.setRotation(degrees(90));
  if(crop)pg.setCropBox(-12,-10,720,990);
  pg.drawText(name+' / TOP '+n,{x:36,y:772,size:19});
  pg.drawText('Bottom',{x:36,y:48,size:14});
 }
 return {name:name+'.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};
}
async function annotated(){
 const doc=await PDFDocument.create(),page=doc.addPage([400,500]);
 page.drawText('Printable notes and form',{x:32,y:440,size:17});
 const field=doc.getForm().createTextField('grade');
 field.setText('Grade 7');
 field.addToPage(page,{x:40,y:150,width:210,height:40});
 for(const [x,color,flags] of [[40,'1 0 0',4],[200,'0 0 1',0]]){
  const ap=doc.context.flateStream(color+' rg 0 0 100 60 re f',{Type:'XObject',Subtype:'Form',BBox:[0,0,100,60],Resources:{}});
  page.node.addAnnot(doc.context.register(doc.context.obj({Type:'Annot',Subtype:'Square',Rect:[x,300,x+100,360],F:flags,AP:{N:doc.context.register(ap)}})));
 }
 return {name:'Notes.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};
}
async function checkLanguages(dest,issues){
 const url=pathToFileURL(path.join(root,'试卷打印助手.html')).href;
 for(const [tag,lang,title] of [['en-US','en','Exam Print Helper'],['zh-HK','zh-TW','試卷列印助手']]){
   const p=await browser.newPage({locale:tag,offline:true,viewport:{width:1320,height:860}});
   p.setDefaultTimeout(18000);
   p.on('pageerror',e=>issues.push(e.message));
   p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())});
   const shot=async suffix=>{if(dest)await p.screenshot({path:path.join(dest,lang+'-'+suffix+'.png')})};
   const ready=()=>p.waitForFunction(()=>!busy&&document.querySelector('#stage canvas')&&!document.querySelector('#dialog').open);
   await p.goto(url);await ready();
   assert.equal(await p.title(),title);
   assert.equal(await p.inputValue('#language'),'auto');
   assert.equal(await p.getAttribute('html','lang'),lang);
   assert.equal(await p.innerText('#export'),lang==='en'?'Export PDF':'匯出 PDF');
   assert(!await p.evaluate(()=>document.body.innerText.includes('{{')));
   await shot('demo');
   await p.click('#guide');
   assert.match(await p.innerText('#dialogTitle'),lang==='en'?/Guide/:/使用手冊/);
   assert.match(await p.innerText('#body'),lang==='en'?/flip/i:/印表機/);
   await p.click('.close');
   await p.click('#copies');
   assert.match(await p.innerText('#estimate'),lang==='en'?/sheets/:/張紙/);
   await p.click('.close');
   await p.click('#test');
   assert.equal(await p.innerText('#dialogTitle'),lang==='en'?'Duplex test sheet':'雙面測試頁');
   await p.evaluate(()=>{
     const create=URL.createObjectURL.bind(URL);
     URL.createObjectURL=blob=>{if(blob.type==='application/pdf')window.testBlob=blob;return create(blob)};
     HTMLAnchorElement.prototype.click=function(){window.testFilename=this.download};
   });
   await p.click('#getTest');
   await p.waitForFunction(()=>window.testFilename&&!busy);
   assert((await p.evaluate(()=>window.testFilename)).startsWith(title));
   const bytes=Buffer.from(await p.evaluate(async()=>Array.from(new Uint8Array(await window.testBlob.arrayBuffer()))));
   const pdf=await PDFDocument.load(bytes,{updateMetadata:false});
   assert.equal(pdf.getPageCount(),2);assert.equal(pdf.getCreator(),title);
   if(dest)fs.writeFileSync(path.join(dest,lang+'-test.pdf'),bytes);
   await p.click('#arrowDown');await ready();
   await p.waitForSelector('.side .turned');
   await p.click('#next');await p.waitForFunction(()=>index===2);
   await p.selectOption('#language','zh-CN');
   await p.waitForFunction(()=>!busy&&locale==='zh-CN'&&key()===readyKey&&document.querySelector('.turned')?.textContent.includes('已旋转'));
   assert(await p.evaluate(()=>index===2&&view==='both'&&settings().rule==='even'&&mode==='split'));
   await p.reload();await ready();
   assert.equal(await p.title(),'试卷打印助手');
   await p.selectOption('#language','auto');await ready();
   assert.equal(await p.title(),title);
   assert(await p.evaluate(()=>localStorage.getItem(preferenceKey)===null));
   const sample=await fixture('Test',3);
   sample.name='打印 & <Demo>.pdf';
   await p.setInputFiles('#pick',sample);
   await p.waitForFunction(()=>!busy&&name==='打印 & <Demo>');
   await p.selectOption('#paper','16 开');await p.click('#correct');
   await p.selectOption('#parity','custom');await p.fill('#custom','2');
   await p.waitForFunction(()=>readyKey===key()&&view==='output');
   await p.click('[data-view=both]');await p.waitForSelector('.side .turned');
   await p.evaluate(()=>{window.originalInput=input});
   const to=lang==='en'?'zh-TW':'en';
   await p.selectOption('#language',to);
   await p.waitForFunction(()=>readyKey===key()&&document.querySelector('.side .turned'));
   assert(await p.evaluate(()=>input===window.originalInput&&name==='打印 & <Demo>'&&view==='both'&&settings().size==='16 开'&&settings().custom==='2'&&settings().rule==='custom'));
   await p.click('#organize');
   assert((await p.innerText('.toggle')).includes('打印 & <Demo>'));
   assert.equal(await p.locator('.toggle demo').count(),0);
   await p.click('.close');
   await p.fill('#custom','9');
   assert.match(await p.innerText('#rangeError'),to==='en'?/last output page/:/頁碼範圍/);
   await p.fill('#custom','2');
   await p.waitForFunction(()=>readyKey===key()&&!$('export').disabled);
   for(const width of [820,540,360]){
     await p.setViewportSize({width,height:780});await p.waitForTimeout(280);
     assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth&&$('desk').scrollWidth<=$('desk').clientWidth));
     if(width===360)await shot('mobile-switch');
   }
   await p.close();
 }
 console.log('PASS: offline English and Traditional Chinese, localized PDFs, persistence and state preservation');
}
async function main(){
 browser=await launch();
 const p=await browser.newPage({viewport:{width:1320,height:860},offline:true,locale:'zh-CN'});
 p.setDefaultTimeout(25000);
 const issues=[];
 p.on('pageerror',e=>issues.push(e.message));
 p.on('request',req=>{if(/^https?:/.test(req.url()))issues.push(req.url())});
 const dest=process.env.EXAM_PRINT_REPORT;
 if(dest)fs.mkdirSync(dest,{recursive:true});
 const shot=async name=>{if(dest)await p.screenshot({path:path.join(dest,name+'.png')})};
 await p.goto(pathToFileURL(path.join(root,'试卷打印助手.html')).href);
 await p.waitForSelector('.divider');
 await p.waitForFunction(()=>!busy&&document.querySelector('#thumbs canvas').width>100);
 const brand=(await p.innerText('.brand')).trim();
 assert.equal(brand,'试卷打印助手');assert.equal(await p.title(),brand);
 // Intercept the exact blob sent to the browser's download API, avoiding disk access.
 await p.evaluate(()=>{
   const create=URL.createObjectURL.bind(URL);
   URL.createObjectURL=blob=>{if(blob.type==='application/pdf')window.saveBlob=blob;return create(blob)};
   HTMLAnchorElement.prototype.click=function(){window.saved=this.download};
   window.print=()=>{window.job=Array.from(document.querySelectorAll('#sheets canvas'),c=>[c.width,c.height])};
 });
 const save=async(name)=>{
   await p.evaluate(()=>{window.saved=null});
   await p.click('#export');
   await p.waitForFunction(()=>window.saved&&!busy);
   const payload=await p.evaluate(async()=>{
     const fr=new FileReader();
     return await new Promise(resolve=>{fr.onload=()=>resolve(fr.result.split(',')[1]);fr.readAsDataURL(window.saveBlob)});
   });
   const data=Buffer.from(payload,'base64');
   if(dest)fs.writeFileSync(path.join(dest,name+'.pdf'),data);
   assert((await p.evaluate(()=>window.saved)).endsWith(' - '+brand+'.pdf'));
   const pdf=await PDFDocument.load(data,{updateMetadata:false});
   assert.equal(pdf.getCreator(),brand);
   assert.equal(pdf.getProducer(),brand);
   return pdf;
 };
 const open=async(files,title)=>{
  await p.setInputFiles('#pick',files);
  await p.waitForFunction(title=>!busy&&document.querySelector('#fileTitle').textContent===title,title);
 };
 await shot('preview');
 if(process.argv.includes('--update-preview'))await p.screenshot({path:path.join(root,'preview.png')});
 await p.click('#guide');
 assert.equal(await p.innerText('#dialogTitle'),brand+' · 使用手册');
 await p.click('#licenses');
 const notices=await p.innerText('#notices');
 assert(notices.includes(fs.readFileSync(path.join(root,'LICENSE'),'utf8').replace(/\r\n/g,'\n').trim()));
 for(const token of ['pdfjs-dist 5.6.205','pdf-lib 1.17.1','cmaps/LICENSE','LICENSE_OPENJPEG','LICENSE_LIBERATION','pako · Zlib','source distribution.'])assert(notices.includes(token),token);
 await p.click('.close');
 await p.click('#test');await p.click('#getTest');
 await p.waitForSelector('#arrowDown');
 if(dest){
   const test=await p.evaluate(async()=>Array.from(new Uint8Array(await window.saveBlob.arrayBuffer())));
   fs.writeFileSync(path.join(dest,'duplex.pdf'),Buffer.from(test));
 }
 await shot('arrows');
 await p.click('#arrowDown');
 await p.waitForFunction(()=>view==='both'&&settings().rule==='even'&&key()===readyKey);
 await p.click('#test');assert(await p.isChecked('#testFlip'));await p.click('#doTest');
 await p.waitForSelector('#arrowDown');
 assert.equal(await p.evaluate(()=>window.job.length),2);
 await p.evaluate(()=>{delete window.job});
 await p.click('#arrowDown');
 await p.waitForFunction(()=>settings().rule==='off'&&key()===readyKey);
 await p.click('#test');await p.click('#getTest');await p.click('#skipTest');
 assert.equal(await p.evaluate(()=>settings().rule),'off');
 await p.click('[data-view=output]');
 await p.click('#correct');
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('180'));
 const split=await save('split');
 assert.equal(split.getPageCount(),4);
 await p.click('[data-view=both]');
 await p.waitForSelector('.side .turned');
 assert.equal(await p.locator('#thumbs .sel').count(),2);
 assert.match(await p.innerText('#position'),/2 张/);
 await shot('pair-preview');
 await p.click('#next');
 await p.waitForFunction(()=>document.querySelector('.caption')?.textContent.includes('第 3 页'));
 await p.click('.side:last-child button');
 await p.waitForFunction(()=>view==='output'&&index===3&&!document.querySelector('.side'));
 await p.selectOption('#parity','custom');
 await p.fill('#custom','8');
 assert(await p.isDisabled('#print')&&await p.isDisabled('#export'));
 await p.fill('#custom','1,3');
 await p.waitForFunction(()=>index===0&&key()===readyKey);
 console.log('PASS: demo, split, duplex and invalid page range');
 const image=await p.evaluate(()=>{
   const c=document.createElement('canvas');c.width=480;c.height=640;
   const ctx=c.getContext('2d');ctx.fillStyle='#c7c7c7';ctx.fillRect(0,0,480,640);
   ctx.fillStyle='#222';ctx.fillRect(36,58,240,58);
   return ['jpeg','png'].map(type=>c.toDataURL('image/'+type).split(',')[1]);
 });
 const pics=image.map((str,i)=>({name:i?'sheet.png':'sheet.jpg',mimeType:i?'image/png':'image/jpeg',buffer:Buffer.from(str,'base64')}));
 await open(pics,'图片组 · 2 页');
 const photos=await save('photos');assert.equal(photos.getPageCount(),2);
 console.log('PASS: third-party notices, JPEG and PNG import');
 const a=await fixture('A',3,{crop:true}),b=await fixture('B',3);
 await open([a,b],'2 份试卷');
 assert(!await p.isChecked('#correct'));
 await p.click('#test');await p.click('#getTest');
 assert(!await p.isChecked('#reuse'));
 await p.check('#reuse');await p.click('#arrowDown');
 await p.waitForFunction(()=>settings().rule==='even'&&view==='both'&&key()===readyKey);
 await open(await fixture('Same',2),'Same');
 assert(await p.isChecked('#correct'));
 assert.match(await p.innerText('#calibrationNote'),/本窗口沿用/);
 await p.selectOption('#paper','A4');
 await p.selectOption('#orientation','land');
 assert(!await p.isChecked('#correct'));
 assert.match(await p.innerText('#calibrationNote'),/暂停/);
 await p.selectOption('#orientation','port');
 assert(await p.isChecked('#correct'));
 await p.selectOption('#paper','A3');
 assert(!await p.isChecked('#correct'));
 await open(await fixture('Varied',2,{mixed:true}),'Varied');
 assert(!await p.isChecked('#correct'));
 await p.click('#test');assert.match(await p.innerText('#dialogTitle'),/先统一纸张/);
 await p.click('.close');
 await open([a,b],'2 份试卷');
 assert(await p.isChecked('#correct'));
 await p.click('#forget');
 assert(!await p.isChecked('#correct'));
 assert(!await p.isVisible('#calibration'));
 await p.click('#test');await p.click('#getTest');
 await p.check('#reuse');await p.click('#arrowDown');
 await p.click('#correct');
 assert(!await p.isVisible('#calibration'));
 assert(!await p.isChecked('#correct'));
 await open(await fixture('Manual',2),'Manual');
 assert(!await p.isChecked('#correct'));
 await open([a,b],'2 份试卷');
 console.log('PASS: session-only calibration, size and orientation mismatch, mixed paper and manual overrides');
 await p.click('#organize');
 await p.click('.entry [data-op=rotate]');await p.click('#undo');
 await p.click('#apply');
 await p.click('#correct');
 const batch=await save('batch');
 assert.deepEqual(batch.getPages().map((pg,i)=>pg.node.Contents()?0:i+1).filter(Boolean),[4,8]);
 assert(batch.getPages().every(pg=>Math.abs(pg.getWidth()-595.28)<.01));
 await p.click('[data-view=both]');
 await p.fill('#jump','2');await p.press('#jump','Enter');
 await p.waitForFunction(()=>document.querySelector('#stage').textContent.includes('分卷补白'));
 await p.check('#mark');
 await p.waitForFunction(()=>document.querySelector('#stage').textContent.includes('补白标记'));
 const marked=await save('marked');
 assert(marked.getPages().every(pg=>pg.node.Contents()));
 assert.equal(marked.getPageCount(),8);
 await shot('marked');
 await p.locator('#ink').evaluate(el=>{el.value='40';el.dispatchEvent(new Event('change'))});
 const grayMarks=await save('gray-marks');
 assert(grayMarks.getPages().every(pg=>pg.node.Contents()));
 await p.locator('#ink').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('change'))});
 await p.uncheck('#mark');
 await p.click('#pad');
 assert(!await p.isVisible('#markPanel'));
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('共用一张纸'));
 await p.click('#pad');
 await p.waitForFunction(()=>document.querySelector('#stage').textContent.includes('分卷补白'));
 await p.click('[data-mode=join]');
 assert.equal((await save('pair')).getPageCount(),4);
 await p.click('[data-mode=split]');
 await p.selectOption('#cols','3');
 await p.waitForFunction(()=>document.querySelectorAll('.fixed').length===2);
 assert.equal(await p.evaluate(()=>total()),20);
 console.log('PASS: cropped pages, batch padding, ordering, three columns');
 const blankDoc=await PDFDocument.create();
 blankDoc.addPage([595.28,841.89]);
 const blankFile={name:'Blank.pdf',mimeType:'application/pdf',buffer:Buffer.from(await blankDoc.save())};
 await open([blankFile,b],'2 份试卷');
 await p.check('#mark');
 const ownBlank=await save('own-blank');
 const empty=ownBlank.getPages().map((pg,i)=>pg.node.Contents()?0:i+1).filter(Boolean);
 assert.deepEqual(empty,[]); // Source blanks have a placement frame, with no image or form.
 assert(!ownBlank.getPage(0).node.Resources().lookup(require('pdf-lib').PDFName.of('XObject'))?.keys().length);
 console.log('PASS: labeled padding, grayscale padding, unmodified source blank');
 const mixed=await fixture('Mixed',3,{mixed:true});
 await open(mixed,'Mixed');
 await p.click('#print');
 await p.waitForSelector('#printReason');
 assert.match(await p.innerText('#printReason'),/第 2 页/);
 await p.click('#review');
 await p.selectOption('#paper','16 开');await p.selectOption('#orientation','port');
 await p.click('#print');await p.waitForFunction(()=>window.job&&!busy);
 const job=await p.evaluate(()=>window.job);
 assert.equal(job.length,3);assert(job.every(([w,h])=>w<h));
 // Hold the prepared print DOM for Chromium's real paged-media layout, without
 // opening an OS print dialog or sending data to a printer.
 async function capturePrint(filename){
  await p.evaluate(()=>{
    const sheets=document.getElementById('sheets');
    const print=window.print;
    window.print=()=>{
      const copy=sheets.cloneNode(false);
      for(const canvas of sheets.children){
        const duplicate=canvas.cloneNode(false);
        duplicate.getContext('2d').drawImage(canvas,0,0);
        copy.append(duplicate);
      }
      sheets.replaceWith(copy);
      window.print=print;
      window.printSnapshot=copy;
    };
  });
  await p.click('#print');
  await p.waitForFunction(()=>window.printSnapshot&&!busy);
  const printBytes=await p.pdf({preferCSSPageSize:true,printBackground:true});
  if(dest)fs.writeFileSync(path.join(dest,filename+'.pdf'),printBytes);
  await p.evaluate(()=>{window.printSnapshot.replaceChildren();delete window.printSnapshot});
  return PDFDocument.load(printBytes);
 }
 const printed=await capturePrint('printed');
 assert.equal(printed.getPageCount(),3);
 for(const pg of printed.getPages()){
   assert(Math.abs(pg.getWidth()*25.4/72-185)<.6);
   assert(Math.abs(pg.getHeight()*25.4/72-260)<.6);
 }
 console.log('PASS: Chromium paginated print output, three 185 x 260 mm pages');
 await p.click('#fine summary');
 await p.locator('#ink').evaluate(el=>{el.value='50';el.dispatchEvent(new Event('change'))});
 const gray=await save('gray');
 assert.equal(gray.getPageCount(),3);
 console.log('PASS: mixed orientation preflight, 16K print preparation, grayscale');
 await open(await annotated(),'Notes');
 assert(await p.isVisible('#compat'));
 const colorAt=async(x,y)=>p.evaluate(([x,y])=>{
   const c=document.createElement('canvas');
   return output.getPage(1).then(async pg=>{
    await paint(pg,1,c);
    return Array.from(c.getContext('2d').getImageData(x,y,1,1).data).slice(0,3);
   });
 },[x,y]);
 await save('body');
 assert.deepEqual(await colorAt(80,170),[255,255,255]);
 await p.click('#compat');
 const notes=await save('compat');
 assert.equal(notes.getPageCount(),1);
 assert.equal(notes.getPage(0).node.Annots()?.size()||0,0);
 const [r,g,b2]=await colorAt(80,170);
 assert(r>240&&g<15&&b2<15,'printable mark missing');
 assert.deepEqual(await colorAt(230,170),[255,255,255]);
 assert(await p.evaluate(async()=>{
  const c=document.createElement('canvas');
  await paint(await output.getPage(1),1,c);
  const pixels=c.getContext('2d').getImageData(44,314,170,32).data;
  return pixels.filter((v,i)=>i%4===0&&v<100).length>50;
 }),'saved field text missing');
 await p.click('[data-view=both]');
 await p.waitForSelector('.side .missing');
 assert(await p.isDisabled('#next')&&await p.isDisabled('#prev'));
 await shot('notes');
 await p.setViewportSize({width:360,height:780});await p.waitForTimeout(400);
 assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth&&$('workspace').scrollWidth<=$('workspace').clientWidth));
 await shot('both-mobile');
 await p.setViewportSize({width:1320,height:860});
 await p.click('#theme');assert(await p.evaluate(()=>document.documentElement.classList.contains('dark')===!matchMedia('(prefers-color-scheme: dark)').matches));await shot('dark');await p.click('#theme');
 await p.click('[data-mode=split]');
 await p.click('#correct');
 await p.locator('#ink').evaluate(el=>{el.value='30';el.dispatchEvent(new Event('change'))});
 assert.equal((await save('combined')).getPageCount(),2);
 const [u,v,w]=await colorAt(280,286);
 assert(u<150&&Math.max(u,v,w)-Math.min(u,v,w)<5,'grayscale mark missing after splitting');
 console.log('PASS: duplex calibration, compatibility with grayscale and splitting');
 console.log('PASS: paper pairs, missing back, printable marks, saved forms and non-printing annotation exclusion');
 if(dest){
  // Reproducible, fictional pages for a manual printer trial. No teacher files.
  const trial=[];
  for(const label of ['A','B']){
    const bytes=await p.evaluate(async label=>{
      const doc=await newOutput();
      for(let n=1;n<=3;n++){
        const {el,text,line}=sheetCanvas(840,1188);
        text('试卷打印助手    /    分卷试印',68,93,22,600);
        text('上边   ↑',772,93,22,500,'right');
        line(68,121,772,121);
        text(label+' 卷',420,365,96,600,'center');
        text('第 '+n+' 页    /    共 3 页',420,455,36,500,'center');
        text(n===1?'这一页应当印在新纸的正面。':n===2?'这一页应当印在第 1 页的背面。':'这一页的背面应当留白。',420,649,28,400,'center');
        line(68,1058,772,1058);
        text('双面打印    /    每面 1 页    /    关闭跳过空白页',420,1111,21,400,'center');
        await addCanvas(doc,el,A4);
      }
      return Array.from(await doc.save());
    },label);
    const buffer=Buffer.from(bytes);
    fs.writeFileSync(path.join(dest,label+'.pdf'),buffer);
    trial.push({name:label+'.pdf',mimeType:'application/pdf',buffer});
  }
  await open(trial,'2 份试卷');
  const result=await save('trial');
  assert.deepEqual(result.getPages().map((pg,i)=>pg.node.Contents()?0:i+1).filter(Boolean),[4,8]);
  assert.equal((await capturePrint('trial-print')).getPageCount(),8);
  await p.click('#correct');
  await p.check('#mark');
  await p.waitForFunction(()=>document.querySelector('.side .turned')?.textContent.includes('补白标记'));
  await save('trial-corrected');
  const job=await capturePrint('trial-corrected-print');
  assert.equal(job.getPageCount(),8);
  for(const pg of job.getPages()){
    assert(Math.abs(pg.getWidth()*25.4/72-210)<.6);
    assert(Math.abs(pg.getHeight()*25.4/72-297)<.6);
  }
  console.log('PASS: eight-page duplex trial print with and without marked backs');
 }
 // Crossing the history limit must not discard the first edit still visible in the draft.
 await open(await fixture('History',6),'History');
 await p.click('[data-mode=split]');
 await p.click('[data-view=output]');
 await p.fill('#jump','5');await p.press('#jump','Enter');
 await p.waitForFunction(()=>index===4&&readyKey===key());
 await p.selectOption('#cols','3');
 assert(await p.evaluate(()=>view==='input'&&index===2));
 await p.click('[data-view=both]');
 await p.fill('#jump','5');await p.press('#jump','Enter');
 await p.waitForFunction(()=>index===8&&readyKey===key());
 await p.selectOption('#cols','2');
 assert(await p.evaluate(()=>view==='input'&&index===2));
 await p.click('#organize');
 await p.evaluate(()=>{
   for(let i=0;i<21;i++)document.querySelector('.entry [data-op=rotate]').click();
   for(let i=0;i<20;i++)$('undo').click();
 });
 assert.match(await p.innerText('.entry span >> nth=0'),/90°/);
 await p.click('#apply');await p.waitForFunction(()=>!busy);
 assert.equal(await p.evaluate(()=>sourceShapes[0].r),90);
 await p.click('[data-mode=keep]');
 const history=await save('history');
 assert.deepEqual(history.getPages().map(pg=>pg.getWidth()>pg.getHeight()),[true,false,false,false,false,false]);
 console.log('PASS: column changes preserve source position, undo limit preserves remaining edits');

 // Pause the first conversion at the encoding boundary, independent of hardware speed.
 const retryFile=dest?{name:'Retry.pdf',mimeType:'application/pdf',buffer:fs.readFileSync(path.join(dest,'A.pdf'))}:await fixture('Retry',3);
 await open(retryFile,'Retry');
 await p.evaluate(()=>{
   delete window.job;
   const encode=HTMLCanvasElement.prototype.toBlob;
   HTMLCanvasElement.prototype.toBlob=function(...args){
     HTMLCanvasElement.prototype.toBlob=encode;
     window.finishEncode=()=>encode.apply(this,args);
   };
   $('compat').click();
   $('print').click();
 });
 await p.waitForFunction(()=>window.finishEncode&&busy);
 assert(await p.isVisible('#abort'));
 await p.click('#abort');
 await p.evaluate(()=>{window.finishEncode();delete window.finishEncode});
 await p.waitForFunction(()=>!busy);
 assert(await p.evaluate(()=>!window.job&&!pending&&view==='input'&&!$('sheets').childElementCount&&$('abort').hidden));
 assert.match(await p.innerText('#status'),/已取消/);
 // Toggle away and back while the same option is queued. The last render must win.
 await p.evaluate(()=>{
   document.querySelector('[data-view=output]').click();
   $('compat').click();$('compat').click();
   $('correct').click();
 });
 const retry=await save('retry');
 assert.equal(retry.getPageCount(),3);
 await p.waitForFunction(()=>!pending&&readyKey===key()&&index===1&&document.querySelector('#stage canvas'));
 await p.click('#print');await p.waitForFunction(()=>!busy&&window.job?.length===3);
 assert.equal(await p.locator('#sheets canvas').count(),0);
 console.log('PASS: mid-conversion cancellation, rapid settings changes, export and print retry');
 await open(await fixture('Long',36),'Long');
 assert(!await p.isChecked('#compat'));
 // Exercise cancellation after there are already print canvases to release.
 await p.evaluate(()=>{
   delete window.job;
   const observer=new MutationObserver(()=>{
     if($('sheets').childElementCount>=2){observer.disconnect();$('abort').click()}
   });
   observer.observe($('sheets'),{childList:true});
 });
 await p.click('#print');
 await p.waitForFunction(()=>!busy);
 assert(await p.evaluate(()=>!window.job&&$('abort').hidden));
 assert.equal(await p.locator('#sheets canvas').count(),0);
 await p.click('#print');await p.waitForFunction(()=>window.job?.length===36&&!busy);
 const pixels=await p.evaluate(()=>window.job.reduce((s,[w,h])=>s+w*h,0));
 assert(pixels<=84000000);
 console.log('PASS: cancellation, 36-page A4 direct print, '+pixels+' pixels');
 await open(await fixture('Book',160),'Book');
 await p.fill('#jump','160');await p.press('#jump','Enter');
 await p.waitForFunction(()=>index===159&&document.querySelector('#thumbs .sel')?.dataset.pos==='159');
 await p.click('#print');await p.waitForSelector('#printExport');await p.click('#review');
 assert.equal((await save('book')).getPageCount(),160);
 await p.setInputFiles('#pick',{name:'broken.pdf',mimeType:'application/pdf',buffer:Buffer.from('broken')});
 await p.waitForSelector('#errorText');await p.click('.close');
 assert.equal(await p.evaluate(()=>input.numPages),160);
 await p.setViewportSize({width:360,height:780});
 await p.waitForTimeout(450);
 assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
 await shot('mobile');
 await checkLanguages(dest,issues);
 assert.deepEqual(issues,[]);
 console.log('PASS: 160-page export, failed import recovery, mobile width and offline checks');
}
main().catch(err=>{console.error(err);process.exitCode=1}).finally(async()=>{
 try{await browser?.close()}finally{edge?.kill()}
});
