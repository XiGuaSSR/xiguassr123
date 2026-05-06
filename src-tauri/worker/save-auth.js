/**
 * 手动登录保存认证状态脚本（路线一：Session Hijacking）
 * 
 * 用法：node save-auth.js [accountId] [proxy]
 *   proxy 格式: http://user:pass@ip:port (可选)
 * 
 * 1. 弹出有界面浏览器
 * 2. 你自己手动完成邮箱登录
 * 3. 登录成功后回来按 Enter
 * 4. 状态保存到 auth_states/auth_xxx.json
 * 5. 后续自动化运行时自动加载这个状态，跳过登录环节
 */

const { launchBrowser } = require('./core/browser');
const path = require('path');
const fs = require('fs');

// ====== 代理格式转换 ======
function parseProxy(proxyStr) {
  if (!proxyStr) return null;
  try {
    const url = new URL(proxyStr);
    return {
      server: `${url.protocol}//${url.host}`,
      username: url.username || undefined,
      password: url.password || undefined,
    };
  } catch (_) {
    return null;
  }
}

async function main() {
  const accountId = process.argv[2] || 'default';
  const proxyStr = process.argv[3] || null;
  const proxy = parseProxy(proxyStr);
  
  console.log('========================================');
  console.log('🔑 手动登录认证状态保存工具');
  console.log('========================================');
  if (proxy) {
    console.log(`🌐 代理: ${proxy.server.replace(/\/\/.*@/, '//***@')}`);
  } else {
    console.log('⚠️  未指定代理，使用直连（可能与自动化使用的IP不一致）');
  }
  console.log('');
  
  const { browser, context, page } = await launchBrowser(accountId, false, proxy); // force headed
  
  await page.goto('https://dreamina.capcut.com/ai-tool/video/generate', {
    waitUntil: 'domcontentloaded',
    timeout: 30000
  }).catch(() => {
    // 可能被重定向到登录页
  });
  
  console.log('🌐 浏览器已打开国际即梦 (Dreamina) 页面');
  console.log('');
  console.log('👉 请在浏览器中手动完成邮箱登录');
  console.log('👉 登录成功后，回到这里按 Enter 键保存状态...');
  console.log('');

  // 等待用户按 Enter
  await new Promise(resolve => {
    process.stdin.setEncoding('utf8');
    process.stdin.once('data', (data) => {
      resolve();
    });
  });

  // 保存状态
  const authDir = path.resolve(__dirname, '..', '..', '.cache', 'auth_states');
  fs.mkdirSync(authDir, { recursive: true });
  const authFile = path.join(authDir, `auth_${accountId}.json`);
  
  await context.storageState({ path: authFile });
  console.log(`✅ 认证状态已保存到: ${authFile}`);
  
  // 验证
  const stat = fs.statSync(authFile);
  console.log(`📦 文件大小: ${(stat.size / 1024).toFixed(1)} KB`);
  
  await browser.close();
  console.log('👋 完成！后续自动化运行将自动加载此状态。');
  process.exit(0);
}

main().catch(err => {
  console.error('❌ 错误:', err);
  process.exit(1);
});
