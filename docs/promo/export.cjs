const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url')
const {chromium}=require(process.env.BP_PLAYWRIGHT||'playwright')
process.chdir(__dirname)
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BP_CHROMIUM||undefined})
 try {
 const p=await browser.newPage()
 p.setDefaultTimeout(5000)
 p.on('pageerror',console.error)
 const url=pathToFileURL(path.resolve('index.html')).href
 for(const [mode,width,height] of [['wide',1920,1080],['vertical',1242,1660],['banner',1920,800],['social',1280,640]]){
   if(process.argv[2] && process.argv[2]!==mode)continue
   await p.setViewportSize({width,height})
   await p.goto(url+'?export&mode='+mode)
   if(fs.existsSync('copy.json')) await p.evaluate(data=>rows.splice(0,rows.length,...data),JSON.parse(fs.readFileSync('copy.json','utf8')))
   for(let i=0;i<(mode==='wide'||mode==='vertical'?8:1);i++){
    const key=await p.evaluate(async i=>{
      show(i)
      await document.fonts.ready
      await Promise.all([...document.images].map(img=>img.decode()))
      return rows[i][0]
    },i)
    const name=['wide','vertical'].includes(mode)?mode+'/0'+(i+1)+'-'+key:mode
    await p.screenshot({path:name+'.png'})
    console.log(name)
   }
 }
 if(!process.argv[2]||process.argv[2]==='wide'){
  await p.setViewportSize({width:1480,height:1668})
  await p.goto(url)
  const pictures=fs.readdirSync('wide').filter(x=>x.endsWith('.png')).sort()
  await p.setContent('<body style="margin:0;padding:14px;background:#22233b;display:grid;grid-template-columns:repeat(2,720px);gap:12px">'+pictures.map(x=>'<img width="720" height="405" src="wide/'+x+'">').join(''))
  await p.screenshot({path:'overview.jpg',quality:93,fullPage:true})
 }
 if(!process.argv[2]){
  await p.setViewportSize({width:1024,height:1024})
  await p.goto(pathToFileURL(path.resolve('logo.svg')).href)
  await p.evaluate(()=>document.documentElement.setAttribute('width','1024'))
  await p.evaluate(()=>document.documentElement.setAttribute('height','1024'))
  await p.screenshot({path:'logo.png',omitBackground:true})
 }
 }finally{await browser.close()}
})()
