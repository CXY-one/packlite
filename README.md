# 轻装算重（PackLite）

面向徒步的装备库、套装与行程打包工具。数据保存在当前浏览器，联网登录后可在多台设备间同步。方案支持实时算重、装包查漏和复制文字清单。

## 本地运行

项目使用 Node.js 24。在项目根目录执行以下命令，启动含 Pages Functions 和本地 D1 的完整预览。

```sh
npm ci
npm run db:local
npm run build
npm run pages:dev -- --port 8788
```

打开 `http://127.0.0.1:8788`。首次体验可在「打包方案」选择「载入示例方案」。

如需在新的本地环境测试登录与同步，把 `.dev.vars.example` 复制为 `.dev.vars`，将下列命令生成的随机值填入 `JWT_SECRET` 后启动预览。`INVITE_CODE` 留空时可直接注册。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

`npm run dev` 提供 Vite 快速开发预览。验证登录、同步和离线时，请使用上面的 Pages 预览。待首次联网加载完成后，可开启浏览器离线模式并重新打开页面，继续查看和修改装备。

```text
PackLite/
├── src/
│   ├── components/       页面与打包交互
│   ├── db/               IndexedDB 存储
│   ├── sync/             在线同步与冲突处理
│   ├── types.ts          装备、套装、方案和快照类型
│   └── excel.ts          浏览器内解析 Excel
├── functions/api/        Pages 账号和同步接口
├── migrations/            D1 表结构
├── public/                PWA 图标与 Pages 路由配置
├── vite.config.ts         构建与离线缓存
└── wrangler.toml           Pages 和 D1 绑定
```

## 部署到 `pack.cxy-one.com`

### 1. 应用 D1 迁移

`wrangler.toml` 中的 `DB` 已绑定生产数据库 `packlite-db`。更新表结构时，先应用迁移，再部署代码。`migrations apply` 会跳过已执行的迁移。

```sh
npx wrangler login
npx wrangler d1 migrations apply packlite-db --remote
```

在另一个 Cloudflare 账号部署时，先执行 `npx wrangler d1 create packlite-db`，将返回的数据库 ID 填入 `wrangler.toml`。

### 2. 用 Wrangler 发布生产版本

源码保存在 GitHub 私有仓库 `CXY-one/packlite`，生产分支为 `main`。当前 Cloudflare Pages 项目是 `packlite-live`。在仓库根目录用 Node.js 24 构建并发布。

```sh
npm ci
npm run build
npx wrangler pages deploy dist --project-name packlite-live --branch main
```

重建同名 Direct Upload 项目时，可先运行 `npx wrangler pages project create packlite-live --production-branch main`。设置下一节的生产密钥后再发布首个版本。如需使用 Cloudflare 的 GitHub 自动构建，在 **Workers & Pages → Create → Pages** 新建 Git 集成项目，授权 `CXY-one/packlite`，再按下表配置。 [Cloudflare Pages Git 集成](https://developers.cloudflare.com/pages/configuration/git-integration/)

| 设置 | 值 |
| --- | --- |
| 生产分支 | `main` |
| 构建命令 | `npm run build` |
| 输出目录 | `dist` |
| 根目录 | 仓库根目录 |

### 3. 检查 D1 绑定并添加生产密钥

- 在 **Settings → Bindings** 检查 `DB` 指向 `packlite-db`。此绑定随 `wrangler.toml` 发布，修改时更新文件中的 `[[d1_databases]]` 并提交。 [Cloudflare Pages 配置](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)
- 在 **Settings → Variables and Secrets** 的 Production 环境添加加密变量 `JWT_SECRET` 和 `INVITE_CODE`。分别生成独立的随机值，将邀请码私下发给受邀者。
- 更换邀请码时，只更新 `INVITE_CODE`，然后重新发布并验证新码。已注册用户继续使用原账号登录。要停用旧码，切换后从部署列表移除仍使用旧码的历史部署。 [Cloudflare Pages 部署地址](https://developers.cloudflare.com/pages/configuration/preview-deployments/#preview-aliases)

### 4. 绑定子域名并验收

在 `packlite-live` 项目的 **Custom domains** 添加 `pack.cxy-one.com`。如果通过 API 关联后验证提示 `CNAME record not set`，在 `cxy-one.com` 的 DNS 记录中添加代理开启的 `CNAME`，名称填 `pack`，目标填 `packlite-live.pages.dev`。等待 HTTPS 激活。 [Cloudflare Pages 自定义域名](https://developers.cloudflare.com/pages/configuration/custom-domains/)

`cxy-one.com` 的配置规则 `PackLite RUM disabled` 匹配 `http.host eq "pack.cxy-one.com"`，关闭这个子域的 Web Analytics 脚本注入。迁移 DNS 区域时，在新区域的 **Rules → Configuration Rules** 恢复这条规则。 [Cloudflare 配置规则](https://developers.cloudflare.com/rules/configuration-rules/settings/#disable-real-user-monitoring-rum)

打开 `https://pack.cxy-one.com`，注册后新增一件装备，在另一浏览器登录同一账号确认云端数据已拉取。手机可从浏览器菜单添加到主屏幕。首次加载完成后，开启飞行模式并重新打开，验证装备仍可读写。

本地预览和线上站点分别保存浏览器数据。可在「同步与数据」导出本机 JSON，再到线上导入。Excel 导入支持「常用」「可选」「其他」工作表，列名使用「物品」「质量/g」「备注」，空白重量归为待称重。
