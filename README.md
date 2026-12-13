# 观势·KURUMI（cf-site-gateway）

基于 Cloudflare Workers 的轻量反向代理与主题定制网关，面向 `http://shujupanel.com` 实现：

- **KURUMI 深紫晶主题重塑**：流式注入自定义 CSS，并实时重映射上游样式表与 ECharts 图表色板。
- **品牌定制**：内嵌 `/__gw/logo.svg` 品牌图标与 Favicon，重写 `<title>` 及顶部栏为 **Logo + 观势·KURUMI**。
- **页面精简**：通过 `HIDE_SELECTORS` 统一隐藏源站登录入口、页脚备案号及「复盘与交流」菜单（兼容桌面端与移动端）。
- **预留独立登录门禁**：内置 HMAC-SHA256 签名 Cookie 鉴权模块（当前默认 `LOGIN_ENABLED = "false"`，随时可一键开启）。

## 相关文档

- 部署指南：[DEPLOY.md](./DEPLOY.md)
- 架构设计：[DESIGN.md](./DESIGN.md)

## 本地开发

```powershell
# 1. 安装依赖
npm install

# 2. 启动本地开发网关（访问 http://127.0.0.1:8787/）
npm run dev
```

## 快速部署

```powershell
# 登录 Cloudflare 并部署（或直接在 Cloudflare 控制台关联 GitHub 仓库自动部署）
npx wrangler login
npm run deploy
```

详细步骤（含 GitHub 自动部署、自定义域名绑定及后续开启登录门禁）请查阅 [DEPLOY.md](./DEPLOY.md)。
