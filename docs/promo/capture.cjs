// Render the userscript locally. All requests are blocked and no browser profile is used.
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require(process.env.BP_PLAYWRIGHT||'playwright')
process.chdir(__dirname)
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BP_CHROMIUM||undefined})
 try {
 const p=await browser.newPage({viewport:{width:900,height:1400},deviceScaleFactor:2})
 await p.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:'<html><body style="margin:0;background:#191932;color:white;font:14px Microsoft YaHei"><video></video></body></html>'}):r.abort())
 await p.goto('https://test.invalid/video/BVdemo')
 await p.evaluate(()=>{
   const accounts=['山间摄影社','深夜放映室','海岸自习室'].map((uname,i)=>{
     const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" fill="'+['#ff92b4','#7998ff','#36cfce'][i]+'"/><circle cx="40" cy="19" r="12" fill="#fff4ce"/><path d="M0 40L20 18L60 58V60H0" fill="#494e98"/><path d="M0 56L44 32L60 43V60H0" fill="#232253"/></svg>'
     return {uname,uid:String(10001+i),level:6-i,status:'valid',face:'data:image/svg+xml,'+encodeURIComponent(svg)}
   })
   const data={bp_accounts_v1:accounts,bp_active_uid_v1:'10001',bp_settings_v1:{currentSpeed:1.5}}
   window.GM_getValue=(k,d)=>data[k]??d
   window.GM_setValue=(k,v)=>data[k]=v
   window.GM_cookie={list(){}}
 })
 const code=fs.readFileSync('../../bilipulse.user.js','utf8')
 await p.addScriptTag({content:code.replace('    bootstrap();','    window.demo={QRCodeEngine,UIManager,PlayerEngine,MediaDownloader,UrlCleaner,Discovery};')})
 await p.evaluate(()=>{
   const {UIManager:u,PlayerEngine:e,MediaDownloader:d,UrlCleaner,Discovery}=demo
   e.activeSpeed=1.5
   d.resolvedKey=UrlCleaner.getVideoKey()
   d.resolvedData={meta:{title:'山海之间 · 追逐星光的旅程',bvid:'BV1DEMO'},duration:752,videos:['1080P 高清 · AVC','720P 高清 · AVC'].map(label=>({label,estimatedBytes:184000000,urls:[]})),audios:[{label:'AAC · 192 kbps',urls:[],ext:'m4a',estimatedBytes:18000000}]}
   Discovery.batch=Discovery.groups.slice(0,4).map(([category,topic])=>({category,topic}))
   u.init();u.syncPanelTheme();u.host.style.color='#fff';u.moreSubTab='discover'
 })
 const qr=await p.evaluate(()=>{
  const canvas=document.createElement('canvas')
  demo.QRCodeEngine.renderToCanvas(canvas,'https://github.com/Daynight2U/bilipulse-userscript',800)
  return canvas.toDataURL().split(',')[1]
 })
 fs.writeFileSync('ui/repo.png',Buffer.from(qr,'base64'))
 for(const tab of ['accounts','speed','beauty','download','more']){
  await p.evaluate(t=>demo.UIManager.openDrawerTab(t),tab)
  const drawer=p.locator('#bp-drawer')
  await drawer.waitFor()
  await p.waitForTimeout(300)
  console.log(tab,await drawer.evaluate(e=>[e.offsetHeight,...Array.from(e.querySelectorAll('.bp-card'),n=>Math.round(n.getBoundingClientRect().bottom-e.getBoundingClientRect().top))]))
  await drawer.screenshot({path:'ui/'+tab+'.png',animations:'disabled'})
 }
 }finally{await browser.close()}
})()
