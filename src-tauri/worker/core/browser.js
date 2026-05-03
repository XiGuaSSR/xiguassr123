const { chromium } = require('playwright-extra');
const stealth = require('puppeteer-extra-plugin-stealth')();
chromium.use(stealth);
const path = require('path');

async function launchBrowser(accountId, headless = true) {
  const userDataDir = path.join(process.cwd(), `user_data_${accountId || 'default'}`);
  const consistentUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

  const browser = await chromium.launch({
    headless,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--disable-web-security',
      '--disable-features=IsolateOrigins,site-per-process'
    ]
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: consistentUA,
  });

  const page = await context.newPage();

  // 关键修复：stealth 插件会把 document.createElement 设为只读，导致即梦的
  // assetsRetry 系统初始化失败 → 触发整页刷新。这里在页面脚本执行前恢复可写性。
  await page.addInitScript(() => {
    const restoreWritable = (proto, prop) => {
      try {
        const desc = Object.getOwnPropertyDescriptor(proto, prop);
        if (desc && !desc.writable) {
          Object.defineProperty(proto, prop, { writable: true, configurable: true });
        }
      } catch (_) {}
    };
    // 修复 createElement 被 stealth 锁死的问题
    restoreWritable(Document.prototype, 'createElement');
    if (typeof HTMLDocument !== 'undefined') {
      restoreWritable(HTMLDocument.prototype, 'createElement');
    }
  });

  // 自定义轻量反指纹注入 (WebGL & Canvas 扰动，不劫持 DOM API 避免冲突)
  await page.addInitScript(() => {
    const getParameter = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function(parameter) {
      if (parameter === 37445) return 'Intel Inc.';
      if (parameter === 37446) return 'Intel Iris OpenGL Engine';
      return getParameter.call(this, parameter);
    };
    const originalFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(...args) {
      this.globalAlpha = 0.99;
      return originalFillText.apply(this, args);
    };
  });

  return { browser, context, page };
}

module.exports = { launchBrowser };
