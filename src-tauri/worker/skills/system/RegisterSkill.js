const Skill = require('../../core/Skill');
const https = require('https');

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
    console.log("  ✅ 已点击 Continue");

    // ========================================
    // 第八步：等待并检测验证码页面
    // ========================================
    console.log("⏳ 等待验证码页面出现...");
    
    const verifyTitle = page.getByText(/verification code|verify your email/i).first();
    const verifyInputs = page.locator('.verification_code_input-number-wrapper input');
    
    let verifyPageDetected = false;
    try {
        await Promise.race([
            verifyTitle.waitFor({ state: 'visible', timeout: 15000 }).then(() => { verifyPageDetected = true; }),
            page.waitForTimeout(15000)
        ]);
    } catch (e) {}

    if (!verifyPageDetected) {
        const inputCount = await verifyInputs.count().catch(() => 0);
        if (inputCount >= 5) {
            verifyPageDetected = true;
            console.log(`  📊 检测到 ${inputCount} 个验证码输入框，页面已就绪`);
        }
    }

    if (!verifyPageDetected) {
        console.log("⚠️ 未检测到验证码页面，请检查截图。");
        await page.screenshot({ path: 'register_step_result.png' }).catch(() => {});
        return;
    }

    console.log("✅ 验证码页面已就绪！");

    // ========================================
    // 第九步：通过邮箱 API 轮询获取验证码
    // ========================================
    const apiBaseUrl = (data.config.emailApiBaseUrl || 'https://www.appleemail.top').replace(/\/+$/, '');
    const refreshToken = acc.refreshToken || '';
    const clientId = acc.clientId || '';

    if (!refreshToken || !clientId) {
        console.log("⚠️ 当前账号缺少 OAuth Token（clientId/refreshToken），无法自动获取验证码。");
        console.log("⏸️ [暂停] 请在 Dreamina 页面手动输入验证码完成注册。");
        return;
    }

    console.log(`📧 开始轮询邮箱API (每5秒检查，最长120秒)...`);
    console.log(`  API: ${apiBaseUrl}/api/mail-all`);
    console.log(`  邮箱: ${acc.email}`);

    const maxWait = 120000; // 120秒
    const pollInterval = 5000; // 5秒
    const startTime = Date.now();
    let verificationCode = null;

    while (Date.now() - startTime < maxWait && !verificationCode) {
        try {
            const emails = await this._fetchEmails(apiBaseUrl, refreshToken, clientId, acc.email);
            
            if (emails && emails.length > 0) {
                // 找最新的邮件（API返回已按时间排序？保险起见遍历）
                for (const email of emails) {
                    const code = this._extractCode(email);
                    if (code) {
                        verificationCode = code;
                        console.log(`📬 发现验证码: ${code} (来自邮件: ${email.subject || '无主题'})`);
                        break;
                    }
                }
            }
        } catch (err) {
            console.log(`⚠️ 邮箱API查询失败: ${err.message}，继续重试...`);
        }

        if (!verificationCode) {
            const elapsed = Math.round((Date.now() - startTime) / 1000);
            console.log(`⏳ 等待验证码中... 已等待 ${elapsed}s / 120s`);
            await page.waitForTimeout(pollInterval);
        }
    }

    if (!verificationCode) {
        console.log("⛔ 超时：120秒内未收到验证码。");
        console.log("⏸️ [暂停] 请手动在 Dreamina 页面输入验证码完成注册。");
        return;
    }

    // ========================================
    // 第十步：将验证码填入6个输入框
    // ========================================
    console.log(`👉 填入验证码: ${verificationCode}`);
    
    const codeDigits = verificationCode.split('');
    // 优先用 class 选择器，不匹配则找任何单字符输入框
    let inputLocators = page.locator('.verification_code_input-number-wrapper input');
    let inputCount = await inputLocators.count().catch(() => 0);
    
    if (inputCount < 5) {
      // 备用：找 maxlength=1 或 type=number 的输入框
      inputLocators = page.locator('input[maxlength="1"]');
      inputCount = await inputLocators.count().catch(() => 0);
    }
    if (inputCount < 5) {
      // 最后的备用：所有数字输入框
      inputLocators = page.locator('input[type="number"], input[inputmode="numeric"], input[type="tel"]');
      inputCount = await inputLocators.count().catch(() => 0);
    }
    
    if (inputCount >= 6) {
        for (let i = 0; i < Math.min(6, codeDigits.length); i++) {
            const input = inputLocators.nth(i);
            await input.focus();
            await page.waitForTimeout(100);
            await input.pressSequentially(codeDigits[i]);
            await page.waitForTimeout(80);
        }
        console.log("  ✅ 验证码已填入！");
    } else {
        console.log(`⚠️ 未找到6个验证码输入框（找到${inputCount}个），尝试整体输入...`);
        // 备用：找一个输入框整体输入
        const singleInput = page.locator('input').first();
        await singleInput.focus();
        await singleInput.pressSequentially(verificationCode);
    }

    // 等待自动验证或检测提交按钮
    await page.waitForTimeout(3000);

    // 检测是否自动跳转
    const isStillVerify = await page.locator('.verification_code_input-number-wrapper').first().isVisible({ timeout: 2000 }).catch(() => false);
    if (isStillVerify) {
        console.log("⚠️ 验证码已填入但页面未自动跳转，可能需要手动提交。");
        const submitBtn = page.getByRole('button', { name: /verify|confirm|submit|continue/i }).first();
        if (await submitBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
            await submitBtn.click({ force: true });
            console.log("  ✅ 已点击提交按钮");
            await page.waitForTimeout(3000);
        }
    }

    // ========================================
    // 第十一步：处理生日选择弹窗
    // ========================================
    await page.waitForTimeout(2000);
    const birthdayTitle = page.getByText(/birthday|date of birth|生日/i).first();
    const hasBirthday = await birthdayTitle.isVisible({ timeout: 5000 }).catch(() => false);

    if (hasBirthday) {
        console.log("🎂 检测到生日选择弹窗，正在填写...");
        
        // 生成合法生日：1980-2005 年，有效月份和日期
        const birthday = _generateValidBirthday();
        console.log(`  随机生日: ${birthday.year}-${birthday.month}-${birthday.day}`);

        // 1. 填年份（输入框）
        const yearInput = page.getByPlaceholder(/year|年/i).first();
        const yearInputEl = await yearInput.isVisible({ timeout: 2000 }).catch(() => false) 
            ? yearInput 
            : page.locator('input').filter({ hasText: '' }).first();
        
        await yearInputEl.focus();
        await yearInputEl.fill('');
        await yearInputEl.pressSequentially(String(birthday.year));
        console.log(`  ✅ 年份: ${birthday.year}`);
        await page.waitForTimeout(500);

        // 2. 选月份（下拉框）
        // 先找 native <select>，没有则找自定义下拉
        await _selectDropdown(page, /month|月/i, String(birthday.month));
        console.log(`  ✅ 月份: ${birthday.month}`);
        await page.waitForTimeout(400);

        // 3. 选日期（下拉框）
        await _selectDropdown(page, /day|日/i, String(birthday.day));
        console.log(`  ✅ 日期: ${birthday.day}`);
        await page.waitForTimeout(600);

        // 4. 点击 Next
        const nextBtn = page.getByRole('button', { name: /next|继续/i }).first();
        const nextVisible = await nextBtn.isVisible({ timeout: 3000 }).catch(() => false);
        if (nextVisible) {
            await nextBtn.click({ force: true });
            console.log("  ✅ 已点击 Next，生日弹窗已关闭");
        } else {
            // 兜底：找任何 Next 相关元素
            await page.getByText(/next|继续/).first().click({ force: true }).catch(() => {});
            console.log("  ⚠️ 尝试点击 Next（兜底模式）");
        }
        
        await page.waitForTimeout(2000);
    }

    console.log("✅ 注册流程完成！");
  }

  // ====== 辅助方法：调用邮箱API获取邮件 ======
  _fetchEmails(apiBaseUrl, refreshToken, clientId, email) {
    return new Promise((resolve, reject) => {
      const params = `refresh_token=${encodeURIComponent(refreshToken)}&client_id=${encodeURIComponent(clientId)}&email=${encodeURIComponent(email)}&mailbox=INBOX&response_type=json`;
      const url = `${apiBaseUrl}/api/mail-all?${params}`;
      
      const req = https.get(url, { timeout: 15000 }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            // API返回可能是数组直接包裹，或者 { data: [...] }
            const emails = Array.isArray(parsed) ? parsed : (parsed.data || []);
            resolve(emails);
          } catch (e) {
            reject(new Error(`解析API响应失败: ${e.message}`));
          }
        });
      });
      
      req.on('error', (err) => reject(err));
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('API请求超时'));
      });
    });
  }

  // ====== 辅助方法：从邮件中提取验证码 ======
  _extractCode(email) {
    if (!email) return null;
    
    // 如果API自动提取了code字段
    if (email.code && /^[A-Za-z0-9]{4,8}$/.test(email.code)) {
      return email.code;
    }

    // 从 subject + html 中提取
    const text = [email.subject, email.html, email.text, email.body]
      .filter(Boolean)
      .join(' ');

    if (!text) return null;

    // 清理HTML
    let clean = text.replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ');

    // 优先级1：subject 中的 "verification code is XXXXXX" 模式
    const subjectMatch = clean.match(/(?:verification\s*code|code)\s*(?:is|:)\s*([A-Za-z0-9]{4,8})\b/i);
    if (subjectMatch && subjectMatch[1]) return subjectMatch[1].toUpperCase();

    // 优先级2：验证码关键词后跟的字母数字
    const patterns = [
      /(?:验证码|校验码|code|passcode|pin)\s*[:：\-\s]*\s*([A-Za-z0-9]{4,8})\b/i,
      /(?:你的|您的|your)\s*(?:验证码|code)\s*(?:是|为|is)\s*[:：\-\s]?\s*([A-Za-z0-9]{4,8})\b/i,
    ];

    for (const p of patterns) {
      const m = clean.match(p);
      if (m && m[1]) return m[1].toUpperCase();
    }

    // Fallback: 找6位字母数字组合
    const fallback = clean.match(/\b([A-Za-z0-9]{6})\b/);
    if (fallback) return fallback[1].toUpperCase();

    return null;
  }
}

