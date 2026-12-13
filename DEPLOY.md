# 观势·KURUMI（cf-site-gateway）部署文档

本文档说明如何将本项目部署到 **Cloudflare Workers**，并涵盖自定义域名绑定、线上验收、后续开启登录门禁及常见排障方法。

---

## 1. 当前版本配置说明

当前 [wrangler.toml](./wrangler.toml) 默认已配置好以下内容，**无需额外配置任何密钥即可直接部署预览**：

- **源站地址**：`ORIGIN_URL = "http://shujupanel.com"`
- **品牌标题与 Logo**：`SITE_TITLE = "观势·KURUMI"`，顶部栏与 Favicon 自动加载内嵌的 `/__gw/logo.svg`
- **KURUMI 主题重写**：自动注入深紫晶主题 CSS，并实时重映射上游样式表与 ECharts 图表配色
- **已隐藏元素（`HIDE_SELECTORS`）**：
  - 桌面端与移动端「登录 / 注册」入口及登录弹窗
  - 页脚版权与 ICP 备案号
  - 桌面端左侧栏与移动端「更多」抽屉中的「复盘与交流」
- **登录门禁**：当前 `LOGIN_ENABLED = "false"`（暂未开启，待你确认界面效果后再启用）

---

## 2. 方式一：Cloudflare 控制台关联 GitHub 自动部署（推荐）

推送到 GitHub 后，推荐直接在 Cloudflare 控制台关联仓库，以后每次推送到 `main` 分支都会自动重新部署。

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)。
2. 左侧菜单进入 **Compute (Workers) → Workers & Pages**，点击 **Create**（创建）。
3. 选择 **Continue with GitHub**（或 **Import a repository**），授权并选择仓库：
   - 仓库：`k4232233/cf-site-gateway`
   - 生产分支：`main`
4. 填写构建与部署参数：
   - **Project / Worker name**：`cf-site-gateway`（与 `wrangler.toml` 中的 `name` 一致）
   - **Build command（构建命令）**：留空（纯 ES Modules Worker，无需编译打包）
   - **Deploy command（部署命令）**：`npx wrangler deploy`
   - **Root directory（根目录）**：`/`
5. 点击 **Save and Deploy** 等待部署完成（约 10–30 秒）。
6. 部署成功后会生成一个默认地址：
   ```text
   https://cf-site-gateway.<你的-workers-subdomain>.workers.dev
   ```

---

## 3. 方式二：本地使用 Wrangler CLI 手动部署

如果你希望从本机直接部署，在项目根目录执行：

```powershell
# 1. 安装依赖（如已安装可跳过）
npm install

# 2. 登录 Cloudflare 账号（会打开浏览器完成 OAuth 授权）
npx wrangler login

# 3. 执行部署
npm run deploy
```

部署完成后终端会直接输出线上 `workers.dev` 访问地址。

---

## 4. 绑定自定义域名（强烈建议）

`*.workers.dev` 在国内部分网络环境可能访问不稳定，建议绑定已托管在 Cloudflare DNS 下的自有域名：

1. 进入 Cloudflare 控制台 → **Workers & Pages** → 点击 `cf-site-gateway`。
2. 切换到 **Settings（设置）→ Domains & Routes（域和路由）**。
3. 点击 **+ Add** → 选择 **Custom domain（自定义域）**。
4. 输入目标域名（例如 `panel.yourdomain.com`），点击 **Add domain**。
5. Cloudflare 会自动创建 DNS 记录并签发 HTTPS 证书，通常 1–2 分钟内即可通过 `https://panel.yourdomain.com` 访问。

---

## 5. 上线后验收清单

部署完成后打开线上地址（若之前访问过请 `Ctrl+Shift+R` 强制刷新），逐项确认：

- [ ] 浏览器标签页标题为 `观势·KURUMI`，Favicon 显示久留美图标。
- [ ] 页面左上角显示圆形 Logo + `观势·KURUMI`，移动端单行居中无换行溢出。
- [ ] 全站背景、侧边栏、指数卡片、按钮与 ECharts 图表均为 KURUMI 深紫晶色板。
- [ ] 桌面端左下角与移动端右上角均无「登录 / 注册」按钮。
- [ ] 页面底部无源站版权与 ICP 备案号，且无多余留白。
- [ ] 桌面端侧边栏与移动端底部「更多」抽屉均无「复盘与交流」。
- [ ] 切换「大盘 / 个股 / 板块 / 涨停梯队」等页面数据加载正常，无跨域或控制台报错。

---

## 6. 后续自定义样式与隐藏项调整

- **新增或取消隐藏元素**：编辑 [wrangler.toml](./wrangler.toml) 中的 `HIDE_SELECTORS`（逗号分隔 CSS 选择器）。
- **调整品牌名**：编辑 [wrangler.toml](./wrangler.toml) 中的 `SITE_TITLE`。
- **调整配色 / 圆角 / 排版细节**：编辑 [src/custom-style.js](./src/custom-style.js)。
- **本地实时预览**：
  ```powershell
  npm run dev
  # 打开 http://127.0.0.1:8787/
  ```
- 修改完成后推送到 `main` 分支（或执行 `npm run deploy`）即可生效。

---

## 7. 后续开启网关登录门禁（预留步骤）

待界面效果确认完毕、准备添加独立登录门禁时，按以下步骤开启：

1. 修改 [wrangler.toml](./wrangler.toml)：
   ```toml
   LOGIN_ENABLED = "true"
   # "account" 为账号+密码登录；"password" 为仅访问口令登录
   LOGIN_MODE = "account"
   ```
2. 配置敏感环境变量（**切勿写入 `wrangler.toml` 或提交到 Git**）：
   - **命令行方式**：
     ```powershell
     npx wrangler secret put AUTH_SECRET      # 建议至少 32 位随机字符串
     npx wrangler secret put LOGIN_USERNAME   # 登录账号（LOGIN_MODE="account" 时必填）
     npx wrangler secret put LOGIN_PASSWORD   # 登录密码或访问口令
     ```
   - **或控制台方式**：Worker → **Settings → Variables and Secrets → + Add**，类型选择 **Secret**，分别添加上述 3 个变量。
3. 重新部署生效；如使用 Routes 模式，请将 **Fail mode** 保持为 **Fail closed**，并建议在 Cloudflare **Security → WAF → Rate limiting rules** 中为 `POST /login` 添加限流规则。

---

## 8. 额度说明与常见排障

- **免费套餐额度**：Cloudflare Workers Free 每天提供 **100,000 次请求**（UTC 00:00 / 北京时间 08:00 重置），无流量带宽费，超额不会自动扣费。
- **查看线上实时日志**：
  ```powershell
  npm run tail
  ```
- **样式未更新**：如果浏览器缓存了旧静态资源，按 `Ctrl+Shift+R` 强制刷新（网关已为重写的 CSS/主题脚本下发 `Cache-Control: no-cache`）。
- **源站无法连通**：确认源站 `http://shujupanel.com` 可从公网正常访问，并通过 `npm run tail` 检查回源响应状态码。
