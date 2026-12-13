# Cloudflare Workers 多域名网关与登录门禁设计书

> 项目目录：`cf-site-gateway`  
> 技术栈：Cloudflare Workers（ES Modules + Web Crypto API + HTMLRewriter）  
> 目标套餐：Cloudflare Workers Free（100,000 请求/天，超额不自动扣费）

---

## 1. 背景与建设目标

本项目基于 Cloudflare Workers 在边缘节点为自有源站构建一个独立的新域名访问网关，满足以下核心诉求：

1. **新域名独立访问**：通过反向代理对外暴露自定义域名，不直接暴露源站地址，且避免普通 301/302 重定向导致的地址栏跳转。
2. **界面定制与菜单精简**：通过 `HTMLRewriter` 在 HTML 响应流中注入自定义样式表，按配置隐藏不需要展示的菜单项（如特定导航/原登录入口），并覆盖配色、字体、标题等视觉风格。
3. **独立登录门禁**：在网关层增加访问控制（自定义登录页 + 签名 Cookie，或无缝切换到 Cloudflare Zero Trust Access / D1 多用户体系）。
4. **零服务器运维与零意外计费**：运行在 Cloudflare Workers 免费套餐内，做好静态资源分流与缓存策略，控制每日请求消耗。

---

## 2. 整体架构设计

### 2.1 请求流转流程

```mermaid
flowchart TD
    A["用户访问新域名"] --> B{"是否命中 /login 或 /logout"}
    B -- "是" --> C["登录/登出处理器"]
    C --> D["校验口令或账号密码"]
    D -- "通过" --> E["签发 HttpOnly HMAC Cookie 并跳转目标页"]
    D -- "失败" --> F["返回登录页并提示错误"]

    B -- "否" --> G{"是否启用登录门禁"}
    G -- "是" --> H{"校验签名 Cookie 是否有效"}
    H -- "无效或过期" --> I["302 重定向至 /login?redirect=原路径"]
    H -- "有效" --> J["剥离网关 Cookie 并构造回源请求"]
    G -- "否" --> J

    J --> K["向 ORIGIN_URL 发起回源 fetch"]
    K --> L["改写源站 3xx Location 域名"]
    L --> M{"响应 Content-Type 是否为 text/html"}
    M -- "否 (JS/CSS/图片/API)" --> N["直接透传响应"]
    M -- "是" --> O["HTMLRewriter 注入自定义 CSS 与标题"]
    O --> P["返回最终页面给浏览器"]
```

### 2.2 模块划分

| 模块文件 | 职责说明 |
| --- | --- |
| `src/index.js` | Worker 入口：路由分发、登录拦截、反向代理转发、响应头与重定向改写、`HTMLRewriter` 装配 |
| `src/auth.js` | 鉴权模块：HMAC-SHA256 签名/验签、Cookie 读写与剥离、自定义登录页面 HTML 渲染、防止开放重定向校验 |
| `src/custom-style.js` | 样式定制模块：根据环境变量 `HIDE_SELECTORS` 生成隐藏规则，统一管理品牌配色/布局覆盖 CSS |
| `wrangler.toml` | 非敏感运行配置（源站地址、登录开关、登录模式、会话有效期、隐藏选择器、自定义域名路由） |
| `.dev.vars` / Workers Secrets | 敏感凭据（`AUTH_SECRET`、`LOGIN_USERNAME`、`LOGIN_PASSWORD`），不入库 |

---

## 3. 核心功能详细设计

### 3.1 登录鉴权设计（三阶段演进方案）

项目默认内置**阶段一**（零外部依赖、开箱即用），同时保留向阶段二、阶段三平滑升级的能力：

| 方案 | 适用场景 | 优缺点 |
| --- | --- | --- |
| **方案 A（默认实现）：Worker 内置登录页 + 签名 Cookie** | 统一访问口令，或固定少量内部账号；需要完全自定义登录页 UI | 零数据库、单次验签 CPU 耗时 < 1ms、样式完全可控；不支持自助注册 |
| **方案 B（零代码替代）：Cloudflare Zero Trust Access** | 50 人以内固定成员，邮箱验证码 / Google / GitHub 登录 | 无需维护登录代码，安全性最高；免费上限 50 用户，UI 定制自由度有限 |
| **方案 C（扩展规划）：Worker + Cloudflare D1 + KV** | 外部多用户注册、独立账号有效期、后台封禁管理 | 完整会员体系，免费 D1 额度充足；需额外维护用户表与注册/找回密码流程 |

