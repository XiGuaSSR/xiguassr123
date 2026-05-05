const { chromium } = require('playwright-extra');
const stealth = require('puppeteer-extra-plugin-stealth')();
chromium.use(stealth);
const path = require('path');
const fs = require('fs');

// 查找本机 Chromium 内核浏览器（Chrome/Edge），优先用真实浏览器
function findChromium() {
  const candidates = [
    // Chrome
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
    // Edge（Windows 自带，Chromium 内核）
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.PROGRAMFILES + '\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env['ProgramFiles(x86)'] + '\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (p && require('fs').existsSync(p)) return p;
  }
  return null;
}

async function launchBrowser(accountId, headless = true, proxy = null) {
  // userDataDir 指向 src-tauri/ 目录（与历史路径一致）
  // __dirname = worker/core，.. = worker，.. = src-tauri
  const userDataDir = path.resolve(__dirname, '..', '..', `user_data_${accountId || 'default'}`);
  const consistentUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

  const chromePath = findChromium();
  const launchOpts = {
    headless,
    userDataDir,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--disable-web-security',
      '--disable-features=IsolateOrigins,site-per-process',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-infobars',
      '--window-size=1440,900',
      '--start-maximized',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-default-apps',
      '--disable-popup-blocking'
    ]
  };
  if (chromePath) {
    launchOpts.executablePath = chromePath;
    const browserName = chromePath.includes('Edge') ? 'Edge' : 'Chrome';
    console.log(`🖥️  使用本机 ${browserName}: ${chromePath}`);
  } else {
    console.log('⚠️  未找到本机 Chromium 浏览器，使用 Playwright 自带 Chromium（较易被检测）');
  }

  try {
    var browser = await chromium.launch(launchOpts);
  } catch (e) {
    if (e.message && e.message.includes('user data directory is already in use')) {
      console.error('❌ userDataDir 被占用！请关闭所有该路径的浏览器进程后重试。');
      console.error('   路径:', userDataDir);
    }
    throw e;
  }

  const contextOpts = {
    viewport: { width: 1440, height: 900 },
    userAgent: consistentUA,
  };

  // 代理配置：格式为 { server: "http://ip:port", username, password }
  if (proxy && proxy.server) {
    contextOpts.proxy = { server: proxy.server };
    if (proxy.username) {
      contextOpts.proxy.username = proxy.username;
      contextOpts.proxy.password = proxy.password || '';
    }
    console.log(`🌐 [代理] 账号 ${accountId} 使用代理: ${proxy.server.replace(/\/\/.*@/, '//***@')}`);
  }

  const context = await browser.newContext(contextOpts);

  const page = await context.newPage();

  // ===== 第二层：覆盖自动化特征（在页面脚本执行前注入）=====
  await page.addInitScript(() => {
    // 1. 隐藏 navigator.webdriver
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    delete navigator.__proto__.webdriver;

    // 2. 伪造 chrome 对象（字节系会检测这个）
    if (!window.chrome) {
      window.chrome = {
        runtime: {},
        loadTimes: function() {},
        csi: function() {},
        app: {}
      };
    }

    // 3. 伪造 plugins（无插件是自动化特征之一）
    Object.defineProperty(navigator, 'plugins', {
      get: () => [
        { name: 'Chrome PDF Plugin', description: 'Portable Document Format', filename: 'internal-pdf-viewer' },
        { name: 'Chrome PDF Viewer', description: '', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
        { name: 'Native Client', description: '', filename: 'internal-nacl-plugin' }
      ]
    });

    // 4. 伪造 languages
    Object.defineProperty(navigator, 'languages', {
      get: () => ['zh-CN', 'zh', 'en-US', 'en']
    });

    // 5. 修复 createElement 被 stealth 锁死的问题（即梦专用）
    const restoreWritable = (proto, prop) => {
      try {
        const desc = Object.getOwnPropertyDescriptor(proto, prop);
        if (desc && !desc.writable) {
          Object.defineProperty(proto, prop, { writable: true, configurable: true });
        }
      } catch (_) {}
    };
    restoreWritable(Document.prototype, 'createElement');
    if (typeof HTMLDocument !== 'undefined') {
      restoreWritable(HTMLDocument.prototype, 'createElement');
    }

    // 6. 覆盖 permissions 查询（自动化浏览器会返回不一致结果）
    const originalQuery = window.navigator.permissions.query;
    window.navigator.permissions.query = (parameters) =>
      parameters.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission })
        : originalQuery(parameters);
  });

  // ===== 第三层：WebGL & Canvas 指纹扰动 =====
  await page.addInitScript(() => {
    // WebGL vendor/renderer 伪装
    const getParameter = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function(parameter) {
      if (parameter === 37445) return 'Google Inc. (Intel)';
      if (parameter === 37446) return 'ANGLE (Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0)';
      return getParameter.call(this, parameter);
    };
    // Canvas 指纹扰动（微量alpha扰动）
    const originalFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(...args) {
      this.globalAlpha = 0.99 + Math.random() * 0.02;
      return originalFillText.apply(this, args);
    };
  });

  return { browser, context, page };
}

module.exports = { launchBrowser };
