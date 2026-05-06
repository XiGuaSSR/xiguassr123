const Skill = require('../../core/Skill');

class LoginSkill extends Skill {
  constructor() {
    super('LoginSkill(登录与状态巡检)', { maxRetries: 3 });
  }

  async execute(page, data) {
    console.log("🌐 导航至创作中心主页...");
    await page.goto('https://dreamina.capcut.com/ai-tool/home', { waitUntil: 'domcontentloaded', timeout: 60000 });

    const promptLocator = page.locator('textarea, [contenteditable="true"]').first();
    try {
        await promptLocator.waitFor({ state: 'visible', timeout: 15000 });
    } catch (e) {
        console.log("⚠️ 网页框架加载超时，正在检查底层是否崩溃...");
    }

    // 去除了原先的“Something went wrong”崩溃检测刷新代码，防止误触导致非预期的刷新

    // 提前处理 Cookie 弹窗，防止遮挡底部的 Sign in 按钮
    try {
        const cookieAcceptBtn = page.locator('button, [role="button"], span, div').filter({ hasText: /^Accept all$/i }).first();
        if (await cookieAcceptBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
            console.log("🍪 检测到 Cookie 同意弹窗，正在点击 [Accept all]...");
            await cookieAcceptBtn.click({ force: true });
            await page.waitForTimeout(1500);
        }
    } catch (e) {}
    // 严格判断登录状态
    console.log("🔍 严格巡检当前账号登录状态...");
    const signInLocator = page.getByText('Sign in', { exact: true }).first();
    const upgradeLocator = page.getByText('Upgrade', { exact: true }).first();
    
    let isLoggedOut = false;
    try {
        await Promise.race([
            signInLocator.waitFor({ state: 'visible', timeout: 45000 }).then(() => { isLoggedOut = true; }),
            upgradeLocator.waitFor({ state: 'visible', timeout: 45000 }).then(() => { isLoggedOut = false; })
        ]);
    } catch (e) {
        throw new Error("页面加载异常，无法确认登录状态！(DOM 节点未响应)");
    }

    if (isLoggedOut) {
      console.log("🔒 检测到离线状态，唤起自动化登录流...");
      const accounts = data.accounts || [];
      if (accounts.length > 0 && accounts[0].email && accounts[0].password) {
        const acc = accounts[0];
        console.log(`🔑 执行自动登录: [${acc.email}]`);
        await signInLocator.click();
        
        // 等待登录弹窗动画完全展开
        await this.randomDelay(page, 1000, 2000);
        
        const emailBtn = page.getByText('Continue with email').first();
        if (await emailBtn.isVisible({ timeout: 5000 }).catch(()=>false)) {
            await emailBtn.click();
        } else {
            console.log("⚠️ 未找到 'Continue with email' 按钮，页面可能发生了重定向或 UI 变更。");
        }
        
        // 等待输入框出现
        await page.getByPlaceholder('Enter email').waitFor({ state: 'visible', timeout: 5000 }).catch(()=>{});
        
        await page.getByPlaceholder('Enter email').fill('');
        await this.typeHumanLike(page.getByPlaceholder('Enter email'), acc.email);
        
        // 增加输入完账号后的缓冲时间，让前端校验框架反应过来
        await this.randomDelay(page, 1500, 2500);
        
        await page.getByPlaceholder('Enter password').fill('');
        await this.typeHumanLike(page.getByPlaceholder('Enter password'), acc.password);
        
        // 增加输入完密码到点击 Continue 的犹豫时间
        await this.randomDelay(page, 2000, 3500);
        
        const continueBtn = page.getByRole('button', { name: 'Continue' }).first();
        // 使用更逼真的点击方式，而不是底层 API 强制触发
        await continueBtn.click({ delay: 100 });
        
        console.log("⏳ 已提交账号密码，等待系统响应 (最多等待 15 秒)...");
        await this.randomDelay(page, 5000, 8000);
        
        // 关键：检测是否有验证码或风控
        const captchaLocator = page.locator('iframe[src*="captcha"], #captcha, .captcha').first();
        if (await captchaLocator.isVisible({ timeout: 2000 }).catch(() => false)) {
             console.log("🚨 警告：系统弹出了【滑块验证码】！无头浏览器无法自动通过。");
             await page.screenshot({ path: 'login_captcha_error.png' });
             throw new Error("⛔ 登录被拦截 (出现滑块验证码)！请在 UI 界面开启【显示浏览器】功能，手动通过一次验证。");
        }

        let isSuccess = false;
        try {
            // 验证是否登录成功：等待页面的核心输入框重新加载出来
            await page.locator('textarea, [contenteditable="true"]').first().waitFor({ state: 'visible', timeout: 15000 });
            isSuccess = true;
        } catch (e) {
            isSuccess = false;
        }

        if (!isSuccess) {
            console.log("📸 登录未能成功，正在截图保留现场...");
            try {
                await page.screenshot({ path: 'login_failed_screenshot.png' });
            } catch (err) {
                console.log("⚠️ 无法截图，因为浏览器窗口已被关闭或崩溃。");
            }
            throw new Error("⛔ 登录验证失败 (核心页面未加载)！");
        }
        console.log("🔓 账号验证成功，状态已持久化！");
        
        // 检测新用户引导弹窗："What role best describes you?"
        // 新账号第一次登录后平台会强制弹出职业选择弹窗，必须选择后才能继续
        await this.randomDelay(page, 1000, 1500);
        const roleDialogLocator = page.getByText('What role best describes you?').first();
        if (await roleDialogLocator.isVisible({ timeout: 4000 }).catch(() => false)) {
            console.log("📋 检测到新用户职业身份弹窗，正在自动选择...");
            // 点击第一个选项（Art professional）
            const firstOption = page.getByText('Art professional').first();
            if (await firstOption.isVisible({ timeout: 2000 }).catch(() => false)) {
                await firstOption.click({ force: true });
                await this.randomDelay(page, 500, 800);
            }
            // 点击"Continue to Dreamina"按钮确认
            const continueBtn = page.getByText('Continue to Dreamina').first();
            if (await continueBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
                await continueBtn.click({ force: true });
                console.log("✅ 已完成职业身份选择，进入主界面！");
                await this.randomDelay(page, 1500, 2500);
            }
        }
      } else {
        throw new Error("需要登录，但 JSON Payload 中未提供 accounts 凭据配置！");
      }
    } else {
      console.log("🟢 当前为在线登录状态，跳过身份认证。");
    }
  }
}
module.exports = LoginSkill;
