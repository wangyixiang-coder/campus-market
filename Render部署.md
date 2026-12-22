# 校易集部署到 Render

适合个人项目短期试用。根目录的 `render.yaml` 会申请同在新加坡的一个免费 Web 服务和一个免费 PostgreSQL 数据库，Node 24.x。**部署成功后持有网址的人都可访问和注册。** 本机好友邀请码只控制原来的本机分享网关。如果仍需仅限受邀用户，请暂缓创建公网服务。

## 部署前先决定试用期限

- 免费 PostgreSQL 目前提供 1 GB，创建后 30 天到期，没有平台备份。账号、聊天、商品和照片都在这个库里。请在创建时记录到期日，长期使用请提前升级或迁出。若已有免费数据库或免费额度不足，请先检查资源预览，避免误开付费服务。
- 免费 Web 服务空闲约 15 分钟会休眠，首次唤醒可能需要约一分钟。休眠时不执行提醒、预约过期和清理任务，启动后会重新检查。需要及时通知或稳定响应时，应使用常驻服务。
- 免费服务限制常用 SMTP 端口 25、465、587。默认可注册、登录，未配置可用发信服务时无法通过邮件验证或找回密码。上线前请告知试用者。学校邮箱自动认证保持关闭，保留人工核验。
- 本机数据不会随部署迁移。请在云端重新注册。不要运行演示数据脚本，也不要把本机数据库连接串填到 Render。

## 首次部署

1. 将项目源码放入 GitHub 私有仓库。如果使用提供的源码包，先解压，再把包含 `render.yaml` 的目录作为仓库根目录。可以用 GitHub Desktop 创建并发布私有仓库。仓库首页应同时看到 `render.yaml`、`package.json`、`package-lock.json`、`backend`、`frontend`。检查新增源码和 `backend/prisma/migrations` 已包含，不要只提交已跟踪文件。不要上传压缩包本身、真实 .env、备份或上传目录。
2. 在 Render 控制台选择 **New → Blueprint**，连接该仓库和目标分支，使用根目录的 `render.yaml`。若名称冲突，改 Web 服务名即可。改数据库名时同步改 `fromDatabase.name`。
3. 核对两项资源的区域、额度和收费预览，再决定是否创建。数据库外部 IP 访问列表默认为空，Web 服务通过内部连接访问数据库。平台提供 PORT、RENDER、RENDER_EXTERNAL_URL，Blueprint 注入 DATABASE_URL 和 NODE_ENV。不要设置 CAMPUS_BIND、CAMPUS_MODE、CAMPUS_GATE 或本机路径。
4. 构建会安装开发及平台相关依赖，生成 Prisma 客户端，构建 Vue 和 Express。启动前执行 `prisma migrate deploy`，不重置库。前后端共用同一个 HTTPS 网址，支持 WSS。部署完成后从 Web 服务页复制实际网址。
5. 打开站点的 `/api/ready`，应看到 `status` 为 `ready`。用手机蜂窝网络和电脑分别打开首页，注册两个测试账号，发布带图商品、搜索、收藏、私聊和预约。手动重新部署一次，确认账户和图片还在。手机访问按钮生成当前域名的二维码。

## 管理员和备份

管理员不会自动授予首个注册用户。先在云端注册并确认自己能重新登录。若服务支持 Shell，在项目根运行 `node backend/dist/grant-admin.js`，输入自己的注册邮箱，核对昵称后输入 YES，重新登录。

免费服务也可使用 pgAdmin。仅在操作期间将自己的当前公网 IP 以单地址规则加入数据库访问列表，切勿向全部 IP 开放。使用数据库面板提供的外部主机、端口、库名、用户名和密码，启用 SSL，连接后先核对库名为 `xiaoyiji`。在 Query Tool 先查自己的账号。

```sql
SELECT current_database(), id, email, display_name, created_at, role
FROM users WHERE email = '替换为自己注册的小写邮箱';
```

确认是自己刚注册并且可登录的账号，再将下面两处占位符替换为查到的唯一 ID 和邮箱。只在首次授权时执行。返回一行代表授权成功，原会话同时注销。

```sql
WITH granted AS (
  UPDATE users SET role = 'ADMIN', publishing_paused = false, updated_at = now()
  WHERE id = '替换为自己的账号ID' AND email = '替换为自己注册的小写邮箱'
    AND role = 'STUDENT' AND NOT banned AND "closedAt" IS NULL
  RETURNING id, email
), revoked AS (
  DELETE FROM sessions WHERE user_id IN (SELECT id FROM granted)
)
SELECT id, email FROM granted;
```

- 在管理后台的「运行与备份」查看数据库总占用，包含索引和图片。云端不运行原来的本机备份任务。Web 服务本地文件系统会重置，不能存放持久备份。
- 需要备份时，用 pgAdmin 对整个云数据库执行 Backup，选择 Custom 格式，包含结构和数据，保存到受保护的本机目录。将副本恢复到独立空库验证账号、商品和图片后再做升级或迁移。切勿在运行中的数据库直接覆盖恢复。操作结束后关闭连接并移除临时 IP 规则。
- 云端照片保存在 `MediaAsset`，仅在原业务权限检查通过后读取。清理任务每小时检查，超过 24 小时且所有引用都已移除的照片会被删除。原本机版继续用文件目录。若日后迁移历史库，必须同步转换本机上传文件，单独导入数据库不会带上旧图片。

## 更新与排错

- 默认关闭代码推送自动部署。更新时在 Web 服务选择手动部署目标提交，留意 Blueprint 配置同步是单独的操作。数据库变更前导出备份，使用兼容上一版服务的迁移。回滚服务版本不会自动撤销数据库迁移。
- 构建找不到文件时，核对 Git 中未跟踪的新文件、导入路径大小写、锁文件和项目根目录。迁移失败时先检查内部数据库连接和日志，不要使用 `migrate reset`。
- 需要自定义域名时，先在平台完成域名绑定和 HTTPS 验证，再按需设置 CAMPUS_PUBLIC_URL 为完整 HTTPS 站点地址。用同一域名打开网页和 API，切换域名后需要重新登录。
- 本机仍可用原启动方式。部署模拟需先配置本机 .env 和具有建库权限的 PostgreSQL，再依次执行 `npm.cmd ci`、`npm.cmd run build`、`npm.cmd run test:render`。模拟仅监听回环地址，临时数据库在结束时清理。模拟不能替代真实域名、平台网络和在线备份验收。

### 平台说明

[Blueprint 配置](https://render.com/docs/blueprint-spec) · [免费套餐与限制](https://render.com/docs/free) · [Web 服务](https://render.com/docs/web-services) · [PostgreSQL 连接](https://render.com/docs/postgresql-creating-connecting) · [数据库备份](https://render.com/docs/postgresql-backups)