// ====== 辅助函数：生成合法生日 ======
function _generateValidBirthday() {
  const year = Math.floor(Math.random() * (2005 - 1980 + 1)) + 1980;
  const month = Math.floor(Math.random() * 12) + 1;
  const daysInMonth = _daysInMonth(year, month);
  const day = Math.floor(Math.random() * daysInMonth) + 1;
  return { year, month: String(month), day: String(day) };
}

function _daysInMonth(year, month) {
  switch (month) {
    case 2:
      // 闰年：能被4整除但不能被100整除，或能被400整除
      return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
    case 4: case 6: case 9: case 11:
      return 30;
    default:
      return 31;
  }
}

// ====== 辅助函数：选择下拉框值 ======
async function _selectDropdown(page, labelPattern, value) {
  // 月份英文名对照（January = 1）
  const MONTH_NAMES = ['', 'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  const monthName = MONTH_NAMES[parseInt(value)] || '';
  const numValue = parseInt(value);

  // 找页面上所有可见的 select
  const selects = page.locator('select').filter({ visible: true });
  const count = await selects.count().catch(() => 0);

  if (count > 0) {
    for (let i = 0; i < count; i++) {
      const sel = selects.nth(i);
      
      // 策略A：按选项索引选（最可靠）
      // 月份：option 0 是 placeholder "Month"，option 1-12 是实际月份
      // 日期：option 0 是 placeholder "Day"，option 1-31 是实际日期
      try {
        // 月份：index = numValue（跳过头部的 placeholder option）
        // 日期：index = numValue
        await sel.selectOption({ index: numValue });
        return;
      } catch (_) {}

      // 策略B：value = "2" 或 "02"
      if (await sel.locator(`option[value="${value}"]`).count().catch(() => 0) > 0) {
        await sel.selectOption(value);
        return;
      }
      const padded = String(value).padStart(2, '0');
      if (padded !== value && await sel.locator(`option[value="${padded}"]`).count().catch(() => 0) > 0) {
        await sel.selectOption(padded);
        return;
      }

      // 策略C：标签匹配（"2" 或 "February"）
      try { await sel.selectOption({ label: value }); return; } catch (_) {}
      if (monthName) {
        try { await sel.selectOption({ label: monthName }); return; } catch (_) {}
      }
    }
  }

  // 策略D：点击展开原生 select，再点选项
  for (let i = 0; i < count; i++) {
    const sel = selects.nth(i);
    await sel.click().catch(() => {});
    await page.waitForTimeout(600);
    // 尝试点数字
    let opt = page.getByRole('option').filter({ hasText: new RegExp(`^${value}$`) }).first();
    if (await opt.isVisible({ timeout: 800 }).catch(() => false)) {
      await opt.click().catch(() => {});
      return;
    }
    // 尝试点英文月名
    if (monthName) {
      opt = page.getByRole('option').filter({ hasText: monthName }).first();
      if (await opt.isVisible({ timeout: 500 }).catch(() => false)) {
        await opt.click().catch(() => {});
        return;
      }
    }
    // 按 ESC 关闭下拉
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
}

module.exports = RegisterSkill;
