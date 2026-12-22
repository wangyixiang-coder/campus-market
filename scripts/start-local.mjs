import { spawn } from 'node:child_process'
import { existsSync, openSync, closeSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createConnection } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const dev=process.env.CAMPUS_MODE==='dev'&&!process.env.CAMPUS_REHEARSE
const apiPort = Number(process.env.PORT || 3000)
const webPort = Number(process.env.CAMPUS_WEB_PORT || 5173)
const host = '127.0.0.1'
const url = port => 'http://' + host + ':' + port
const checkPort = port => new Promise(resolve => {
  const socket = createConnection({ host, port })
  const done = ok => { socket.destroy(); resolve(ok) }
  socket.setTimeout(1500, () => done(false))
  socket.once('connect', () => done(true))
  socket.once('error', () => done(false))
})

async function ensure(port, args, directory) {
  const occupied = await checkPort(port)
  if (!occupied && args) {
    const log = openSync('campus-' + port + '.log', 'a')
    try {
      const child = spawn(process.execPath, args, {
        cwd: directory, env: { ...process.env, PORT: String(apiPort), NODE_ENV: 'development' },
        detached: true, windowsHide: true, stdio: ['ignore', log, log],
      })
      await new Promise((resolve, reject) => {
        child.once('spawn', resolve)
        child.once('error', reject)
      })
      child.unref()
    } finally { closeSync(log) }
  }
  for (let i = 0; i < 30; i++) {
    if (await checkPort(port)) {
      try {
        const res = await fetch(url(port) + '/api/ready', { signal: AbortSignal.timeout(6500), redirect: 'error' })
        const result = await res.json()
        if (res.ok && result.service === 'campus-market') return
        if (res.status === 503) throw new Error('数据库无法连接，请检查 PostgreSQL 服务及迁移。')
      } catch (error) {
        if (error.message.startsWith('数据库')) throw error
      }
      if (occupied) throw new Error('端口 ' + port + ' 正被占用或旧服务没有响应，请查看 README。')
    }
    await wait(350)
  }
  throw new Error('启动超时，请查看 campus-' + port + '.log')
}

try {
  for (const path of ['.env', 'node_modules/tsx', ...(dev?['node_modules/vite/bin/vite.js','backend/src/generated/prisma/client.ts']:[])]) {
    if (!existsSync(path)) throw new Error('缺少 ' + path + '，请按 README 完成首次安装。')
  }
  if ([apiPort,webPort].some(p => !Number.isInteger(p) || p < 1 || p > 65535) || apiPort === webPort)
    throw new Error('请设置两个不同的有效端口。')
  if(dev){
    await ensure(apiPort,['--import','tsx','backend/src/server.ts'],'.')
    await ensure(webPort,['../node_modules/vite/bin/vite.js','--port',String(webPort),'--bypass-lock'],'frontend')
  }else{
    const {ready,version}=await import('./runtime.mjs')
    if(!ready)throw Error('首次安装请先运行 npm run trial:publish')
    await ensure(webPort,['--import','tsx','scripts/local-version.mjs'],'.')
    await ensure(apiPort,null,'.')
    const active=await fetch(url(webPort)+'/__version').then(r=>r.json()).catch(()=>null)
    if(active?.version!==version)throw Error('检测到旧版本进程，请核对本机端口后重试')
  }
  const address = url(webPort) + '/'
  const html = await (await fetch(address, { signal: AbortSignal.timeout(5000) })).text()
  if (!html.includes('<title>校易集</title>')) throw new Error('页面校验失败，请核对端口。')
  console.log('校易集已就绪 ' + address)
  if (process.platform === 'win32' && !process.argv.includes('--no-open')) {
    spawn('explorer.exe', [address], { windowsHide: true, stdio: 'ignore' }).unref()
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
