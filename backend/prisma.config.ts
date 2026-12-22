import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { config as loadEnv } from 'dotenv'
import { defineConfig } from 'prisma/config'

const backendDirectory = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(backendDirectory, '../.env'), quiet: true })

export default defineConfig({
  schema: resolve(backendDirectory, 'prisma/schema.prisma'),
  migrations: {
    path: resolve(backendDirectory, 'prisma/migrations'),
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/campus_market?schema=public',
  },
})
