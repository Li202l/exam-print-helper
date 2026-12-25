// Everything needed at runtime is embedded in one document.
const fs=require('node:fs'), path=require('node:path')
process.chdir(__dirname)
const read=p=>fs.readFileSync(p,'utf8')
const dir=p=>path.dirname(require.resolve(p+'/package.json'))
const pdf=dir('pdfjs-dist'), lib=dir('pdf-lib')
const normalized=p=>read(p).replace(/\r\n/g,'\n')
const licenses={'试卷打印助手 · MIT':normalized('LICENSE')}, resources={}
for (const mod of ['pdf-lib','@pdf-lib/standard-fonts','@pdf-lib/upng','pako','tslib','pdfjs-dist']){
  let folder=path.dirname(require.resolve(mod,{paths:[lib,__dirname]}))
  while(!fs.existsSync(path.join(folder,'package.json'))){
    if(path.dirname(folder)===folder)throw Error('Cannot locate '+mod)
    folder=path.dirname(folder)
  }
  const meta=JSON.parse(read(path.join(folder,'package.json')))
  const heading=mod+' '+meta.version+' · '+meta.license
  licenses[heading]=normalized(path.join(folder,fs.readdirSync(folder).find(x=>/^license/i.test(x))))
  if(mod==='pako'){
    // The package root contains MIT only. Deflate and inflate carry a separate Zlib notice.
    const notice=normalized(path.join(folder,'lib/zlib/deflate.js')).match(/\/\/ \(C\)[\s\S]*?source distribution\./)?.[0]
    if(!notice)throw Error('Review pako Zlib notice before bundling')
    licenses['pako · Zlib']=notice.replace(/^\/\/ ?/gm,'')
  }
}
for(const folder of ['cmaps','standard_fonts','wasm']){
  for (const file of fs.readdirSync(path.join(pdf,folder)).sort()){
    const f=path.join(pdf,folder,file)
    if(/^LICENSE/.test(file)) licenses[folder+'/'+file]=normalized(f)
    else if(!file.endsWith('.js')) resources[file]=fs.readFileSync(f).toString('base64')
  }
}
for(const name of ['pdf','pdf.worker'])resources[name]=fs.readFileSync(path.join(pdf,'build',name+'.min.mjs')).toString('base64')
const messages=Object.fromEntries(['zh-CN','zh-TW','en'].map(lang=>[lang,JSON.parse(read('locales/'+lang+'.json'))]))
const signature=table=>Object.keys(table).sort().map(key=>{
  if(typeof table[key]!=='string'||!table[key].trim())throw Error('Empty translation: '+key)
  return key+':'+(table[key].match(/\{\d+\}/g)||[]).sort().join(',')
}).join('\n')
for(const [lang,table] of Object.entries(messages)){
  if(signature(table)!==signature(messages['zh-CN']))throw Error('Check translation keys and placeholders for '+lang)
}
const safe=s=>JSON.stringify(s).replaceAll('<','\\u003c')
const vendor=normalized(path.join(lib,'dist/pdf-lib.min.js')).replace(/\/\/# sourceMappingURL=.*/g,'')
const script=`${vendor}
const assets=${safe(resources)}, licenses=${safe(licenses)}, messages=${safe(messages)};
${normalized('i18n.js')}
${normalized('paper.js')}
${normalized('batch.js')}
${normalized('app.js')}`
fs.writeFileSync('试卷打印助手.html',normalized('view.html').replace('/*style*/',()=>normalized('style.css')).replace('/*app*/',()=>script))
