import {resolve} from 'node:path'
import {announce,marker,name,fixed} from './phone.js'
import { BlockList } from 'node:net'
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import express from 'express'
import QR from 'qrcode-generator'
import sharp from 'sharp'
import { app } from './app.js'
import { attach } from './live.js'

const phone = process.argv[2] === '--phone'
const specified = process.argv[phone ? 3 : 2]
const candidates = Object.entries(networkInterfaces()).flatMap(([name, ips]) =>
  (ips ?? []).filter(ip => ip.family === 'IPv4' && !ip.internal && ip.cidr &&
    /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip.address) &&
    (specified ? ip.address === specified : phone && !/vmware|virtual|vethernet|wsl|docker|vpn|loopback/i.test(name))
  ).map(ip => ({ ...ip, name }))
)
const [lan] = candidates
if (candidates.length !== 1 || !lan?.cidr) {
  throw new Error(phone
    ? '请连接可信的 Wi-Fi。如有多张网卡，请指定本机地址，例如 启动手机访问.cmd 192.168.1.20'
    : '请指定本机的局域网 IPv4 地址，例如 npm run share -- 192.168.1.20')
}

const host = lan.address
const address = host + ':5173'
const url = 'http://' + address + '/'
const subnet = new BlockList()
subnet.addSubnet(host, Number(lan.cidr.split('/')[1]))

const preview = express()
preview.disable('x-powered-by')
preview.use((req, res, next) => {
  if (req.headers.host === address || (phone && req.headers.host === name+":5173")) return next()
  res.sendStatus(403)
})
if (phone) {
  if (process.env.NODE_ENV === 'production') throw new Error('正式环境请使用 HTTPS 服务。')
  preview.use(app)
} else {
  preview.get('/api/health', app)
  preview.get('/api/ready', (_req, res) => res.json({ status: 'preview' }))
}
preview.use(express.static(fileURLToPath(new URL('../../frontend/dist/', import.meta.url))))
const server = createServer(preview)
// Reject off-subnet sockets before HTTP routing or a WebSocket upgrade.
server.prependListener('connection', socket => {
  if (!socket.remoteAddress || !subnet.check(socket.remoteAddress)) socket.destroy()
})
server.once('error', error => {
  console.error('无法启动 ' + url + '，请检查是否已开启手机访问或局域网预览。', error.message)
  process.exit(1)
})
server.listen(5173, host, async () => {
  if (!phone) {
    console.log('局域网预览 ' + url + '  按 Ctrl+C 停止分享')
    return
  }
  attach(server)
  const qr = QR(0, 'M')
  qr.addData(url)
  qr.make()
  const image = resolve(process.env.CAMPUS_ROOT||resolve(import.meta.dirname,'../..'),'校易集手机扫码.png')
  await sharp(Buffer.from(qr.createSvgTag(9, 36))).png().toFile(image)

  // A local stop file keeps shutdown independent of the browser and other Node processes.
  announce(host,subnet)
  console.log('同网固定入口 '+fixed)
  const owner = JSON.stringify({pid:process.pid,host})
  writeFileSync(marker, owner)
  const current = () => existsSync(marker) && readFileSync(marker, 'utf8') === owner
  process.on('exit', () => { if (current()) unlinkSync(marker) })
  process.on('SIGINT', () => process.exit(0))
  setInterval(() => {
    if (!current() || !networkInterfaces()[lan.name]?.some(ip => ip.cidr === lan.cidr)) process.exit(0)
  }, 1000).unref()
  console.log('校易集手机访问 ' + url + '  仅在可信的同一 Wi-Fi 或个人热点下使用。')
  console.log('二维码已保存到 ' + image + '，按 Ctrl+C 或双击「停止手机访问」关闭。')
  if (process.platform === 'win32' && !process.env.CAMPUS_NO_OPEN) {
    spawn('explorer.exe', [image], { windowsHide: true, stdio: 'ignore' }).unref()
  }
})
