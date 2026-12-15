import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookie,
  buildSessionCookie,
  constantTimeEqual,
  createSessionToken,
  getCookie,
  renderLoginPage,
  sanitizeRedirect,
  stripGatewayCookie,
  verifySessionToken,
} from './auth.js';
import {
  BRAND_LOGO_PATH,
  buildBrandHeaderHtml,
  buildCustomStyleTag,
  rewriteUpstreamPalette,
} from './custom-style.js';
import { BRAND_LOGO_SVG } from './logo.svg.js';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function handleLoginRoute(request, env, isHttps) {
  const url = new URL(request.url);
  const loginMode = env.LOGIN_MODE === 'password' ? 'password' : 'account';
  const siteTitle = env.SITE_TITLE || '数据工作台';
  const ttlSeconds = Number(env.SESSION_TTL_SECONDS) || 604800;

  if (request.method === 'GET') {
    const redirectTo = sanitizeRedirect(url.searchParams.get('redirect') || '/');
    const existingToken = getCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
    const session = await verifySessionToken(existingToken, env.AUTH_SECRET);
    if (session) {
      return Response.redirect(new URL(redirectTo, url.origin).toString(), 302);
    }

    return new Response(
      renderLoginPage({ siteTitle, loginMode, redirectTo }),
      {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  if (request.method === 'POST') {
    if (!env.AUTH_SECRET || !env.LOGIN_PASSWORD) {
      return new Response('Gateway auth secrets are not configured.', { status: 500 });
    }

    const formData = await request.formData();
    const redirectTo = sanitizeRedirect(formData.get('redirect') || '/');
    const inputUsername = String(formData.get('username') || '').trim();
    const inputPassword = String(formData.get('password') || '');

    const passwordOk = await constantTimeEqual(inputPassword, env.LOGIN_PASSWORD);
    const usernameOk =
      loginMode === 'password'
        ? true
        : await constantTimeEqual(inputUsername, env.LOGIN_USERNAME || 'admin');

    if (!passwordOk || !usernameOk) {
      return new Response(
        renderLoginPage({
          siteTitle,
          loginMode,
          redirectTo,
          errorMessage: loginMode === 'password' ? '访问口令错误，请重试' : '账号或密码错误，请重试',
        }),
        {
          status: 401,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const sessionUser = loginMode === 'password' ? 'guest' : inputUsername;
    const token = await createSessionToken(sessionUser, ttlSeconds, env.AUTH_SECRET);

    return new Response(null, {
      status: 302,
      headers: {
        Location: redirectTo,
        'Set-Cookie': buildSessionCookie(token, ttlSeconds, isHttps),
        'Cache-Control': 'no-store',
      },
    });
  }

  return new Response('Method Not Allowed', { status: 405 });
}

function handleLogoutRoute(isHttps) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: '/login',
      'Set-Cookie': buildClearSessionCookie(isHttps),
      'Cache-Control': 'no-store',
    },
  });
}

function applyNoStoreHeaders(headers) {
  headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  headers.set('CDN-Cache-Control', 'no-store');
  headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
  headers.set('Pragma', 'no-cache');
  headers.delete('ETag');
  headers.delete('Last-Modified');
}

function patchSpecialHtml(pathname, html) {
  if (pathname === '/youzi/index.html') {
    // 禁用通达信桌面端本地文件 1s 轮询（网页下恒返回 404，每小时浪费 3600 次 Worker 额度）
    return html.replace(
      /\bsetInterval\(\s*checkConfigFile\s*,\s*\d+\s*\)\s*;?/g,
      '/* disabled by gateway: checkConfigFile */'
    );
  }
  if (pathname === '/global.html') {
    // 移除 HTTPS 页面下会被浏览器拦截为 Mixed Content 的纯 HTTP 东财 IP 端点，直接走内置 HTTPS 域名端点
    return html.replace(
      /^[ \t]*\{\s*base:\s*['"]http:\/\/[^'"]+['"][^}]*\},?[ \t]*\r?\n?/gm,
      ''
    );
  }
  return html;
}

async function proxyToOrigin(request, env) {
  if (!env.ORIGIN_URL) {
    return new Response('ORIGIN_URL is not configured.', { status: 500 });
  }

  const incomingUrl = new URL(request.url);
  const originBase = new URL(env.ORIGIN_URL);

  const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, originBase);

  const forwardHeaders = new Headers(request.headers);
  forwardHeaders.set('Host', originBase.host);

  // 清理网关会话 Cookie，避免透传给源站
  const cleanedCookie = stripGatewayCookie(forwardHeaders.get('Cookie'));
  if (cleanedCookie) {
    forwardHeaders.set('Cookie', cleanedCookie);
  } else {
    forwardHeaders.delete('Cookie');
  }

  // 若请求携带 Origin / Referer 且指向网关域名，替换为源站域名以兼容源站校验
  for (const headerName of ['Origin', 'Referer']) {
    const val = forwardHeaders.get(headerName);
    if (val && val.startsWith(incomingUrl.origin)) {
      forwardHeaders.set(headerName, val.replace(incomingUrl.origin, originBase.origin));
    }
  }

  // 避免对动态接口、HTML 及需要重写的主题资源命中 Cloudflare 子请求缓存或源站 304 缓存
  const isThemeAssetPath =
    incomingUrl.pathname.endsWith('.css') || incomingUrl.pathname.endsWith('/echarts-theme.js');
  const isDynamicApiPath =
    incomingUrl.pathname.startsWith('/api/') || incomingUrl.pathname === '/ver.txt';
  const isHtmlPath =
    incomingUrl.pathname === '/' || incomingUrl.pathname.endsWith('.html');
  const shouldBypassUpstreamCache = isThemeAssetPath || isDynamicApiPath || isHtmlPath;

  if (shouldBypassUpstreamCache) {
    forwardHeaders.delete('If-None-Match');
    forwardHeaders.delete('If-Modified-Since');
    // 在 Cloudflare 免费版上 cf.cacheTtl: 0 不生效，给回源 GET/HEAD 附加一次性查询参数，
    // 彻底绕过自定义域名下残留的 Worker 子请求边缘缓存（浏览器地址栏完全无感知）
    if (request.method === 'GET' || request.method === 'HEAD') {
      targetUrl.searchParams.set('_gw_nc', String(Date.now()));
    }
  }

  const upstreamRequest = new Request(targetUrl.toString(), {
    method: request.method,
    headers: forwardHeaders,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    redirect: 'manual',
  });

  const fetchOptions = shouldBypassUpstreamCache
    ? { cf: { cacheEverything: false, cacheTtlByStatus: { '100-599': -1 } } }
    : undefined;

  const upstreamResp = await fetch(upstreamRequest, fetchOptions);
  const responseHeaders = new Headers(upstreamResp.headers);

  // 改写源站 3xx 重定向地址，防止跳回原域名
  if (REDIRECT_STATUSES.has(upstreamResp.status)) {
    const location = responseHeaders.get('Location');
    if (location && location.startsWith(originBase.origin)) {
      responseHeaders.set('Location', location.replace(originBase.origin, incomingUrl.origin));
    }
  }

  const contentType = (responseHeaders.get('Content-Type') || '').toLowerCase();

  // 对源站样式表和 ECharts 主题脚本执行 KURUMI 色板重映射
  if (
    upstreamResp.status === 200 &&
    (contentType.includes('text/css') || incomingUrl.pathname.endsWith('/echarts-theme.js'))
  ) {
    const originalText = await upstreamResp.text();
    const themedText = rewriteUpstreamPalette(originalText);
    responseHeaders.delete('Content-Length');
    responseHeaders.delete('Content-Encoding');
    responseHeaders.delete('ETag');
    responseHeaders.delete('Last-Modified');
    responseHeaders.set('Cache-Control', 'no-cache');
    return new Response(themedText, {
      status: upstreamResp.status,
      statusText: upstreamResp.statusText,
      headers: responseHeaders,
    });
  }

  if (!contentType.includes('text/html')) {
    if (isDynamicApiPath) {
      applyNoStoreHeaders(responseHeaders);
    }
    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      statusText: upstreamResp.statusText,
      headers: responseHeaders,
    });
  }

  // 仅对 HTML 响应执行流式样式、Logo、标题注入及专项清理
  responseHeaders.delete('Content-Length');
  responseHeaders.delete('Content-Encoding');
  applyNoStoreHeaders(responseHeaders);

  const needsSpecialHtmlPatch =
    upstreamResp.status === 200 &&
    (incomingUrl.pathname === '/youzi/index.html' || incomingUrl.pathname === '/global.html');
  const htmlBody = needsSpecialHtmlPatch
    ? patchSpecialHtml(incomingUrl.pathname, await upstreamResp.text())
    : upstreamResp.body;

  const htmlResp = new Response(htmlBody, {
    status: upstreamResp.status,
    statusText: upstreamResp.statusText,
    headers: responseHeaders,
  });

  const styleTag = buildCustomStyleTag(env.HIDE_SELECTORS || '');
  const faviconTag = `<link rel="icon" type="image/svg+xml" href="${BRAND_LOGO_PATH}" />`;
  let rewriter = new HTMLRewriter()
    .on('head', {
      element(el) {
        el.append(faviconTag + styleTag, { html: true });
      },
    })
    .on('meta[name="theme-color"]', {
      element(el) {
        el.setAttribute('content', '#120d1b');
      },
    });

  if (env.SITE_TITLE) {
    const brandHeaderHtml = buildBrandHeaderHtml(env.SITE_TITLE);
    rewriter = rewriter
      .on('title', {
        element(el) {
          el.setInnerContent(env.SITE_TITLE);
        },
      })
      .on('header.header h1', {
        element(el) {
          el.setInnerContent(brandHeaderHtml, { html: true });
        },
      });
  }

  return rewriter.transform(htmlResp);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isHttps = url.protocol === 'https:';
    const loginEnabled = env.LOGIN_ENABLED !== 'false';

    // 网关内置品牌 Logo 静态资源（登录页与主站共用）
    if (url.pathname === BRAND_LOGO_PATH) {
      return new Response(BRAND_LOGO_SVG, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }

    // 兜底拦截旧标签页残留的通达信本地文件轮询请求，避免回源打源站
    if (url.pathname.startsWith('/t0002/')) {
      return new Response(null, {
        status: 204,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (loginEnabled) {
      if (url.pathname === '/login') {
        return handleLoginRoute(request, env, isHttps);
      }
      if (url.pathname === '/logout') {
        return handleLogoutRoute(isHttps);
      }

      const token = getCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
      const session = await verifySessionToken(token, env.AUTH_SECRET);
      if (!session) {
        const accept = request.headers.get('Accept') || '';
        const isPageNav =
          request.method === 'GET' && (accept.includes('text/html') || !accept.includes('application/json'));

        if (isPageNav) {
          const redirectParam = encodeURIComponent(url.pathname + url.search);
          return Response.redirect(`${url.origin}/login?redirect=${redirectParam}`, 302);
        }
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
    }

    return proxyToOrigin(request, env);
  },
};
