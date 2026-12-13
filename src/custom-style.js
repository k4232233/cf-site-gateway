export const BRAND_LOGO_PATH = '/__gw/logo.svg';

/**
 * 源站 Catppuccin Mocha 配色 -> KURUMI 深紫晶（The Twilight Trading Desk）单遍色值映射
 * 用于重映射源站 CSS（/dist/all.css）与 ECharts 主题（/js/echarts-theme.js）中硬编码的色值
 */
const UPSTREAM_HEX_MAP = {
  '#1e1e2e': '#120d1b', // bg-page (Obsidian Page)
  '#181825': '#1c152a', // bg-card (Twilight Card)
  '#11111b': '#150f22', // bg-inset (Deep Plum Inset)
  '#232334': '#241a38', // bg-elevated (Lifted Plum)
  '#26263a': '#352752', // border-subtle
  '#313244': '#352752', // border-subtle
  '#45475a': '#413061', // border-default
  '#585b70': '#4e3b73', // muted divider
  '#cdd6f4': '#f5efff', // text-primary
  '#bac2de': '#c2b4dc', // text-secondary
  '#a6adc8': '#c2b4dc', // text-secondary
  '#7f849c': '#9b8cc0', // text-muted
  '#6c7086': '#9b8cc0', // text-muted
  '#89b4fa': '#ff66b2', // brand-rose
  '#a6d5ff': '#ff9ed2', // brand-rose-soft
  '#74c7ec': '#ff9ed2', // brand-rose-soft
  '#b4befe': '#c084fc', // brand-violet
  '#cba6f7': '#c084fc', // brand-violet
  '#f38ba8': '#ff4d7d', // market-up
  '#eba0ac': '#ff66b2', // brand-rose
  '#a6e3a1': '#34e8b4', // market-down
  '#94e2d5': '#34e8b4', // market-down
  '#f9e2af': '#fbbf24', // market-warn
  '#fab387': '#fbbf24', // market-warn
};

const UPSTREAM_RGB_MAP = {
  '137,180,250': '255, 102, 178', // brand-rose
  '243,139,168': '255, 77, 125',  // market-up
  '166,227,161': '52, 232, 180',  // market-down
  '205,214,244': '245, 239, 255', // text-primary
  '30,30,46': '18, 13, 27',       // bg-page
  '24,24,37': '28, 21, 42',       // bg-card
  '17,17,27': '21, 15, 34',       // bg-inset
  '49,50,68': '53, 39, 82',       // border-subtle
};

