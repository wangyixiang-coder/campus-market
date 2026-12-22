import { PrismaPg } from '@prisma/adapter-pg'
import { config as loadEnv } from 'dotenv'
import { resolve } from 'node:path'
import { PrismaClient } from '../src/generated/prisma/client.js'

loadEnv({ path: resolve(import.meta.dirname, '../../.env'), quiet: true })

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('缺少 DATABASE_URL，请在项目根目录创建 .env 并填写 PostgreSQL 连接串。')
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })

const demoUsers = [
  { id: 'demo-user-lin', displayName: '小林', campus: '东区' },
  { id: 'demo-user-zhe', displayName: '阿哲', campus: '南区' },
  { id: 'demo-user-mia', displayName: 'Mia', campus: '西区' },
]

const demoListings = [
  { id: 'demo-listing-math', sellerId: 'demo-user-lin', title: '高等数学同济第七版', description: '上下册齐全，重点章节有少量笔记。', price: '18.00', category: 'TEXTBOOK', condition: 'GOOD', location: '东区宿舍' },
  { id: 'demo-listing-lamp', sellerId: 'demo-user-zhe', title: '宿舍台灯，可调亮度', description: '三档亮度，USB 充电，附充电线。', price: '25.00', category: 'ELECTRONICS', condition: 'LIKE_NEW', location: '图书馆门口' },
  { id: 'demo-listing-chair', sellerId: 'demo-user-mia', title: '折叠收纳椅', description: '搬宿舍清理，折叠方便，承重正常。', price: '32.00', category: 'LIVING', condition: 'GOOD', location: '南门驿站' },
  { id: 'demo-listing-racket', sellerId: 'demo-user-lin', title: '羽毛球拍一对', description: '适合入门练习，送一筒剩余羽毛球。', price: '45.00', category: 'SPORTS', condition: 'GOOD', location: '体育馆' },
  { id: 'demo-listing-toy', sellerId: 'demo-user-zhe', title: '积木玩具', description: '未拆封，买重复了。', price: '20.00', category: 'CREATIVE', condition: 'NEW', location: '西区食堂' },
  { id: 'demo-listing-fan', sellerId: 'demo-user-mia', title: '宿舍小风扇', description: '夹式小风扇，三档风速，运行正常。', price: '15.00', category: 'LIVING', condition: 'GOOD', location: '东区宿舍' },
]

async function seed() {
  for (const user of demoUsers) {
    await prisma.user.upsert({ where: { id: user.id }, update: user, create: user })
  }

  for (const listing of demoListings) {
    const { sellerId, ...data } = listing
    await prisma.listing.upsert({
      where: { id: listing.id },
      update: { ...data, seller: { connect: { id: sellerId } } },
      create: { ...data, seller: { connect: { id: sellerId } } },
    })
  }

  console.log(`已写入 ${demoUsers.length} 个演示用户和 ${demoListings.length} 件演示商品。`)
}

seed()
  .catch((error: unknown) => {
    console.error('演示数据写入失败。', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
