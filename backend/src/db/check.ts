import { prisma } from './prisma.js'

try {
  const result = await prisma.$queryRaw<Array<{ connected: number }>>`SELECT 1 AS connected`
  if (result[0]?.connected !== 1) {
    throw new Error('数据库查询返回了意外结果。')
  }
  console.log('PostgreSQL 连接成功。')
} catch (error) {
  console.error('PostgreSQL 连接失败。请检查服务状态、数据库名称、用户名和 DATABASE_URL。', error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
