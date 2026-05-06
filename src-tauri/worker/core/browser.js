const { chromium, firefox } = require('playwright');
const path = require('path');
const fs = require('fs');

function resolveBrowserType(engine) {
  if (engine === 'firefox') {
    console.log('🦊 使用 Firefox 引擎');
    return firefox;
  }

  console.log('🖥️  使用 Chromium 系内核');
  return chromium;
}

function resolveExecutablePath(engine, chromePath) {
  if (engine !== 'chrome' || !chromePath) {
    return undefined;
  }

  if (fs.existsSync(chromePath)) {
    console.log(`🖥️  使用本机 Chrome: ${chromePath}`);
    return chromePath;
  }

  console.log('⚠️ 未指定有效的 chrome.exe 路径，将回退到 Playwright 自带 Chromium');
  return undefined;
}

function buildProxyConfig(proxy) {
  if (!proxy) {
    return null;
  }

  if (typeof proxy === 'string') {
    return { server: proxy };
  }

  const proxyConfig = { server: proxy.server };
  if (proxy.username) {
    proxyConfig.username = proxy.username;
    proxyConfig.password = proxy.password || '';
  }
  return proxyConfig;
}

async function detectGeoProfile(browserType, launchOptions, proxyConfig) {
  const fallbackProfile = {
    timezoneId: 'America/New_York',
    locale: 'en-US'
  };

  if (!proxyConfig) {
    return fallbackProfile;
  }

  console.log('🌍 正在检测代理 IP 的真实地理位置以匹配时区...');

  let tempBrowser;
  let tempContext;
  try {
    tempBrowser = await browserType.launch({
      ...launchOptions,
      headless: true,
      proxy: proxyConfig
    });
    tempContext = await tempBrowser.newContext();
    const tempPage = await tempContext.newPage();
    await tempPage.goto('http://ip-api.com/json/', { timeout: 8000, waitUntil: 'domcontentloaded' });
    const ipData = JSON.parse(await tempPage.textContent('body'));

    const timezoneId = ipData?.timezone || fallbackProfile.timezoneId;
    const locale = ipData?.countryCode ? `en-${ipData.countryCode}` : fallbackProfile.locale;

    if (ipData?.timezone) {
      console.log(`📍 检测到 IP 时区: ${timezoneId}`);
    }

    return { timezoneId, locale };
  } catch (_) {
    console.log('⚠️ IP归属地检测超时，将使用默认 US 时区。');
    return fallbackProfile;
  } finally {
    if (tempContext) await tempContext.close().catch(() => {});
    if (tempBrowser) await tempBrowser.close().catch(() => {});
  }
}

async function launchBrowser(accountId, headless = true, proxy = null, engine = 'chromium', chromePath = '') {
  // Keep Chromium profile under src-tauri/user_data_* because .taurignore already excludes it.
  const userDataDir = path.resolve(__dirname, '..', '..', `user_data_${accountId || 'default'}`);
  const browserType = resolveBrowserType(engine);
  const executablePath = resolveExecutablePath(engine, chromePath);
  const proxyConfig = buildProxyConfig(proxy);

  const launchBaseOpts = {
    headless,
    args: [
      '--no-first-run',
      '--no-zygote',
      '--disable-dev-shm-usage',
      '--window-size=1440,900'
    ],
    ...(executablePath ? { executablePath } : {})
  };

  const geoProfile = await detectGeoProfile(browserType, launchBaseOpts, proxyConfig);

  const contextOpts = {
    ...launchBaseOpts,
    viewport: { width: 1440, height: 900 },
    locale: geoProfile.locale,
    timezoneId: geoProfile.timezoneId,
    permissions: ['geolocation'],
    colorScheme: 'dark'
  };

  // 加载之前手动登录保存的认证状态，作为持久化 Profile 的初始状态。
  const authDir = path.resolve(__dirname, '..', '..', '..', '.cache', 'auth_states');
  const authFile = path.join(authDir, `auth_${accountId || 'default'}.json`);
  if (fs.existsSync(authFile)) {
    contextOpts.storageState = authFile;
    console.log(`🔑 已导入认证状态 (${(fs.statSync(authFile).size / 1024).toFixed(1)} KB)`);
    console.log(`   来源: ${authFile}`);
  } else {
    console.log(`⚠️  无认证状态文件，将走完整登录流程`);
    console.log(`   💡 先运行 node save-auth.js 手动登录一次以保存状态`);
  }

  // 代理配置：格式为 { server: "http://ip:port", username, password }
  if (proxyConfig) {
    contextOpts.proxy = proxyConfig;
    console.log(`🌐 [代理] 账号 ${accountId} 使用代理: ${proxyConfig.server.replace(/\/\/.*@/, '//***@')}`);
  }

  let context;
  try {
    context = await browserType.launchPersistentContext(userDataDir, contextOpts);
  } catch (e) {
    if (e.message && e.message.includes('user data directory is already in use')) {
      console.error('❌ userDataDir 被占用！请关闭所有该路径的浏览器进程后重试。');
      console.error('   路径:', userDataDir);
    }
    throw e;
  }

  const page = context.pages()[0] || await context.newPage();
  const browser = {
    close: () => context.close()
  };

  return { browser, context, page };
}

module.exports = { launchBrowser };
