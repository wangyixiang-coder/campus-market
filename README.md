# 校易集 · Render 部署版

本分支仅用于部署。完整开发代码、测试和本机工具保留在 main。

- 在 Render 的 Blueprint 中选择 render 分支，配置文件位于根目录 render.yaml。
- 使用 Node 24，构建时执行 npm ci --include=dev --include=optional 和 npm run build。
- 配置 DATABASE_URL、RENDER=true 和 NODE_ENV=production。平台提供端口与站点地址。
- 启动前执行 npm run db:deploy，再执行 npm start。就绪检查路径为 /api/ready。
- 上传图片保存在 PostgreSQL。网站开放注册，请在数据库服务中确认到期时间和备份安排。
- 本分支关闭自动部署，更新后手动部署最新提交。
