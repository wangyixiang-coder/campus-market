import {chromium,webkit,devices} from 'playwright-core'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:'+process.env.CAMPUS_WEB_PORT
for(const [engine,model] of [[webkit,'iPhone 13'],[chromium,'Pixel 5']]){
 const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{})
 try{
   const page=await browser.newPage({...devices[model],serviceWorkers:'block'})
   page.setDefaultTimeout(9000)
   await page.addInitScript(()=>localStorage.setItem('xyj:guide:v1','done'))
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   let failed='',recovered=false
   await page.route(/\/api\/listings\?/,async route=>{
     const response=await route.fetch()
     const json=await response.json()
     json.items[0].image='/api/media/mobile-cover'
     await route.fulfill({response,json})
   })
   await page.route('**/api/media/mobile-cover*',async route=>{
     const u=new URL(route.request().url())
     if(!u.searchParams.has('retry')&&u.searchParams.get('size')!=='blur'){
       failed=u.pathname
       return route.fulfill({status:503})
     }
     if(u.pathname===failed&&u.searchParams.has('retry'))recovered=true
     await route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="210"><rect width="320" height="210" fill="#ffc928"/></svg>'})
   })
   await page.route('**/api/community/visits/**',r=>r.fulfill({status:204}))
   const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   await page.goto(base)
   const card=page.locator('.product[data-listing]').first()
   await card.waitFor()
   await page.locator('.welcome').waitFor({state:'detached'})
   await fit()
   await page.locator('.explore-bar .sections').evaluate(el=>{
     const gap=el.getBoundingClientRect().right-el.lastElementChild.getBoundingClientRect().right
     if(Math.abs(gap)>2)throw Error('专区未均分可用宽度')
   })
   await page.locator('.more-tools').tap()
   await fit()
   await page.locator('.more-tools').tap()
   await page.waitForFunction(()=>document.querySelector('.product[data-listing] img.real[src*="mobile-cover"][src*="retry"]')?.naturalWidth>0)
   assert(recovered,model+' cover retry')
   await card.tap()
   await page.locator('.detail h2').waitFor()
   await fit()
   await page.getByRole('button',{name:'关闭',exact:true}).tap()
   const search=page.locator('.billboard input[type=search]')
   await search.tap()
   await page.locator('.billboard.searching').waitFor()
   await fit()
   await page.setViewportSize({width:812,height:375})
   await page.waitForTimeout(350)
   await fit()
   assert.deepEqual(errors,[])
   console.log(model,engine.name(),'首页、详情、搜索及横屏通过，图片重试',recovered)
 }finally{await browser.close()}
}
