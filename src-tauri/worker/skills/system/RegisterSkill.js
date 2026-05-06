const Skill = require('../../core/Skill');
const https = require('https');

class RegisterSkill extends Skill {
  constructor() {
    super('RegisterSkill(注册新账号)', { maxRetries: 1 });
  }

  // 步骤重试包装：自动重试失败的步骤，不会跳过进入下一步
  async _retryStep(stepName, action, maxRetries = 2) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await action();
        return;
      } catch (err) {
        if (attempt < maxRetries) {
          console.log(`⚠️ [${stepName}] 失败 (${attempt + 1}/${maxRetries + 1}): ${err.message}`);
          console.log(`  🔄 1秒后重试...`);
          await this.page.waitForTimeout(1000);
        } else {
          throw new Error(`[${stepName}] 重试 ${maxRetries + 1} 次后仍失败: ${err.message}`);
        }
      }
    }
  }

  // 关闭错误提示框（如有），使表单回归可用状态
  async _dismissErrorIfAny(page) {
    try {
      // 尝试点击错误框的关闭按钮
      const closeBtn = page.locator('[role="alert"] button, .error button, [class*="close"]').first();
      if (await closeBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
        await closeBtn.click();
        console.log("  🧹 已关闭错误提示框");
        await page.waitForTimeout(500);
        return;
      }
      // 尝试按 Escape 关闭
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    } catch (_) {
      // 忽略关闭失败
    }
  }

  async execute(page, data) {
    // 保存 page 引用供 _retryStep 使用
    this.page = page;

    console.log("🌐 导航至创作中心主页...");
    await page.goto('https://dreamina.capcut.com/ai-tool/home', { waitUntil: 'domcontentloaded', timeout: 60000 });

    const promptLocator = page.locator('textarea, [contenteditable="true"]').first();
    try {
        await promptLocator.waitFor({ state: 'visible', timeout: 15000 });
    } catch (e) {
        console.log("⚠️ 网页框架加载超时，正在检查底层是否崩溃...");
    }

    // 提前处理 Cookie 弹窗，防止遮挡底部的 Sign in / 注册组件
    try {
        // 使用更宽泛的选择器，并增加等待时间，因为海外网站 Cookie 弹窗可能会延迟 3-5 秒才完全加载
        const cookieAcceptBtn = page.locator('button, [role="button"], span, div').filter({ hasText: /^Accept all$/i }).first();
        if (await cookieAcceptBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
            console.log("🍪 检测到 Cookie 同意弹窗，正在点击 [Accept all]...");
            await cookieAcceptBtn.click({ force: true });
            await page.waitForTimeout(1500);
        }
    } catch (e) {}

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
      // 页面已登录说明已有账号注册成功，标记所有分配到的账号
      const allAccounts = data.accounts || [];
      if (allAccounts.length > 0) {
        for (const a of allAccounts) {
          console.log(`[STATUS-REG:SUCCESS:${a.email}]`);
        }
      }
      return;
    }

    const accounts = data.accounts || [];
    if (accounts.length === 0 || !accounts[0].email || !accounts[0].password) {
      throw new Error("注册模式需要 accounts 中提供 email 和 password！");
    }

    // ========================================
    // 进入注册流程外壳（Sign in → Continue with email → Sign up）
    // ========================================
    console.log(`🚀 注册模式：已分配 ${accounts.length} 个待注册账号，逐一尝试...`);
    console.log("👉 第一步：点击 Sign in...");
    await this._retryStep('Step1-点击Sign in', async () => {
      await signInLocator.click();
    });
    await this.randomDelay(page, 1000, 2000);

    console.log("👉 第二步：选择 Continue with email...");
    await this._retryStep('Step2-邮箱登录', async () => {
      const btn = page.getByText('Continue with email').first();
      if (await btn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await btn.click();
      } else {
        const altBtn = page.locator('button').filter({ hasText: /email/i }).first();
        if (await altBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          await altBtn.click({ force: true });
        } else {
          throw new Error("未找到邮箱登录入口");
        }
      }
    });
    await this.randomDelay(page, 1500, 2500);

    console.log("👉 第三步：点击 Sign up 切换至注册表单...");
    await this._retryStep('Step3-点击Sign up', async () => {
      const alreadyOnCreate = page.getByText('Create an account').first();
      if (await alreadyOnCreate.isVisible({ timeout: 1500 }).catch(() => false)) {
        console.log("  ✅ 已经在注册表单页面");
        return;
      }
      const signUpInDialog = page.locator('[role="dialog"] a, [role="dialog"] span, [role="dialog"] button')
          .filter({ hasText: /Sign up/i }).first();
      if (await signUpInDialog.isVisible({ timeout: 3000 }).catch(() => false)) {
        await signUpInDialog.click({ force: true });
        return;
      }
      const signUpGlobal = page.getByText('Sign up', { exact: false }).first();
      await signUpGlobal.waitFor({ state: 'visible', timeout: 5000 });
      await signUpGlobal.click({ force: true });
    }, 3);
    
    console.log("  ⏳ 等待注册表单加载...");
    await this.randomDelay(page, 2000, 3000);

    const createAccountTitle = page.getByText('Create an account').first();
    const hasCreateAccount = await createAccountTitle.isVisible({ timeout: 5000 }).catch(() => false);
    if (hasCreateAccount) {
        console.log("  ✅ 确认进入注册表单页面");
    }

    // ========================================
    // 核心循环：逐个尝试注册，遇到已注册的自动换下一个
    // ========================================
    let registeredAccount = null;

    for (let idx = 0; idx < accounts.length; idx++) {
      const acc = accounts[idx];
      console.log(`\n🆕 [${idx + 1}/${accounts.length}] 尝试注册: ${acc.email}`);

      // --- 填写邮箱 ---
      await this._retryStep('Step5-填邮箱', async () => {
        const emailInput = page.getByPlaceholder('Enter email').first();
        await emailInput.waitFor({ state: 'visible', timeout: 8000 });
        await emailInput.fill('');
        await this.typeHumanLike(emailInput, acc.email);
      });
      await this.randomDelay(page, 1000, 2000);

      // --- 填写密码 ---
      await this._retryStep('Step6-填密码', async () => {
        const passwordInput = page.getByPlaceholder('Enter password').first();
        await passwordInput.waitFor({ state: 'visible', timeout: 5000 });
        await passwordInput.fill('');
        await this.typeHumanLike(passwordInput, acc.password);
      });
      await this.randomDelay(page, 1500, 2500);

      // --- 点击 Continue ---
      await this._retryStep('Step7-提交注册', async () => {
        const btn = page.getByRole('button', { name: 'Continue' }).first();
        await btn.waitFor({ state: 'visible', timeout: 5000 });
        await btn.click({ delay: 100 });
      });

      // --- 等待验证码页面 或 "已注册" 错误 ---
      let verifyPageDetected = false;
      let alreadyRegistered = false;
      const verifyStart = Date.now();
      const verifyMax = 60000;
      
      while (Date.now() - verifyStart < verifyMax && !verifyPageDetected && !alreadyRegistered) {
        const vTitle = page.getByText(/verification code|verify your email/i).first();
        if (await vTitle.isVisible({ timeout: 2000 }).catch(() => false)) { verifyPageDetected = true; break; }
        const vInputs = page.locator('.verification_code_input-number-wrapper input');
        if (await vInputs.count().catch(() => 0) >= 5) { verifyPageDetected = true; break; }
        const altInputs = page.locator('input[maxlength="1"]');
        if (await altInputs.count().catch(() => 0) >= 5) { verifyPageDetected = true; break; }

        const elapsed = Math.round((Date.now() - verifyStart) / 1000);
        if (elapsed > 10) {
          const errorBox = page.locator('[role="alert"], .error, [class*="error-msg"], [class*="toast-error"]')
            .filter({ hasText: /already|already registered/i }).first();
          if (await errorBox.isVisible({ timeout: 1000 }).catch(() => false)) {
            alreadyRegistered = true;
            break;
          }
        }
        console.log(`  ⏳ ${elapsed}s / 60s`);
        await page.waitForTimeout(4000);
      }

      // --- 处理"已注册" → 换下一个账号 ---
      if (alreadyRegistered) {
        console.log(`⚠️ 邮箱 ${acc.email} 已被注册，自动跳到下一个。`);
        console.log(`[STATUS-REG:ALREADY_EXISTS:${acc.email}]`);
        await page.screenshot({ path: `register_email_taken_${idx}.png` }).catch(() => {});
        // 关闭错误提示框（如果有），回到表单继续填下一个
        await this._dismissErrorIfAny(page);
        continue;
      }

      // --- 60秒超时也没等到验证码 → 换下一个 ---
      if (!verifyPageDetected) {
        console.log(`⚠️ 60秒内未检测到验证码页面，跳过 ${acc.email}。`);
        await page.screenshot({ path: `register_timeout_${idx}.png` }).catch(() => {});
        await this._dismissErrorIfAny(page);
        continue;
      }

      // --- 验证码页面出现了 → 注册成功，跳出循环 ---
      registeredAccount = acc;
      console.log(`✅ 验证码页面已就绪！当前账号: ${acc.email}`);
      break;
    }

    // ========================================
    // 检查：是否有任何一个账号注册成功？
    // ========================================
    if (!registeredAccount) {
      console.log("⏭️ 所有分配到的账号均已注册，跳过后续流程。");
      data._workflowSkipped = true;
      return;
    }

    console.log(`🎯 使用账号 [${registeredAccount.email}] 继续后续流程...`);
    console.log(`[STATUS-REG:SUCCESS:${registeredAccount.email}]`);

    // ========================================
    // 第九步：通过邮箱 API 轮询获取验证码
    // ========================================
    const apiBaseUrl = (data.config.emailApiBaseUrl || 'https://www.appleemail.top').replace(/\/+$/, '');
    const refreshToken = registeredAccount.refreshToken || '';
    const clientId = registeredAccount.clientId || '';

    if (!refreshToken || !clientId) {
        console.log("⚠️ 当前账号缺少 OAuth Token（clientId/refreshToken），无法自动获取验证码。");
        console.log("⏸️ [暂停] 请在 Dreamina 页面手动输入验证码完成注册。");
        return;
    }

    console.log(`📧 开始轮询邮箱API (每5秒检查，最长120秒)...`);
    console.log(`  API: ${apiBaseUrl}/api/mail-all (参数已隐藏)`);
    console.log(`  邮箱: ${registeredAccount.email}`);

    const maxWait = 120000; // 120秒
    const pollInterval = 5000; // 5秒
    const pollStartTime = Date.now();
    const seenSubjects = new Set();
    let verificationCode = null;
    let emptyPollCount = 0; // 连续空轮询计数，超过阈值提前中止

    while (Date.now() - pollStartTime < maxWait && !verificationCode) {
        try {
            const emails = await this._fetchEmails(apiBaseUrl, refreshToken, clientId, registeredAccount.email);
            
            let gotNewEmail = false;
            if (emails && emails.length > 0) {
                for (const email of emails) {
                    const emailDate = new Date(email.date).getTime();
                    if (isNaN(emailDate) || emailDate < pollStartTime - 30000) continue;
                    const key = (email.subject || '') + '|' + (email.date || '');
                    if (seenSubjects.has(key)) continue;
                    seenSubjects.add(key);
                    gotNewEmail = true;

                    const code = this._extractCode(email);
                    if (code) {
                        verificationCode = code;
                        console.log(`📬 发现新验证码: ${code} (来自: ${(email.subject || '无主题').substring(0, 50)})`);
                        break;
                    }
                }
            }

            // 早停：连续 12 次（60秒）无新邮件 → 大概率邮箱无效
            if (!gotNewEmail && !verificationCode) {
                emptyPollCount++;
                if (emptyPollCount >= 12) {
                    console.log("⛔ 60秒内无任何新邮件到达，邮箱可能无效或已被平台拉黑，提前中止。");
                    console.log("⏸️ [暂停] 请手动在 Dreamina 页面输入验证码完成注册。");
                    return;
                }
            } else {
                emptyPollCount = 0;
            }
        } catch (err) {
            console.log(`⚠️ 邮箱API查询失败: ${err.message}，继续重试...`);
            emptyPollCount++;
            if (emptyPollCount >= 6) {
                console.log("⛔ 邮箱API连续失败6次，提前中止。");
                return;
            }
        }

        if (!verificationCode) {
            const elapsed = Math.round((Date.now() - pollStartTime) / 1000);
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
      inputLocators = page.locator('input[maxlength="1"]');
      inputCount = await inputLocators.count().catch(() => 0);
    }
    if (inputCount < 5) {
      inputLocators = page.locator('input[type="number"], input[inputmode="numeric"], input[type="tel"]');
      inputCount = await inputLocators.count().catch(() => 0);
    }
    
    await this._retryStep('Step10-填入验证码', async () => {
      if (inputCount >= 6) {
        for (let i = 0; i < Math.min(6, codeDigits.length); i++) {
          const input = inputLocators.nth(i);
          await input.focus();
          await page.waitForTimeout(100);
          await input.pressSequentially(codeDigits[i]);
          await page.waitForTimeout(80);
        }
      } else {
        const singleInput = page.locator('input').first();
        await singleInput.focus();
        await singleInput.pressSequentially(verificationCode);
      }
    });
    console.log("  ✅ 验证码已填入！");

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
        
        const birthday = _generateValidBirthday();
        console.log(`  随机生日: ${birthday.year}-${birthday.month}-${birthday.day}`);

        const MONTH_NAMES = ['January','February','March','April','May','June',
          'July','August','September','October','November','December'];
        const targetMonthName = MONTH_NAMES[parseInt(birthday.month)];

        await this._retryStep('Step11-生日填写', async () => {
          // 1. 填年份 —— 直接 fill() 避免 fill('') 导致元素 stale 后 pressSequentially 报 unicode 错误
          // 每次操作前重新定位元素，不缓存 locator
          const yearByPlaceholder = page.getByPlaceholder(/year|年/i).first();
          if (await yearByPlaceholder.isVisible({ timeout: 2000 }).catch(() => false)) {
            await yearByPlaceholder.fill(String(birthday.year));
          } else {
            // 降级：第一个空 input（生日弹窗里的输入框通常没有 placeholder）
            const fallbackInput = page.locator('input[type="text"], input:not([type])').first();
            await fallbackInput.fill(String(birthday.year));
          }
          console.log(`  📅 年份 = ${birthday.year}`);
          await page.waitForTimeout(200);

          // 2. 选月份 —— 同视频时长选择：点击当前值 → 弹出选项 → 点目标文本
          console.log(`  📅 月份: 找当前值...`);
          // 月份触发器显示的是当前选中的月份名（如 "Month" 或 "January"）
          const monthTrigger = page.getByText(/January|February|March|April|May|June|July|August|September|October|November|December|Month/i)
            .filter({ visible: true }).first();
          if (await monthTrigger.isVisible({ timeout: 2000 }).catch(() => false)) {
            await monthTrigger.click({ force: true });
            await page.waitForTimeout(300);
            // 在弹出层中找目标月份（用 last() 因为弹窗在 DOM 最末）
            const monthOpt = page.getByText(targetMonthName, { exact: true }).filter({ visible: true }).last();
            if (await monthOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
              await monthOpt.click({ force: true });
              console.log(`  📋 月份 = ${targetMonthName}`);
              await page.waitForTimeout(200);
            } else {
              // 键盘盲选
              console.log(`  ⌨️ 键盘选月份...`);
              for (let k = 1; k < parseInt(birthday.month); k++) {
                await page.keyboard.press('ArrowDown');
                await page.waitForTimeout(50);
              }
              await page.keyboard.press('Enter');
              console.log(`  📋 月份 = ${birthday.month} (键盘)`);
            }
          } else {
            throw new Error('未找到月份选择触发器');
          }
          await page.waitForTimeout(200);

          // 3. 选日期 —— 同样方式
          console.log(`  📅 日期: 找当前值...`);
          // 日期触发器显示数字或 "Day"
          const dayTrigger = page.locator('div, span, button')
            .filter({ hasText: /^(Day|[1-9]|[12]\d|3[01])$/ }).filter({ visible: true }).first();
          
          if (await dayTrigger.isVisible({ timeout: 2000 }).catch(() => false)) {
            await dayTrigger.click({ force: true });
            await page.waitForTimeout(300);
            // 在弹出层中找目标日期
            const dayOpt = page.getByText(birthday.day, { exact: true }).filter({ visible: true }).last();
            if (await dayOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
              await dayOpt.click({ force: true });
              console.log(`  📋 日期 = ${birthday.day}`);
              await page.waitForTimeout(200);
            } else {
              // 键盘盲选
              console.log(`  ⌨️ 键盘选日期...`);
              for (let k = 1; k < parseInt(birthday.day); k++) {
                await page.keyboard.press('ArrowDown');
                await page.waitForTimeout(60);
              }
              await page.keyboard.press('Enter');
              console.log(`  📋 日期 = ${birthday.day} (键盘)`);
            }
          } else {
            throw new Error('未找到日期选择触发器');
          }
          await page.waitForTimeout(200);

          // 4. 点击 Next
          const nextBtn = page.getByRole('button', { name: /next|继续/i }).first();
          if (await nextBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
            await nextBtn.click({ force: true, delay: 100 });
          } else {
            const anyNext = page.locator('button, [role="button"]').filter({ hasText: /next|继续/i }).first();
            if (await anyNext.isVisible({ timeout: 1500 }).catch(() => false)) {
              await anyNext.click({ force: true });
            } else {
              throw new Error('找不到 Next 按钮');
            }
          }
        });

        // 验证生日弹窗是否真的关闭了
        await page.waitForTimeout(2000);
        const stillBirthday = await page.getByText(/birthday|date of birth|生日/i).first().isVisible({ timeout: 3000 }).catch(() => false);
        if (stillBirthday) {
          console.log("⚠️ 生日弹窗未关闭，尝试键盘 Enter...");
          await page.keyboard.press('Enter');
          await page.waitForTimeout(2000);
        }
        const checkAgain = await page.getByText(/birthday|date of birth|生日/i).first().isVisible({ timeout: 2000 }).catch(() => false);
        if (checkAgain) {
          console.log("⛔ 生日弹窗顽强未关，跳过继续。");
        } else {
          console.log("  ✅ 生日弹窗已关闭");
        }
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

module.exports = RegisterSkill;
