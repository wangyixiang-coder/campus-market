import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:process.env.CAMPUS_BROWSER||'chrome'})
const base='http://127.0.0.1:'+process.env.CAMPUS_WEB_PORT
try{
 for(const width of [1280,390]){
  const mobile=width<660
  const page=await browser.newPage({viewport:{width,height:844},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(6500)
  await page.goto(base)
  await page.locator('.product[data-listing]').first().waitFor()
  await page.waitForTimeout(1550)
  const shot=key=>process.env.XYJ_SHOTS?page.screenshot({path:'.campus-dev/'+key+width+'.png'}):Promise.resolve()
  await shot('home')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.equal(await page.locator('header .location-switch,.hot-hero .qdu-sky,.hot-hero .billboard>img').count(),0)
  assert.match(await page.locator('.hot-hero').evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/)
  const campus=page.locator('.explore-strip .location-switch')
  assert.equal(await campus.inputValue(),'')
  const pickerBox=await campus.boundingBox()
  const mapBox=await page.locator('.map-entry').boundingBox()
  assert(pickerBox&&mapBox&&pickerBox.x>=0&&pickerBox.x+pickerBox.width<=mapBox.x&&mapBox.x+mapBox.width<=width)
  const nav=page.getByRole('navigation',{name:'主导航'})
  const pos=async selector=>(await nav.locator(selector).boundingBox())
  async function aligned(selector){
    const [button,drop]=await Promise.all([pos(selector),pos('.liquid')])
    assert(drop&&button&&Math.abs(button.x+button.width/2-drop.x-drop.width/2)<3&&Math.abs(button.y-drop.y)<5,JSON.stringify({button,drop}))
  }
  await aligned('button.active')
  if(!mobile){
    await nav.locator('button').last().hover()
    await page.waitForTimeout(750)
    await aligned('button:last-child')
    await page.mouse.move(1,200)
  }
  await page.locator('.rank-title').click()
  await page.locator('.rank-row').first().waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.stroll-start').click()
  const viewer=page.locator('dialog.stroll')
  await viewer.locator('.scene').waitFor()
  const before=await viewer.locator('.scene strong').innerText()
  async function swipe(dx,dy){
    const cdp=await page.context().newCDPSession(page)
    try{
      for(const [type,amount] of [['touchStart',0],['touchMove',.5],['touchMove',1],['touchEnd',1]]){
        await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:135+dx*amount,y:440+dy*amount}]})
      }
    }finally{await cdp.detach()}
  }
  if(mobile)await swipe(0,-132)
  else await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(370)
  await shot('stroll')
  assert.notEqual(before,await viewer.locator('.scene strong').innerText())
  await viewer.locator('.visit').click()
  await page.locator('.detail .look-across').waitFor()
  await page.waitForTimeout(430)
  await shot('detail')
  await page.locator('.look-across').click()
  if(mobile)await swipe(112,0)
  else await page.keyboard.press('ArrowLeft')
  assert.equal(before,await viewer.locator('.scene strong').innerText())
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.locator('dialog.immersive').waitFor({state:'hidden'})
  await page.getByLabel('搜索商品',{exact:true}).focus()
  await page.locator('.quick-categories button').first().waitFor()
  await page.waitForTimeout(400)
  await shot('search')
  await page.getByLabel('搜索商品',{exact:true}).fill(before.slice(0,2))
  await page.locator('.suggestions button .art').first().waitFor()
  await page.keyboard.press('Escape')
  await campus.selectOption({label:'浮山校区'})
  assert.equal(await campus.inputValue(),'浮山校区')
  await page.waitForFunction(()=>document.querySelector('.hot-hero .showcase')&&
    !document.querySelector('.listing-grid[aria-busy=true],.listing-grid.skeleton')&&
    (document.querySelector('.showcase .tile')||document.querySelector('.showcase .deck-hint')?.textContent==='暂无匹配商品'))
  const ids=await page.locator('.listing-grid [data-listing]').evaluateAll(els=>els.map(el=>el.dataset.listing))
  const slides=await page.locator('.showcase .tile').evaluateAll(els=>els.map(el=>el.dataset.id))
  assert.deepEqual(slides,ids.slice(0,5))
  assert.equal(await page.locator('.billboard>img').count(),0)
  assert.deepEqual(errors,[])
  console.log(width+'px 液态导航、榜单、逛街、连续看、搜索预览、校区筛选通过')
  await page.close()
 }
}finally{await browser.close()}