export function rewriteUpstreamPalette(sourceText) {
  if (!sourceText) return sourceText;
  return sourceText
    .replace(/#[0-9a-fA-F]{6}\b/g, (hex) => UPSTREAM_HEX_MAP[hex.toLowerCase()] || hex)
    .replace(
      /rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,/g,
      (full, r, g, b) => {
        const mapped = UPSTREAM_RGB_MAP[`${r},${g},${b}`];
        return mapped ? `rgba(${mapped},` : full;
      }
    );
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 构建顶部导航栏 Brand Lockup HTML（Logo + 观势·KURUMI）
 */
export function buildBrandHeaderHtml(brandTitle = '观势·KURUMI') {
  const safeTitle = String(brandTitle || '观势·KURUMI').trim();
  const dotIdx = safeTitle.indexOf('·');

  let titleMarkup;
  if (dotIdx !== -1) {
    const leftPart = escapeHtml(safeTitle.slice(0, dotIdx).trim());
    const rightPart = escapeHtml(safeTitle.slice(dotIdx + 1).trim());
    titleMarkup = `<span class="gw-brand-cn">${leftPart}</span><span class="gw-brand-dot">·</span><span class="gw-brand-en">${rightPart}</span>`;
  } else {
    titleMarkup = `<span class="gw-brand-cn">${escapeHtml(safeTitle)}</span>`;
  }

  return `<span class="gw-brand"><img class="gw-brand-logo" src="${BRAND_LOGO_PATH}" alt="${escapeHtml(safeTitle)}" width="34" height="34" /><span class="gw-brand-title">${titleMarkup}</span></span>`;
}

/**
 * 生成注入到源站 HTML <head> 末尾的自定义样式块
 * 完整对齐 DESIGN.md（KURUMI · The Twilight Trading Desk）设计系统令牌
 */
export function buildCustomStyleTag(hideSelectorsRaw = '') {
  const selectors = hideSelectorsRaw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.toLowerCase().includes('</style'));

  const hideRule =
    selectors.length > 0
      ? `${selectors.join(',\n')} {\n  display: none !important;\n  visibility: hidden !important;\n  pointer-events: none !important;\n}`
      : '';

  const themeOverrideCss = `
/* === 1. 按配置隐藏指定菜单/元素 === */
${hideRule}

/* === 2. KURUMI 深紫晶设计系统令牌（对齐 DESIGN.md） === */
:root {
  /* Kurumi Brand & Market Semantic Tokens */
  --brand-rose: #ff66b2;
  --brand-rose-soft: #ff9ed2;
  --brand-cta-start: #b81d66;
  --brand-cta-end: #7226c9;
  --brand-violet: #c084fc;
  --market-up: #ff4d7d;
  --market-up-ink: #180610;
  --market-down: #34e8b4;
  --market-down-ink: #07221a;
  --market-warn: #fbbf24;

  /* Four-step Obsidian-Amethyst Surface Stack */
  --bg-page: #120d1b;
  --bg-inset: #150f22;
  --bg-card: #1c152a;
  --bg-elevated: #241a38;
  --border-subtle: #352752;
  --border-default: #413061;
  --text-bright: #fff5fb;

  /* Elevation & Shape Tokens */
  --shadow-card: 0 8px 26px rgba(8, 4, 18, 0.45), inset 0 1px 0 rgba(255, 179, 217, 0.09);
  --shadow-popover: 0 14px 36px rgba(6, 2, 16, 0.76), 0 0 18px rgba(255, 102, 178, 0.20);
  --shadow-cta: 0 6px 18px rgba(184, 29, 102, 0.36);

  /* Override Upstream CSS Variables */
  --bg-base: var(--bg-page);
  --bg-surface: var(--bg-card);
  --bg-overlay: var(--border-subtle);
  --bg-hover: var(--bg-elevated);
  --text-primary: #f5efff;
  --text-secondary: #c2b4dc;
  --text-muted: #9b8cc0;
  --accent-blue: var(--brand-rose);
  --accent-red: var(--market-up);
  --accent-green: var(--market-down);
  --accent-peach: var(--market-warn);
  --accent-yellow: var(--market-warn);

  /* Scrollbar Tokens */
  --sb-thumb: rgba(194, 180, 220, 0.22);
  --sb-thumb-hover: rgba(255, 102, 178, 0.45);
  --sb-track: transparent;
}

/* === 3. 页面基底与暮紫光晕 === */
html,
body {
  background-color: var(--bg-page) !important;
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

body {
  background-image:
    radial-gradient(700px 440px at 8% -6%, rgba(255, 102, 178, 0.09), transparent 64%),
    radial-gradient(640px 420px at 94% 4%, rgba(192, 132, 252, 0.09), transparent 64%);
  background-attachment: fixed;
}

/* === 4. 顶部栏与「观势·KURUMI」Logo Lockup === */
.header {
  background: rgba(28, 21, 42, 0.94) !important;
  border-bottom: 1px solid var(--border-subtle) !important;
  box-shadow: var(--shadow-card);
  backdrop-filter: blur(10px);
}

.header h1 {
  display: inline-flex !important;
  align-items: center;
  margin: 0;
  padding: 0;
  letter-spacing: 0.02em !important;
  font-size: 19px;
  font-weight: 800;
  line-height: 1;
  color: var(--text-bright) !important;
}

.gw-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  user-select: none;
}

.gw-brand-logo {
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  display: block;
  border-radius: 50%;
  filter: drop-shadow(0 0 8px rgba(255, 102, 178, 0.35));
}

.gw-brand-title {
  display: inline-flex;
  align-items: baseline;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0.04em;
  line-height: 1.1;
}

.gw-brand-cn {
  color: var(--text-bright);
}

.gw-brand-dot {
  color: var(--brand-rose);
  margin: 0 3px;
  font-weight: 900;
}

.gw-brand-en {
  background: linear-gradient(135deg, #ff66b2 0%, #c084fc 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  letter-spacing: 0.08em;
  font-size: 16px;
}

/* === 5. 侧边栏与子标签栏 === */
.sidebar {
  background: rgba(28, 21, 42, 0.92) !important;
  border-right: 1px solid var(--border-subtle) !important;
}

.sidebar-item {
  color: var(--text-secondary);
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.sidebar-item:hover {
  color: var(--text-bright);
  background: rgba(255, 102, 178, 0.09);
}

.sidebar-item.active {
  background: linear-gradient(90deg, rgba(255, 102, 178, 0.18) 0%, rgba(192, 132, 252, 0.07) 100%);
  color: var(--brand-rose-soft);
  border-left-color: var(--brand-rose);
  font-weight: 700;
}

.subtab-bar {
  background: rgba(18, 13, 27, 0.86) !important;
  border-bottom: 1px solid var(--border-subtle) !important;
}

.subtab-bar .subtab-btn {
  color: var(--text-secondary);
}

.subtab-bar .subtab-btn:hover {
  color: var(--text-bright);
}

.subtab-bar .subtab-btn.active {
  color: var(--brand-rose) !important;
  border-bottom-color: var(--brand-rose) !important;
  font-weight: 700;
}

/* === 6. 卡片、指数格与控件层次 === */
.card {
  background: rgba(28, 21, 42, 0.94);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  box-shadow: var(--shadow-card);
}

.idx-card {
  background: rgba(28, 21, 42, 0.92);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  box-shadow: 0 4px 14px rgba(8, 4, 18, 0.35), inset 0 1px 0 rgba(255, 179, 217, 0.06);
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}

.idx-card:hover {
  background: var(--bg-elevated);
  border-color: rgba(255, 102, 178, 0.55);
}

.idx-name {
  color: var(--text-primary);
  font-weight: 600;
}

.idx-price,
.idx-chg,
.num {
  font-family: Consolas, "Liberation Mono", SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
}

.idx-price {
  color: var(--text-muted);
}

.idx-sec-title {
  color: var(--text-secondary);
  font-weight: 600;
}

.idx-cell {
  background: var(--bg-inset);
  border-color: var(--border-subtle);
  border-radius: 10px;
}

/* 输入框与筛选控件 */
input[type="text"],
input[type="search"],
input[type="number"],
select {
  background-color: var(--bg-inset);
  border-color: var(--border-default);
  color: var(--text-primary);
  border-radius: 10px;
}

input:focus-visible,
select:focus-visible,
button:focus-visible {
  outline: 2px solid var(--brand-rose);
  outline-offset: 2px;
}

/* 移动端底部导航与「更多」抽屉 */
.mobile-nav {
  background: rgba(28, 21, 42, 0.96) !important;
  border-top: 1px solid var(--border-subtle) !important;
}

.mobile-nav .mn-item.active {
  color: var(--brand-rose-soft) !important;
}

.mobile-nav .mn-item.active::after {
  background: linear-gradient(90deg, var(--brand-rose), var(--brand-violet)) !important;
}

.more-panel {
  background: var(--bg-card) !important;
  border-top: 1px solid var(--border-default) !important;
  box-shadow: var(--shadow-popover);
}

.more-cell {
  background: var(--bg-inset) !important;
  border: 1px solid var(--border-subtle) !important;
  color: var(--text-primary) !important;
}

.more-cell:active,
.more-cell:hover {
  background: var(--bg-elevated) !important;
  border-color: var(--brand-rose) !important;
}

@media (max-width: 768px) {
  .gw-brand {
    gap: 8px;
  }
  .gw-brand-logo {
    width: 28px;
    height: 28px;
  }
  .gw-brand-title {
    font-size: 16px;
  }
  .gw-brand-en {
    font-size: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
`;

  return `<style id="cf-gateway-custom-style">${themeOverrideCss}</style>`;
}
