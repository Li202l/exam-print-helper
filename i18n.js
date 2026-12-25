// Locale files are bundled at build time. No network or translation service is used.
let locale='zh-CN';
function browserLocale(tag){
 const parts=String(tag).toLowerCase().split(/[-_]/);
 if(parts[0]!=='zh')return 'en';
 if(parts.includes('hans'))return 'zh-CN';
 return parts.some(p=>['hant','hk','mo','tw'].includes(p))?'zh-TW':'zh-CN';
}
function tr(key,...args){
 const template=messages[locale][key];
 if(template===undefined)throw Error('Missing translation: '+key);
 if(locale==='en'){
  if(args[0]===1){
   if(key==='pages')return '1 page';
   if(key==='sheetCount')return '1 sheet';
   if(key==='perSet')return '~1 sheet/set';
   if(key==='images')return 'Image group · 1 page';
  }
  if(key==='classLine'&&args[1]===1)return 'Class '+args[0]+' · 1 set';
  if(key==='estimateTotal'&&args[0]===1)return '1 set · ~'+tr('sheetCount',args[1])+' duplex';
 }
 return template.replace(/\{(\d+)\}/g,(_,i)=>String(args[i]));
}
const paperLabel=id=>({'16 开':tr('k16'),'8 开':tr('k8'),'大 16 开':tr('large16'),'大 8 开':tr('large8')})[id]||id;
const preferenceKey='exam-print-helper.language';
function initialLanguage(){
 try{
  const saved=localStorage.getItem(preferenceKey);
  if(Object.hasOwn(messages,saved))return saved;
 }catch{ /* Some browsers disable storage on local files. */ }
 return 'auto';
}
function resolveLanguage(choice){
 return choice==='auto'?browserLocale(navigator.language):choice;
}
// Bind only template text and attributes once. Never translate filenames or user content.
function bindLabels(){
 const bindings=[];
 const pattern=/\{\{(\w+)\}\}/;
 function bind(node){
  const original=node.nodeValue;
  if(!pattern.test(original))return;
  bindings.push(()=>{node.nodeValue=original.replace(/\{\{(\w+)\}\}/g,(_,key)=>tr(key))});
 }
 const walker=document.createTreeWalker(document,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  if(!['SCRIPT','STYLE'].includes(walker.currentNode.parentNode.tagName))bind(walker.currentNode);
 }
 for(const el of document.querySelectorAll('[aria-label],[title],[placeholder]')){
  for(const name of ['aria-label','title','placeholder']){
   const attr=el.getAttributeNode(name);
   if(attr)bind(attr);
  }
 }
 return ()=>{
  document.documentElement.lang=locale;
  bindings.forEach(render=>render());
 };
}