#### 默认登录态设计细节（方案 A）
- **Cookie 名称**：`__cf_gw_session`
- **Token 结构**：`base64url(JSON({ u: username, exp: unixTimestamp })) + "." + base64url(HMAC_SHA256(payload, AUTH_SECRET))`
- **Cookie 安全属性**：`HttpOnly; Path=/; SameSite=Lax; Max-Age=<TTL>`（HTTPS 环境下自动附加 `Secure`）
- **防泄漏处理**：代理请求转发给源站前，自动从 `Cookie` 请求头中剔除 `__cf_gw_session`，避免网关会话凭据泄露给源站。
- **防开放重定向**：`/login?redirect=...` 仅允许以单个 `/` 开头的站内相对路径，拒绝 `//` 或完整外部 URL。
- **路由规则**：
  - `GET /login`：渲染登录页面（若已登录则直接跳回首页或目标路径）。
  - `POST /login`：校验凭据，通过后下发 Cookie 并 `302` 跳转。
  - `GET /logout` / `POST /logout`：清除 Cookie 并 `302` 跳转至 `/login`。

#### 方案 C（后续若需多用户）D1 表结构预留

```sql
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, -- PBKDF2-SHA256 加盐哈希
  salt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active | disabled
  expires_at INTEGER, -- 可选：会员到期时间戳
  created_at INTEGER NOT NULL
);
```

---

### 3.2 反向代理与界面定制设计

1. **请求转发**
   - 保持请求路径、Query 参数、HTTP Method 与请求体不变，仅替换目标协议/主机为 `ORIGIN_URL`。
   - 替换 `Host` 请求头为源站主机名，按需转发 `Referer` / `Origin` 或由源站策略控制。
   - 对非 `GET/HEAD` 请求透传 `request.body`。
2. **响应处理**
   - **重定向改写**：若源站返回 `301/302/303/307/308` 且 `Location` 指向源站域名，则自动替换为当前网关域名，避免用户跳回原域名。
   - **HTML 流式改写**：仅当响应头 `Content-Type` 包含 `text/html` 时，使用 Cloudflare 原生 `HTMLRewriter`：
     - 命中 `<title>`（当配置了 `SITE_TITLE` 时）替换为自定义站点标题。
     - 命中 `<head>` 末尾追加 `<style id="cf-gateway-custom-style">...</style>`，注入隐藏菜单规则与自定义主题 CSS。
   - **非 HTML 资源**：JS、CSS、字体、图片、JSON 接口响应直接透传，不触发 `HTMLRewriter`，节省 CPU 时间。
3. **样式隐藏与主题覆盖策略**
   - 通过 `wrangler.toml` 中的 `HIDE_SELECTORS` 统一配置需要隐藏的 DOM 选择器（如导航栏特定链接、旧登录按钮），自动生成 `display: none !important;` 规则。
   - 在 `src/custom-style.js` 中集中维护主题变量覆盖、导航栏配色、按钮圆角、字体与可选的浮动“退出登录”按钮样式。
   - **注意事项**：若源站为 SPA（Vue/React 前端路由），隐藏菜单后直接访问对应路由路径仍可能打开页面；如需彻底拦截某些子路径（如 `/old-login`、`/community`），可在 `src/index.js` 中增加 `BLOCKED_PATHS` 路由拦截规则直接返回 `404` 或重定向回首页。

---

## 4. 额度管理与性能规划

### 4.1 Cloudflare 免费套餐约束

| 指标 | 免费版额度 | 说明 |
| --- | --- | --- |
| 每日请求数 | **100,000 次/天** | UTC 00:00（北京时间 08:00）重置，全账号共享 |
| 单次 CPU 时间 | **10 ms** | 仅计代码执行时间，不含等待源站响应的网络耗时 |
| 流量/带宽费 | **免费** | 无出站流量计费 |
| 超额行为 | **不自动扣费** | 免费版下按路由 Fail mode 处理（Fail closed 返回 Error 1027） |

