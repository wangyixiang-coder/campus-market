import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const base = 'http://127.0.0.1:' + (process.env.CAMPUS_WEB_PORT || '5173')
const browser = await chromium.launch({ channel: process.env.CAMPUS_BROWSER || 'chrome', headless: true })
const page = await browser.newPage()
const exceptions = []
page.on('pageerror', error => exceptions.push(error.message))
page.setDefaultTimeout(6000)
const byButton = name => page.getByRole('button', { name, exact: true })
const fit = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth
  && [...document.querySelectorAll('dialog[open], .chips')].every(el => el.scrollWidth <= el.clientWidth + 1)),
  '页面横向溢出 ' + page.viewportSize().width)
try {
  // Layout checks repeatedly open the same live product. Leave its ranking untouched.
  await page.route('**/api/community/visits/*',route=>route.fulfill({status:204}))
  await page.route('**/api/ready', route => route.fulfill({ status: 503, json: { message: '暂时无法读取数据' } }), { times: 1 })
  await page.goto(base)
  await byButton('重新连接').click()
  await page.locator('.product, .empty:not([role=status])').first().waitFor()
  const sample = await page.locator('.product').count()
  assert(sample > 0, '本地验收需要至少一件在售商品，可在测试库执行 db:seed')
  for (const width of [320,375,390,660,768,960,1024,1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fit()
    await page.locator('.product').first().click()
    await page.locator('.detail h2').waitFor()
    await fit()
    await byButton('关闭').click()
    await byButton('登录 / 注册').click()
    await byButton('立即注册').click()
    await fit()
    await byButton('返回集市').click()
    await page.locator('.product').first().waitFor()
    console.log('布局通过',width)
  }
  await page.route(/\/api\/listings\?/, route => route.fulfill({ status: 502, body: 'Bad gateway' }), { times: 2 })
  await byButton('逛集市').click()
  await byButton('重试').click()
  await page.locator('.product').first().waitFor()
  await page.route('**/api/community/unread',route=>route.fulfill({json:{messages:0,notices:0}}))
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: { id:'local-check', displayName:'临时同学', role:'STUDENT' } } }), { times:1 })
  await page.route(/\/api\/listings\/mine\?/, route => route.fulfill({ status:401, json:{message:'请先登录'} }), { times:1 })
  await page.reload()
  await byButton('我的发布').click()
  await page.getByText('登录已过期，请重新登录。').waitFor()
  assert.deepEqual(exceptions, [])
  console.log('连接重试、列表重试、登录过期和浏览器异常检查通过')
} finally { await browser.close() }
