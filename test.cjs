const assert = require('node:assert/strict');
const fs = require('node:fs');
const lib = require('pdf-lib');
const {arrange,rotations,sheetPlan,outputSize,paperSizes,printPlan,shape,browserLocale} = new Function('PDFLib','messages',
  fs.readFileSync(__dirname+'/i18n.js','utf8')+'\n'+fs.readFileSync(__dirname+'/paper.js','utf8')+
  '\nreturn {arrange,rotations,sheetPlan,outputSize,paperSizes,printPlan,shape,browserLocale};')(lib,{'zh-CN':require('./locales/zh-CN.json')});

const pixels=new Function(fs.readFileSync(__dirname+'/batch.js','utf8')+'\nreturn cleanPixels;')();
async function main(){
  for(const tag of ['zh-CN','zh','zh-Hans-HK','zh-SG'])assert.equal(browserLocale(tag),'zh-CN');
  for(const tag of ['zh-Hant','zh-TW','zh-HK','zh-MO','zh-Hant-CN'])assert.equal(browserLocale(tag),'zh-TW');
  for(const tag of ['en-GB','en','fr-FR','ja'])assert.equal(browserLocale(tag),'en');
  // No two independent exams should ever share a sheet when padding is on.
  for(const groups of [[1,1],[3,2,1],[5,4,3]]){
    for(const mode of ['join','keep','split']){
      for(const columns of [2,3]){
        const n=groups.reduce((a,b)=>a+b,0);
        const plan=sheetPlan(n,{groups,mode,columns,pad:true});
        assert.equal(plan.length%2,0);
        for(let j=0;j<plan.length;j+=2)assert.equal(plan[j].group,plan[j+1].group);
        groups.forEach((count,g)=>{
          const rows=plan.filter(r=>r.group===g&&!r.blank);
          assert.equal(rows.length,mode==='join'?Math.ceil(count/2):mode==='split'?count*columns:count);
          if(mode==='join')assert.equal(rows.at(-1).pair,count%2===0);
        });
      }
    }
  }
  const cfg={mode:'keep',groups:[1,2],pad:true,rule:'even',size:'B4 (ISO)',orientation:'port',margin:5};
  assert.throws(()=>sheetPlan(4,cfg));
  const sample=new Uint8ClampedArray([205,205,205,255,35,35,35,255]);
  pixels(sample,55);
  assert.equal(sample[0],255);
  assert(sample[4]<35);
  assert.equal(sample[3],255);
  for(const [size,expected] of Object.entries(paperSizes)){
    const dims=outputSize({W:2,H:1},{...cfg,size});
    assert.deepEqual(dims.map(x=>Math.round(x*25.4/72)),expected);
  }
  assert.deepEqual([...rotations(5,'even')],[2,4]);
  assert.deepEqual([...rotations(5,'odd')],[1,3,5]);
  assert.deepEqual([...rotations(5,'custom','1，3-4')],[1,3,4]);
  assert.throws(()=>rotations(2,'custom','3'));
  const a4=[595.28,841.89];
  for(const [count,maxDpi] of [[1,220],[30,200],[40,150]]){
    const job=printPlan(Array(count).fill(a4));
    assert(job.dpi>=144 && job.dpi<=maxDpi);
    assert(job.pixels<=84000000);
  }
  assert(printPlan(Array(100).fill(a4)).error);
  assert.match(printPlan([a4,[841.89,595.28]]).error,/第 2 页/);
  const odd=await lib.PDFDocument.create();
  for(const angle of [0,90,180,270]){
    const page=odd.addPage([405,588]);
    page.setCropBox(-12,-15,470,680);
    page.setRotation(lib.degrees(angle));
    page.drawText('Top left',{x:40,y:520});
    assert.deepEqual(shape(page).box,{left:0,bottom:0,right:405,top:588});
  }
  const edge=odd.addPage([405,588]);
  edge.setCropBox(9,-14,500,200);
  assert.deepEqual(shape(edge).box,{left:9,bottom:0,right:405,top:186});
  edge.setCropBox(-10,-10,2,3);
  assert.deepEqual(shape(edge).box,{left:0,bottom:0,right:405,top:588});
  const normal=await lib.PDFDocument.load(await arrange(await odd.save(),{mode:'keep'}));
  assert.deepEqual(normal.getPages().map(p=>p.getWidth()),[405,588,405,588,405]);
  const src=await lib.PDFDocument.create();
  src.addPage([800,600]).drawText('L');
  const rotated=src.addPage([800,600]);
  rotated.drawText('R');
  rotated.setCropBox(20,15,700,570);
  rotated.setRotation(lib.degrees(90));
  src.addPage([800,600]); // blank page
  const bytes=await src.save();
  const batch=await lib.PDFDocument.load(await arrange(bytes,cfg));
  assert.equal(batch.getPageCount(),4);
  assert(!batch.getPage(1).node.Contents());
  for(const page of batch.getPages()){
    assert.equal(Math.round(page.getWidth()*25.4/72),250);
    assert.equal(Math.round(page.getHeight()*25.4/72),353);
  }
  const widths={keep:[800,570,800],split:Array(6).fill(595),join:[1191,1191]};
  for(const mode of Object.keys(widths)){
    const pdf=await lib.PDFDocument.load(await arrange(bytes,{mode,cut:.48,rule:'even'}));
    assert.deepEqual(pdf.getPages().map(p=>Math.round(p.getWidth())),widths[mode]);
    for(const [i,p] of pdf.getPages().entries()){
      const stream=p.node.Contents().lookup(0);
      const content=Buffer.from(lib.decodePDFRawStream(stream).decode()).toString();
      assert.equal(content.includes('-1 0 0 -1'),i%2===1);
    }
  }
  console.log('试卷打印助手: all checks passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
