const { chromium } = require('playwright-extra');
const stealth = require('puppeteer-extra-plugin-stealth')();
chromium.use(stealth);

const fs = require('fs');
const path = require('path');

// ==========================================
// 模拟人类行为的工具函数
// ==========================================
const randomDelay = async (page, min = 500, max = 1500) => {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  await page.waitForTimeout(delay);
};

const typeHumanLike = async (page, selector, text) => {
  if (typeof selector === 'string') {
    await page.click(selector);
    for (const char of text) {
      await page.type(selector, char, { delay: Math.floor(Math.random() * 50) + 10 });
    }
  } else {
    await selector.click();
    for (const char of text) {
      await selector.type(char, { delay: Math.floor(Math.random() * 50) + 10 });
    }
  }
};

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error("Error: No JSON payload provided.");
    process.exit(1);
  }

  let payload = {};
  try {
    const rawArg = args[0];
    let jsonString = rawArg;
    // 判断是否是 base64
    if (!rawArg.startsWith('{') && !rawArg.startsWith('[')) {
      jsonString = decodeURIComponent(Buffer.from(rawArg, 'base64').toString('utf-8'));
    }
    payload = JSON.parse(jsonString);
  } catch (err) {
    console.error("Error: Failed to parse JSON payload", err);
    process.exit(1);
  }

  // 提取前后端约定的字段
  const shots = payload.shots || [];
  const config = payload.config || {
    threads: 1,
    showBrowser: false,
    unattended: true,
    ratio: '16:9',
    duration: '5s'
  };
  const accounts = payload.accounts || [];

  console.log(`Worker 启动 | 分镜数: ${shots.length} | 账号池: ${accounts.length} 个`);
  console.log(`运行参数: 线程数=${config.threads}, 显示浏览器=${config.showBrowser}, 无人值守=${config.unattended}`);

  if (shots.length === 0) {
    console.log("没有获取到分镜，退出任务。");
    process.exit(0);
  }

  // 本地隔离的浏览器环境 (支持多账号独立 UserDataDir)
  // 如果有多账号，可以根据 accounts[0].id 或者轮询来动态改变路径
  const accountId = accounts.length > 0 ? accounts[0].id : 'default';
  const userDataDir = path.join(process.cwd(), `user_data_${accountId}`);
  
  // 固定 User-Agent，防止因为每次启动 UA 变化导致被网站风控踢出登录状态
  const consistentUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

  const browser = await chromium.launch({
    headless: !config.showBrowser,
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
  
  // 额外注入强力反指纹脚本 (Canvas/WebGL 扰动)
  await page.addInitScript(() => {
    // 覆盖 WebGL 指纹
    const getParameter = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function(parameter) {
      // UNMASKED_VENDOR_WEBGL
      if (parameter === 37445) return 'Intel Inc.';
      // UNMASKED_RENDERER_WEBGL
      if (parameter === 37446) return 'Intel Iris OpenGL Engine';
      return getParameter(parameter);
    };
    
    // 微调 Canvas 像素
    const originalFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(...args) {
      this.globalAlpha = 0.99; // 极其微小的扰动
      return originalFillText.apply(this, args);
    };
  });

  try {
    // ==========================================
    // 1. 登录态检测与自动化登录
    // ==========================================
    console.log("正在导航至目标创作网站...");
    const targetUrl = 'https://dreamina.capcut.com/ai-tool/home'; 
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // 动态监听：等待核心输入框加载完成，证明网页框架已就绪
    const promptLocator = page.locator('textarea').first();
    try {
        await promptLocator.waitFor({ state: 'visible', timeout: 20000 });
    } catch (e) {
        console.log("网页加载缓慢或无响应，正在检查是否发生崩溃...");
    }
    
    // 检查页面是否崩溃报错 "Something went wrong"
    const crashText = page.getByText('Something went wrong', { exact: false }).first();
    if (await crashText.isVisible({ timeout: 2000 }).catch(() => false)) {
        console.log("检测到网页底层崩溃弹窗 (Something went wrong)，正在执行强制刷新...");
        const refreshBtn = page.getByRole('button', { name: 'Refresh' }).first();
        if (await refreshBtn.isVisible().catch(() => false)) {
            await refreshBtn.click({ force: true });
        } else {
            await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
        }
        await randomDelay(page, 3000, 5000);
        await promptLocator.waitFor({ state: 'visible', timeout: 60000 }); // 重新等待加载完成
    }

    // ==========================================
    // 严格登录态检测：必须等待状态确认后才允许往下走
    // ==========================================
    console.log("正在严格检查登录状态...");
    const signInLocator = page.getByText('Sign in', { exact: true }).first();
    const upgradeLocator = page.getByText('Upgrade', { exact: true }).first(); // 登录后界面特有的标识
    
    let isLoggedOut = false;
    try {
        // 等待 15 秒，看是出 Sign in 还是出 Upgrade（二者必居其一，能证明页面侧边栏已经加载完毕）
        await Promise.race([
            signInLocator.waitFor({ state: 'visible', timeout: 15000 }).then(() => { isLoggedOut = true; }),
            upgradeLocator.waitFor({ state: 'visible', timeout: 15000 }).then(() => { isLoggedOut = false; })
        ]);
    } catch (e) {
        throw new Error("致命错误：页面加载异常，无法确认当前的登录状态！禁止执行后续任务。");
    }

    if (isLoggedOut) {
      console.log("检测到为【未登录】状态，准备启动严格的自动登录流程...");
      
      // 检查是否有传入账号密码
      if (accounts.length > 0 && accounts[0].email && accounts[0].password) {
        const account = accounts[0];
        console.log(`开始使用账号自动登录: ${account.email}`);

        // 1. 点击 Sign in
        await signInLocator.click();
        await randomDelay(page, 1000, 2000);

        // 2. 点击 Continue with email
        const emailBtn = page.getByText('Continue with email').first();
        await emailBtn.click();
        await randomDelay(page, 1000, 2000);

        // 3. 输入邮箱 (根据截图 Placeholder 为 Enter email)
        const emailInput = page.getByPlaceholder('Enter email');
        await emailInput.fill('');
        await emailInput.type(account.email, { delay: 100 });
        await randomDelay(page, 500, 1000);

        // 4. 输入密码 (根据截图 Placeholder 为 Enter password)
        const pwdInput = page.getByPlaceholder('Enter password');
        await pwdInput.fill('');
        await pwdInput.type(account.password, { delay: 100 });
        await randomDelay(page, 500, 1000);

        // 5. 点击 Continue 按钮提交
        const continueBtn = page.getByRole('button', { name: 'Continue' }).first();
        await continueBtn.click();
        
        console.log("登录表单已提交，正在等待验证或页面跳转...");
        
        // 等待一段时间让跳转发生
        await randomDelay(page, 5000, 8000);
        
        // 严格二次校验：登录完之后，必须能看到 Upgrade 标识，否则就是没登录成功（比如卡了滑块）
        const finalCheck = await upgradeLocator.isVisible({ timeout: 10000 }).catch(() => false);
        if (!finalCheck) {
            throw new Error("致命错误：账号自动登录失败（可能遭遇了滑块验证码、风控拦截，或者密码错误）！已强行终止后续的作图流程。");
        }
        console.log("自动登录成功，且状态校验通过！");
      } else {
        throw new Error("致命错误：检测到未登录，但未能在 Payload 中找到账号密码配置！禁止执行后续任务。");
      }
    } else {
      console.log("校验通过：当前已是登录状态，无需重复登录。");
    }

    // 等待网页完全加载，准备后续操作
    await randomDelay(page, 1000, 2000);

    // ==========================================
    // 1.5 智能处理全局干扰弹窗 (如 App 推广、更新公告)
    // ==========================================
    console.log("正在检查是否有干扰弹窗...");
    try {
      // 常见弹窗的特征词
      const popupTexts = ['Dreamina AI for mobile', 'Copy link', 'Got it', '知道了', 'Remind me later'];
      let popupExists = false;
      for (const pt of popupTexts) {
         if (await page.getByText(pt, { exact: false }).first().isVisible({ timeout: 500 }).catch(() => false)) {
            popupExists = true;
            break;
         }
      }
      
      if (popupExists) {
        console.log("检测到活动/推广弹窗，正在尝试关闭...");
        // 尝试 1：模拟人类按下键盘的 ESC 键，这对 99% 的现代 React 弹窗（如 Arco Design）有效
        await page.keyboard.press('Escape');
        await randomDelay(page, 500, 1000);
        
        // 尝试 2：如果 ESC 没关掉，尝试点击屏幕左上角的死角（通常是半透明遮罩层，点击即可关闭弹窗）
        let stillExists = false;
        for (const pt of popupTexts) {
           if (await page.getByText(pt, { exact: false }).first().isVisible({ timeout: 500 }).catch(() => false)) {
              stillExists = true;
              break;
           }
        }
        if (stillExists) {
           console.log("ESC 键关闭无效，尝试点击背景遮罩层...");
           await page.mouse.click(10, 10);
           await randomDelay(page, 500, 1000);
        }
      }
    } catch(e) {
       console.log("弹窗检测出现异常，忽略此步骤继续执行:", e.message);
    }

    // ==========================================
    // 2. 循环处理每个分镜任务
    // ==========================================
    for (let i = 0; i < shots.length; i++) {
      const shot = shots[i];
      console.log(`正在处理分镜 [${shot.uuid}] (${i + 1}/${shots.length})...`);
      
      try {
        await randomDelay(page, 1000, 2000);

        // 2.0 高级参数配置：切换模式与模型
        try {
          console.log(`[${shot.uuid}] 正在配置创作模式和模型...`);
          
          // 第一步：检查并切换到 AI Video 模式
          console.log(`[${shot.uuid}] 尝试点击页面顶部的模式切换器...`);
          try {
             // 检查是否已经在 AI Video 模式。
             // 绝对不能用 getByText('AI Video')，因为 AI Agent 模式下的大卡片上也有 "AI Video"，会导致误判！
             // 最稳妥的方法是判断输入框的 Placeholder 是否为 AI Video 模式独有的英文提示
             const isAiVideo = await page.getByPlaceholder('Upload up to 12 references', { exact: false }).first().isVisible({ timeout: 500 }).catch(() => false);
             if (!isAiVideo) {
                 console.log(`[${shot.uuid}] 当前可能在其他模式，正在寻找切换入口...`);
                 let trigger = page.getByText('AI Agent').first();
                 if (!(await trigger.isVisible({ timeout: 500 }).catch(() => false))) {
                     // 如果不是 AI Agent，尝试找其他模式文本
                     const otherModes = ['AI Image', 'Canvas', 'AI Avatar', 'Audio Generation', 'Mimic Motion'];
                     for (const m of otherModes) {
                         const temp = page.getByText(m).first();
                         if (await temp.isVisible({ timeout: 300 }).catch(() => false)) {
                             trigger = temp;
                             break;
                         }
                     }
                 }
                 
                 if (await trigger.isVisible()) {
                     await trigger.click({ force: true });
                     await randomDelay(page, 1000, 1500);
                     // 点击下拉框里的 AI Video
                     const videoOption = page.locator('[role="menuitem"], [role="option"], li, .arco-select-option').filter({ hasText: 'AI Video' }).first();
                     if (await videoOption.isVisible({ timeout: 1000 }).catch(() => false)) {
                         await videoOption.click({ force: true });
                     } else {
                         // 兜底：直接点击页面上第一个含有 AI Video 的文本（比如下方大卡片）
                         await page.getByText('AI Video').first().click({ force: true });
                     }
                     await randomDelay(page, 2000, 3000); // 必须等待足够长的时间让新界面渲染
                 } else {
                     console.log(`[${shot.uuid}] 警告: 找不到任何模式触发文本！`);
                 }
             } else {
                 console.log(`[${shot.uuid}] 当前已经是 AI Video 模式。`);
             }
          } catch(e) {
             console.log(`[${shot.uuid}] 模式切换遇到异常: ${e.message}`);
          }
          
          // 强制校验第一步结果：如果没能进入 AI Video 模式，直接抛出异常中断当前分镜，拒绝在错误模式下输入提示词
          const verifyAiVideo = await page.getByPlaceholder('Upload up to 12 references', { exact: false }).first().isVisible({ timeout: 2000 }).catch(() => false);
          if (!verifyAiVideo) {
              throw new Error("致命错误：前置条件不满足，未能成功进入 AI Video 模式！已拦截写入提示词操作。");
          }

          // 第二步：检查并切换模型到 Dreamina Seedance 2.0 Fast
          const modelDropdown = page.getByText(/Dreamina Seedance/i).filter({ visible: true }).first();
          if (await modelDropdown.isVisible({ timeout: 2000 }).catch(() => false)) {
            const currentText = await modelDropdown.innerText();
            if (!currentText.includes('2.0 Fast')) {
              await modelDropdown.click();
              await randomDelay(page, 500, 1000);
              const targetModelOpt = page.getByText('Dreamina Seedance 2.0 Fast', { exact: false }).filter({ visible: true }).last();
              if (await targetModelOpt.isVisible({ timeout: 1500 }).catch(() => false)) {
                  await targetModelOpt.click();
              } else {
                  console.log(`[${shot.uuid}] 警告: 未能找到展开的模型选项`);
                  await page.mouse.click(10, 10);
              }
              await randomDelay(page, 1000, 1500);
            }
          }
          
          // 第三步：检查并切换视频比例
          if (config.ratio) {
            console.log(`[${shot.uuid}] 正在配置视频比例: ${config.ratio}...`);
            const possibleRatios = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
            let currentRatioText = '';
            
            // 找出当前网页上显示的是哪个比例
            for (const r of possibleRatios) {
              if (await page.getByText(r).filter({ visible: true }).first().isVisible({ timeout: 200 }).catch(() => false)) {
                currentRatioText = r;
                break;
              }
            }

            if (currentRatioText && currentRatioText !== config.ratio) {
              // 网页上可能存在多个含有 "16:9" 的元素（例如历史记录里的标签），导致点错
              // 终极暴力破解：拿到所有可见的当前比例元素，挨个点击，直到下拉菜单（目标比例选项）弹出来为止！
              const allBtns = await page.getByText(currentRatioText).filter({ visible: true }).all();
              let popupOpened = false;
              
              for (const btn of allBtns) {
                 await btn.click().catch(() => {});
                 await randomDelay(page, 500, 1000);
                 
                 const targetRatioOpt = page.getByText(config.ratio).filter({ visible: true }).last();
                 if (await targetRatioOpt.isVisible({ timeout: 500 }).catch(() => false)) {
                     // 弹出来了！说明刚才点对了！
                     await targetRatioOpt.click();
                     popupOpened = true;
                     break;
                 } else {
                     // 没弹出来？可能点到内层 span 被拦截了，再点一下外层父元素试试
                     await btn.locator('..').click().catch(() => {});
                     await randomDelay(page, 500, 800);
                     if (await targetRatioOpt.isVisible({ timeout: 500 }).catch(() => false)) {
                         await targetRatioOpt.click();
                         popupOpened = true;
                         break;
                     }
                 }
              }
              if (!popupOpened) {
                 console.log(`[${shot.uuid}] 警告: 尝试了所有途径，仍未能成功打开比例下拉菜单！`);
                 await page.mouse.click(10, 10);
              }
              await randomDelay(page, 500, 1000);
            }
          }

          // 第四步：检查并切换生成时长
          if (config.duration) {
            console.log(`[${shot.uuid}] 正在配置生成时长: ${config.duration}...`);
            const possibleDurations = [4,5,6,7,8,9,10,11,12,13,14,15].map(d => `${d}s`);
            let currentDurText = '';
            
            for (const d of possibleDurations) {
              if (await page.getByText(d).filter({ visible: true }).first().isVisible({ timeout: 200 }).catch(() => false)) {
                currentDurText = d;
                break;
              }
            }

            if (currentDurText && currentDurText !== config.duration) {
              const allBtns = await page.getByText(currentDurText).filter({ visible: true }).all();
              let popupOpened = false;
              
              for (const btn of allBtns) {
                 await btn.click().catch(() => {});
                 await randomDelay(page, 500, 1000);
                 
                 const targetDurOpt = page.getByText(config.duration).filter({ visible: true }).last();
                 if (await targetDurOpt.isVisible({ timeout: 500 }).catch(() => false)) {
                     await targetDurOpt.click();
                     popupOpened = true;
                     break;
                 } else {
                     await btn.locator('..').click().catch(() => {});
                     await randomDelay(page, 500, 800);
                     if (await targetDurOpt.isVisible({ timeout: 500 }).catch(() => false)) {
                         await targetDurOpt.click();
                         popupOpened = true;
                         break;
                     }
                 }
              }
              if (!popupOpened) {
                 console.log(`[${shot.uuid}] 警告: 尝试了所有途径，仍未能成功打开时长下拉菜单！`);
                 await page.mouse.click(10, 10);
              }
              await randomDelay(page, 500, 1000);
            }
          }
        } catch (e) {
          console.log(`[${shot.uuid}] 配置模型参数时遇到异常，将尝试继续执行...`, e.message);
        }

        // 2.1 填充提示词
        // 应对现代前端框架可能存在的隐藏 textarea 或 contenteditable div
        let currentPromptLocator = null;
        const possibleLocators = [
          page.getByPlaceholder('Start with an idea', { exact: false }).first(),
          page.getByPlaceholder('Upload up to 12 references', { exact: false }).first(),
          page.getByPlaceholder('上传参考', { exact: false }).first(),
          page.locator('div[contenteditable="true"]').first(),
          page.locator('textarea').last() // 往往页面的最后一个 textarea 才是真正可见的
        ];
        
        for (const loc of possibleLocators) {
          if (await loc.isVisible().catch(() => false)) {
            currentPromptLocator = loc;
            break;
          }
        }
        if (!currentPromptLocator) {
          currentPromptLocator = page.locator('textarea').first(); // 终极兜底
        }

        if (shot.prompt) {
          console.log(`[${shot.uuid}] 正在输入提示词...`);
          await currentPromptLocator.waitFor({ state: 'visible', timeout: 30000 });
          await currentPromptLocator.click(); // 确保获得焦点
          await currentPromptLocator.fill('');
          
          // 预处理：将提示词里的所有回车换行符替换为空格！
          // 防止打字时触发“按回车发送”的 Bug
          const safePrompt = shot.prompt.replace(/\r?\n/g, ' ');
          
          try {
            // 按照您的要求，恢复为一个字一个字打出来的效果，像真人一样
            await currentPromptLocator.pressSequentially(safePrompt, { delay: 30 });
          } catch(e) {
            console.log(`[${shot.uuid}] 提示词输入方式降级...`);
            await typeHumanLike(page, currentPromptLocator, safePrompt);
          }
          await randomDelay(page, 500, 1000);
        }

        // 2.2 上传参考底图
        let validPaths = [];
        if (shot.imagePaths && Array.isArray(shot.imagePaths)) {
          validPaths = shot.imagePaths.filter(p => fs.existsSync(p));
        }

        if (validPaths.length > 0) {
          console.log(`[${shot.uuid}] 正在上传 ${validPaths.length} 张图片...`);
          try {
            // 尝试寻找特定的 Reference 按钮并点击以激活动态 DOM（如果存在）
            const refBtn = page.getByText(/Reference/i).first();
            if (await refBtn.isVisible({ timeout: 500 }).catch(() => false)) {
              await refBtn.click();
              await randomDelay(page, 500, 1000);
            }
            
            const uploadSelector = 'input[type="file"]';
            await page.setInputFiles(uploadSelector, validPaths);
            // 改为基于上传数量的动态等待，避免特定的 CSS class 不存在导致超时报错
            const waitTime = validPaths.length * 2000 + 2000;
            console.log(`[${shot.uuid}] 已触发上传，等待 ${waitTime/1000} 秒让服务器处理图片...`);
            await page.waitForTimeout(waitTime);
            console.log(`[${shot.uuid}] 图片上传判定完毕。`);
          } catch(e) {
            console.log(`[${shot.uuid}] 图片上传遇到问题，将尝试继续执行...`, e.message);
          }
        } else if (shot.imagePaths && shot.imagePaths.length > 0) {
          console.error(`Error: 找不到图片路径 ${shot.imagePaths.join(', ')}，跳过上传。`);
        }

        // 2.3 点击生成按钮
        console.log(`[${shot.uuid}] 提交生成任务...`);
        // 当全部内容输入完毕后，按下真正的回车键（Enter）来触发网页的默认发送机制
        await currentPromptLocator.press('Enter');
        await randomDelay(page, 1000, 1500);
        
        // 如果没有触发，再尝试寻找发送按钮 (通常在输入框旁边)
        try {
           const sendBtnLocators = [
             page.locator('button[aria-label="Generate"]').first(),
             page.locator('button').filter({ has: page.locator('svg') }).last(),
             page.getByRole('button', { name: /Generate|Create|生成/i }).first()
           ];
           for (const btn of sendBtnLocators) {
             if (await btn.isVisible({ timeout: 500 }).catch(() => false)) {
               await btn.click();
               break;
             }
           }
        } catch(e) {}
        
        // 2.4 等待任务加入队列 (动态判定)
        console.log(`[${shot.uuid}] 正在确认任务已进入云端队列...`);
        let taskSubmitted = false;
        try {
          // 方式 A：等待输入框被自动清空，这是发单成功的最典型标志
          for (let check = 0; check < 10; check++) {
             const currentVal = await currentPromptLocator.inputValue().catch(() => '');
             if (currentVal.trim() === '') {
               taskSubmitted = true;
               break;
             }
             await page.waitForTimeout(1000);
          }
        } catch(e) {}

        if (taskSubmitted) {
          console.log(`[${shot.uuid}] 任务提交成功！已排队。`);
        } else {
          console.log(`[${shot.uuid}] 未能检测到输入框清空，但假设系统已接受请求。`);
        }
        
        // 关键缓冲：等待一段时间再进入下一个循环，防止疯狂并发被平台封锁
        // Dreamina 允许排队，但连续发送太快会触发 Too many requests
        console.log(`[${shot.uuid}] 缓冲 15 秒，避免触发频率限制...`);
        await page.waitForTimeout(15000);

      } catch (shotError) {
        // 单个分镜失败，不阻断整体流程，打印日志并继续
        console.error(`Error: 分镜 [${shot.uuid}] 处理失败: ${shotError.message}`);
        console.log(`[${shot.uuid}] 尝试刷新页面恢复状态...`);
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
        await randomDelay(page, 2000, 4000);
      }
    }

    console.log("自动化流水线全部执行完毕。");
  } catch (err) {
    console.error(`Error: Worker 发生致命异常: ${err.message}`);
  } finally {
    // 保留上下文，缓慢关闭
    console.log("准备释放资源，5秒后关闭浏览器...");
    setTimeout(async () => {
      await browser.close();
    }, 5000);
  }
}

main();
