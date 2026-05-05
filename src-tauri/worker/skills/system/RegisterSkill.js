const Skill = require('../../core/Skill');

class RegisterSkill extends Skill {
  constructor() {
    super('RegisterSkill(注册新账号)', { maxRetries: 2 });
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

    // 严格判断登录状态
    console.log("🔍 巡检当前账号登录状态（注册模式）...");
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

    if (!isLoggedOut) {
      console.log("🟢 当前已登录，注册模式下跳过认证。");
      return;
    }

    const accounts = data.accounts || [];
    if (accounts.length === 0 || !accounts[0].email || !accounts[0].password) {
      throw new Error("注册模式需要 accounts 中提供 email 和 password！");
    }
    const acc = accounts[0];

    // ========================================
    // 第一步：点击 Sign in 触发登录弹窗
    // ========================================
    console.log(`🆕 注册模式：开始注册新账号 [${acc.email}]`);
    console.log("👉 第一步：点击 Sign in...");
    await signInLocator.click();
    await this.randomDelay(page, 1000, 2000);

    // ========================================
    // 第二步：选择邮箱方式
    // ========================================
    console.log("👉 第二步：选择 Continue with email...");
    const emailBtn = page.getByText('Continue with email').first();
    if (await emailBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await emailBtn.click();
    } else {
        console.log("⚠️ 未找到 'Continue with email' 按钮，尝试备用方法...");
        // 备用：找所有按钮中含 email 的
        const altEmailBtn = page.locator('button').filter({ hasText: /email/i }).first();
        if (await altEmailBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
            await altEmailBtn.click({ force: true });
        } else {
            throw new Error("⛔ 无法找到邮箱登录入口！");
        }
    }
    await this.randomDelay(page, 1500, 2500);

    // ========================================
    // 第三步：在 Welcome back 页面点击 Sign up
    // ========================================
    console.log("👉 第三步：点击 Sign up 切换至注册表单...");
    let signUpFound = false;
    
    // 先尝试精确点击 Sign up 链接（Welcome back 弹窗内的）
    try {
        // 优先找弹窗内的 Sign up（通常是 <a> 或 <span> 样式的链接）
        const signUpInDialog = page.locator('[role="dialog"] a, [role="dialog"] span, [role="dialog"] button')
            .filter({ hasText: /Sign up/i })
            .first();
        
        if (await signUpInDialog.isVisible({ timeout: 3000 }).catch(() => false)) {
            await signUpInDialog.click({ force: true });
            signUpFound = true;
            console.log("  ✅ 已点击 Sign up（弹窗内定位）");
        }
    } catch (e) {}

    // 兜底1：全局搜索 Sign up 文本并点击
    if (!signUpFound) {
        try {
            const signUpGlobal = page.getByText('Sign up', { exact: false }).first();
            await signUpGlobal.waitFor({ state: 'visible', timeout: 8000 });
            await signUpGlobal.click({ force: true });
            signUpFound = true;
            console.log("  ✅ 已点击 Sign up（全局文本匹配）");
        } catch (e) {
            // 可能已经是注册表单，检查页面标题
            const createAccountTitle = page.getByText('Create an account').first();
            if (await createAccountTitle.isVisible({ timeout: 2000 }).catch(() => false)) {
                console.log("  ✅ 已经在注册表单页面，跳过 Sign up 点击");
                signUpFound = true;
            }
        }
    }

    // 兜底2：遍历所有含 Sign up 的可点击元素
    if (!signUpFound) {
        const allSignUp = page.locator('a, button, span, div').filter({ hasText: /Sign up/i });
        const count = await allSignUp.count().catch(() => 0);
        if (count > 0) {
            await allSignUp.first().click({ force: true });
            signUpFound = true;
            console.log("  ✅ 已点击 Sign up（全类型兜底）");
        }
    }

    if (!signUpFound) {
        throw new Error("⛔ 无法找到 Sign up 入口！");
    }

    console.log("  ⏳ 等待注册表单加载...");
    await this.randomDelay(page, 2000, 3000);

    // ========================================
    // 第四步：验证注册表单已加载
    // ========================================
    const createAccountTitle = page.getByText('Create an account').first();
    const hasCreateAccount = await createAccountTitle.isVisible({ timeout: 5000 }).catch(() => false);
    if (!hasCreateAccount) {
        console.log("⚠️ 未检测到 'Create an account' 标题，继续尝试...");
    } else {
        console.log("  ✅ 确认进入注册表单页面");
    }

    // ========================================
    // 第五步：填写邮箱
    // ========================================
    console.log(`👉 第五步：填写邮箱 [${acc.email}]...`);
    const emailInput = page.getByPlaceholder('Enter email').first();
    await emailInput.waitFor({ state: 'visible', timeout: 8000 });
    await emailInput.fill('');
    await this.typeHumanLike(emailInput, acc.email);
    await this.randomDelay(page, 1000, 2000);

    // ========================================
    // 第六步：填写密码
    // ========================================
    console.log("👉 第六步：填写密码...");
    const passwordInput = page.getByPlaceholder('Enter password').first();
    await passwordInput.waitFor({ state: 'visible', timeout: 5000 });
    await passwordInput.fill('');
    await this.typeHumanLike(passwordInput, acc.password);
    await this.randomDelay(page, 1500, 2500);

    // ========================================
    // 第七步：点击 Continue 提交注册
    // ========================================
    console.log("👉 第七步：点击 Continue 提交注册...");
    const continueBtn = page.getByRole('button', { name: 'Continue' }).first();
    await continueBtn.waitFor({ state: 'visible', timeout: 5000 });
    await continueBtn.click({ delay: 100 });
    console.log("  ✅ 已点击 Continue，等待验证码页面...");
    await this.randomDelay(page, 3000, 5000);

    // ========================================
    // 第八步：等待并检测验证码页面
    // ========================================
    console.log("⏳ 检测验证码页面...");
    
    // 检测验证码页面特征：标题 "Enter verification code" 或 6个输入框
    const verifyTitle = page.getByText(/verification code|verify your email/i).first();
    const verifyInputs = page.locator('input[type="text"], input[type="number"], input[aria-label*="digit"]');
    
    let verifyPageDetected = false;
    try {
        await Promise.race([
            verifyTitle.waitFor({ state: 'visible', timeout: 15000 }).then(() => { verifyPageDetected = true; }),
            page.waitForTimeout(15000)
        ]);
    } catch (e) {}

    if (!verifyPageDetected) {
        // 备用检测：6个数字输入框
        const inputCount = await verifyInputs.count().catch(() => 0);
        if (inputCount >= 5) {
            verifyPageDetected = true;
            console.log(`  📊 检测到 ${inputCount} 个输入框，判定为验证码页面`);
        }
    }

    if (verifyPageDetected) {
        console.log("✅ 验证码页面已出现！等待下一步指令...");
        // TODO: 下一阶段 - 通过 tempmail.lol 自动获取验证码并填入
        console.log("⏸️ [暂停] 验证码页面已就绪，需要获取邮箱验证码后继续。");
    } else {
        console.log("⚠️ 未检测到验证码页面，可能注册方式有变化，请检查截图。");
        try {
            await page.screenshot({ path: 'register_step_result.png' });
            console.log("📸 已保存当前页面截图: register_step_result.png");
        } catch (err) {
            console.log("⚠️ 无法截图");
        }
    }
  }
}
module.exports = RegisterSkill;