### 4.2 节省额度的关键实践
1. **静态资源分流（最有效）**：
   - 每个命中 Worker 路由的请求（包括图片、JS、CSS）都会消耗 1 次额度。
   - 在 Cloudflare 控制台配置 Worker Routes 时，可为静态资源路径（如 `*.png`、`*.jpg`、`*.css`、`*.js`、`/assets/*`）配置**不触发 Worker** 的排除路由（Route 设为 `None`），让静态资源直接走普通 CDN/源站，单次页面访问仅消耗 1 次 HTML 请求。
2. **边缘缓存（可选）**：
   - 对于静态资源，若必须走 Worker，可在 `fetch(req, { cf: { cacheEverything: true, cacheTtl: 3600 } })` 中启用边缘缓存，降低源站压力。
3. **Fail Mode 选择**：
   - 因为启用了登录门禁，**必须保持 Fail closed（失败关闭）**，确保万一免费额度耗尽时返回 Error 1027，而不是 Fail open 绕过登录验证直接暴露源站。

---

## 5. 安全设计清单

- [x] **密钥与配置分离**：`AUTH_SECRET`、`LOGIN_PASSWORD` 等敏感信息仅通过 `wrangler secret put` 或本地 `.dev.vars` 注入，绝不写入 Git。
- [x] **签名防伪造**：使用 Web Crypto API `HMAC-SHA256` 原生签名与验证（`crypto.subtle.verify` 具备常量时间校验特性）。
- [x] **Cookie 保护**：强制 `HttpOnly`（防 XSS 窃取）、`SameSite=Lax`（防基础 CSRF）、HTTPS 下强制 `Secure`。
- [x] **会话隔离**：转发源站前移除网关专用 Cookie，避免泄露。
- [x] **防爆破建议**：上线后在 Cloudflare 控制台 → Security → WAF → Rate limiting rules 为 `/login` 的 `POST` 请求添加限流（例如同 IP 每分钟最多 10 次失败尝试）。

---

## 6. 部署与上线步骤

### 6.1 本地开发调试
```powershell
cd C:\Users\huiyi\Desktop\stock\demo\cf-site-gateway
npm install
Copy-Item .dev.vars.example .dev.vars
# 编辑 wrangler.toml（填入你的 ORIGIN_URL 与 HIDE_SELECTORS）和 .dev.vars（填入密钥与密码）
npm run dev
```

### 6.2 线上部署（Cloudflare Workers）
```powershell
# 1. 登录 Cloudflare 账号
npx wrangler login

# 2. 写入线上加密环境变量（交互式输入）
npx wrangler secret put AUTH_SECRET
npx wrangler secret put LOGIN_USERNAME
npx wrangler secret put LOGIN_PASSWORD

# 3. 部署 Worker
npm run deploy
```

### 6.3 绑定自定义域名
1. 在 Cloudflare 控制台打开你的 Worker → **Settings → Domains & Routes**。
2. 添加自定义域名（需域名已托管在 Cloudflare DNS 下），Cloudflare 会自动签发 HTTPS 证书。
3. （可选）如果启用了 Routes 模式，确保将 Fail mode 设为 **Fail closed**。

### 6.4 上线验证清单
- [ ] 未登录访问首页，是否自动 `302` 跳转至 `/login?redirect=%2F`。
- [ ] 输入错误密码，是否停留在登录页并提示错误且不下发 Cookie。
- [ ] 输入正确密码，是否成功登录并跳回原目标页，浏览器 Cookie 带 `HttpOnly` 与 `Secure`。
- [ ] 页面中配置的菜单是否已隐藏、自定义主题样式和站点标题是否生效。
- [ ] 访问 `/logout` 后是否清除 Cookie 且再次访问首页需要重新登录。
- [ ] 静态资源、接口请求、站内跳转链接是否正常工作（无跨域或跳回原域名问题）。

---

## 7. 待确认事项（进入定制开发前）

在调整最终样式和上线前，建议先确认以下 4 项细节：

1. **登录方式**：采用“统一访问口令”、“固定账号密码”，还是需要扩展为 D1 多用户注册/会员制？
2. **隐藏目标与路由拦截**：源站中需要隐藏的菜单对应的准确 CSS 选择器是什么？是否需要在网关层直接拦截对应页面路由（防止手动输入 URL 访问）？
3. **视觉改版方向**：偏好的主色调（如深色金融看板风、浅色极简风）、Logo/标题文案是什么？
4. **源站特征**：源站是否包含 WebSocket 实时推送行情、或接口请求了独立的 API 子域名？如有，需要在网关中补充对应代理或重写规则。
