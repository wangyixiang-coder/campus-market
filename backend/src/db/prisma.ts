import { PrismaPg } from '@prisma/adapter-pg'
import { config as loadEnv } from 'dotenv'
import { resolve } from 'node:path'
import { PrismaClient } from '../generated/prisma/client.js'

loadEnv({ path: resolve(import.meta.dirname, '../../../.env'), quiet: true })

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('缺少 DATABASE_URL，请在项目根目录复制 .env.example 为 .env 并配置数据库密码。')
}

export const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 4000 }) })
