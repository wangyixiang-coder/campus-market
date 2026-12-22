import { createInterface } from 'node:readline/promises'
import { prisma } from './db/prisma.js'

const terminal = createInterface({ input: process.stdin, output: process.stdout })
try {
  const email = (process.argv[2] || await terminal.question('请输入要授权的已注册邮箱：')).trim().toLowerCase()
  const user = await prisma.user.findUnique({
    where: { email }, select: { id: true, displayName: true, role: true },
  })
  if (!user) {
    console.error('该邮箱尚未注册。')
    process.exitCode = 1
  } else if (user.role === 'ADMIN') {
    console.log('该账号已有管理员权限。')
  } else {
    const answer = await terminal.question('将「' + user.displayName + '」(' + email + ') 设为管理员？输入 YES 确认：')
    if (answer.trim() === 'YES') {
      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN', publishingPaused: false } }),
        prisma.session.deleteMany({ where: { userId: user.id } }),
      ])
      console.log('已授权，请重新登录并点击右上角昵称进入管理后台。')
    } else console.log('已取消。')
  }
} finally {
  terminal.close()
  await prisma.$disconnect()
}
