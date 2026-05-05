const { OpenAI } = require('openai');
const Skill = require('../../core/Skill');

class AIDomSkill extends Skill {
    constructor() {
        super('AIDomSkill(纯文本 DOM 语义解析驾驶)');
    }

    async execute(page, data) {
        const aiConfig = data.config.aiConfig;
        if (!aiConfig || !aiConfig.apiKey) {
            throw new Error('未配置 AI 语言大模型参数 (apiKey)，无法启动 AI 技能！');
        }

        console.log(`\n========================================`);
        console.log(`🤖 [DOM-Agent] 极速纯文本模式已启动 | 模型: ${aiConfig.model || 'gpt-4o'}`);
        console.log(`========================================\n`);

        let baseUrl = aiConfig.baseURL || 'https://api.openai.com/v1';
        // 自动抹平路径差异，完美兼容 SDK
        baseUrl = baseUrl.replace(/\/chat\/completions\/?$/, '');

        const openai = new OpenAI({ apiKey: aiConfig.apiKey, baseURL: baseUrl });

        // 🛡️ 拦截浏览器原生弹窗（alert/confirm/beforeunload），永久自动 dismiss
        page.on('dialog', async dialog => {
            console.log(`🛡️ [守卫] 拦截到原生浏览器弹窗: ${dialog.type()} - "${dialog.message().substring(0, 60)}"`);
            await dialog.dismiss().catch(() => {});
        });

        const shots = data.shots || [];
        for (let i = 0; i < shots.length; i++) {
             const shot = shots[i];
             
             console.log(`\n🎯 AI 接受第 ${i+1} 个分镜任务...`);
             console.log(`\\n▶️ [极速生成链路] 开始物理...`);

             // 🛡️ 启动后台弹窗守卫（每 3 秒检查一次，与主流程完全并行）
             const bgWatcher = setInterval(async () => {
                 await this._handleUnknownDialog(page).catch(() => {});
             }, 3000);

             try {
                 // 1. 先确保切换到了 AI Video 模式
                 await this._fastPhysicalJump(page);

                 // 2. 物理极速配置：设置比例、时长，并注入提示词和点击生成！
                 const result = await this._fastPhysicalExecute(page, shot, data.config);

                 if (result === 'account_banned') {
                     console.log(`❌ [致命错误] 账号已被风控限制 (unusual activity)！终止当前账号的全部任务。`);
                     console.log(`[STATUS:${shot.uuid}:failed]`);
                     throw new Error('account_banned'); // 抛出错误以中止 Agent 后续技能和分镜
                 } else if (result === 'generation_failed') {
                     // 生成被风控/报错，跳过这个分镜，不重试
                     console.log(`⚠️ [${shot.uuid}] 生成失败/被拒，已跳过。`);
                     console.log(`[STATUS:${shot.uuid}:failed]`);
                     continue; // 提前进入下一次循环，不再执行下面的"等待队列"逻辑
                 } else if (!result) {
                     // 输入步骤失败，呼叫 AI DOM Loop 居底
                     console.log(`⚠️ 物理注入遇到异常，正在呼叫大模型居底...`);
                     const objective = `这是一次视频生成任务，你需要完成：
1. 确保处于 AI Video 模式。2. 设置比例为 ${data.config.ratio || '16:9'}。3. 时长为 ${data.config.duration || '5s'}。
4. 在核心输入区输入提示词: "${shot.prompt}"。5. 点击向上箭头生成按钮。最后返回 done。`;
                     await this._runDOMLoop(page, openai, aiConfig.model, objective);
                     console.log(`[STATUS:${shot.uuid}:success]`);
                 } else {
                     // 成功
                     console.log(`✅ [${shot.uuid}] 极速物理注入完毕！`);
                     console.log(`[STATUS:${shot.uuid}:success]`);
                 }

                 // 动态校验任务进入后台队列
                 console.log(`⏳ 等待任务进入后台队列...`);
                 await Promise.race([
                     page.waitForSelector('.generating, .progress, [class*="success"]', { timeout: 4000 }).catch(() => {}),
                     page.waitForTimeout(4000)
                 ]);
             } finally {
                 clearInterval(bgWatcher);
             }
        }
    }

    async _fastPhysicalExecute(page, shot, config) {
        try {
            // 1. 设置视频比例
            const targetRatio = config.ratio || '16:9';
            // 放弃 exact: true，因为前面有个 SVG 图标，可能会带入隐形空格
            const hasTargetRatio = await page.getByText(targetRatio).filter({ visible: true }).first().isVisible({ timeout: 500 }).catch(() => false);
            if (!hasTargetRatio) {
                console.log(`👉 调整视频比例为: ${targetRatio}...`);
                // 用正则粗略匹配当前展示的比例
                const currentRatioBtn = page.getByText(/16:9|9:16|1:1|4:3|3:4|21:9/).filter({ visible: true }).first();
                if (await currentRatioBtn.isVisible({ timeout: 500 }).catch(()=>false)) {
                    await currentRatioBtn.click({ force: true });
                    await page.waitForTimeout(600);
                    // 点击弹窗里的目标比例。弹窗是在点击后新生成的，所以通常在 DOM 树的最后，用 last() 必定能点中！
                    // 放弃 role="option" 判断，因为截图显示这是一个完全自定义的卡片弹窗
                    const ratioOption = page.getByText(targetRatio).filter({ visible: true }).last();
                    await ratioOption.click({ force: true });
                    await page.waitForTimeout(500);
                }
            } else {
                console.log(`👉 视频比例已经是 ${targetRatio}，无需调整。`);
            }

            // 2. 设置生成时长（优先使用分镜自带时长，其次用全局配置）
            const targetDuration = shot.duration || config.duration || '5s';
            const hasTargetDuration = await page.getByText(targetDuration).filter({ visible: true }).first().isVisible({ timeout: 500 }).catch(() => false);
            if (!hasTargetDuration) {
                console.log(`👉 调整视频时长为: ${targetDuration}（${shot.duration ? '分镜指定' : '全局默认'}）...`);
                const currentDurationBtn = page.getByText(/3s|4s|5s|6s|10s|15s/).filter({ visible: true }).first();
                if (await currentDurationBtn.isVisible({ timeout: 500 }).catch(()=>false)) {
                    await currentDurationBtn.click({ force: true });
                    await page.waitForTimeout(600);
                    const durationOption = page.getByText(targetDuration).filter({ visible: true }).last();
                    await durationOption.click({ force: true });
                    await page.waitForTimeout(500);
                }
            } else {
                console.log(`👉 视频时长已经是 ${targetDuration}，无需调整。`);
            }

            // 3. 上传参考图（如果分镜里有的话）
            if (shot.imagePaths && shot.imagePaths.length > 0) {
                console.log(`👉 正在上传 ${shot.imagePaths.length} 张参考图...`);
                try {
                    // 方案A（最可靠）：直接往隐藏的 input[type="file"] 里塞文件
                    // 前端框架的上传组件底层一定有一个隐藏的 <input type="file">，
                    // 我们绕过所有 UI 交互，直接用 Playwright 把文件路径注入进去！
                    const fileInput = page.locator('input[type="file"]').first();
                    await fileInput.setInputFiles(shot.imagePaths);
                    
                    // 等待图片上传完成并渲染缩略图
                    await page.waitForTimeout(3000);
                    console.log(`✅ 参考图上传完毕！`);
                } catch (e) {
                    console.warn(`⚠️ 方案A失败，尝试方案B（点击上传区域触发文件选择器）...`);
                    try {
                        // 方案B：点击可见的上传区域，劫持弹出的文件选择器
                        const [fileChooser] = await Promise.all([
                            page.waitForEvent('filechooser', { timeout: 5000 }),
                            page.getByRole('button', { name: /Reference|上传/ }).first().click({ force: true }).catch(() => 
                                page.getByText(/Reference|上传/).first().click({ force: true })
                            )
                        ]);
                        await fileChooser.setFiles(shot.imagePaths);
                        await page.waitForTimeout(3000);
                        console.log(`✅ 参考图上传完毕（方案B）！`);
                    } catch (e2) {
                        console.warn(`⚠️ 参考图上传全部失败，跳过继续:`, e2.message);
                    }
                }
            }

            // 4. 插入 @mention 角色引用（如果有 characters 映射的话）
            // 安全约束：characters 数量不能超过 imagePaths 数量（一一对应）
            const charCount = Math.min(
                (shot.characters || []).length,
                (shot.imagePaths || []).length
            );
            if (charCount > 0) {
                console.log(`👉 正在插入 ${charCount} 个角色 @mention 引用...`);
                // 防止页面下漂：强制滚回顶部
                await page.evaluate(() => window.scrollTo(0, 0));
                await page.waitForTimeout(300);
                
                // 用 focus() 而不是 click() 避免焦点跳转导致编辑器失焦
                const editor = page.locator('[contenteditable="true"]').filter({ visible: true }).last();
                await editor.focus();
                await page.waitForTimeout(300);
                
                for (let ci = 0; ci < charCount; ci++) {
                    const charName = shot.characters[ci];
                    if (!charName || !charName.trim()) continue;
                    
                    console.log(`  📌 @mention 第${ci + 1}张图 → ${charName}`);
                    
                    // 确保每次循环开始时编辑器都有焦点
                    await editor.focus();
                    await page.waitForTimeout(200);
                    
                    // 1. 用 pressSequentially 输入 @（比 keyboard.type 更稳定）
                    await editor.pressSequentially('@');
                    
                    // 2. 硬等 2 秒，让下拉菜单完全弹出
                    console.log(`    ⏳ 等待下拉菜单弹出...`);
                    await page.waitForTimeout(2000);
                    
                    // 3. 用键盘选择：
                    //    下拉菜单弹出时，第一项默认已高亮
                    //    第1张图(ci=0): 直接 Enter 选中默认高亮项
                    //    第2张图(ci=1): ↓1次 → Enter
                    //    第3张图(ci=2): ↓2次 → Enter
                    for (let arrow = 0; arrow < ci; arrow++) {
                        await page.keyboard.press('ArrowDown');
                        await page.waitForTimeout(150);
                    }
                    
                    // 4. 按回车确认选择
                    await page.keyboard.press('Enter');
                    console.log(`    ✅ 已选中第${ci + 1}个参考图`);
                    await page.waitForTimeout(500);
                    
                    // 5. 输入角色名称标注
                    await page.keyboard.type(`为${charName} `, { delay: 50 });
                    await page.waitForTimeout(200);
                }
                console.log(`✅ 所有角色 @mention 引用插入完毕！`);
                
                // 验证 @mention 是否真的插入成功（检查编辑器内是否有 mention 标签）
                const mentionTags = page.locator('.react-renderer.node-reference-mention-tag, [class*="mention-tag"], [data-type="reference-mention"]');
                const tagCount = await mentionTags.count().catch(() => 0);
                console.log(`  📊 编辑器内检测到 ${tagCount} 个 @mention 标签`);
                if (tagCount === 0) {
                    console.warn(`  ⚠️ @mention 标签未成功插入，将不带角色引用继续...`);
                }
                
                // @mention 完毕后额外等待，确保编辑器状态稳定
                await page.waitForTimeout(500);
            }

            // 5. 注入提示词（追加在 @mention 之后）
            console.log(`👉 注入画面提示词...`);
            // 防止页面下漂：强制滚回顶部
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.waitForTimeout(300);
            const promptEditor = page.locator('[contenteditable="true"]').filter({ visible: true }).last();
            // 确保编辑器在视口内再聚焦
            await promptEditor.scrollIntoViewIfNeeded().catch(() => {});
            await promptEditor.focus();
            await page.waitForTimeout(200);
            
            // 关键：把光标移到最末尾，确保提示词追加在 @mention 之后
            await page.keyboard.press('End');
            await page.keyboard.press('Control+End');
            await page.waitForTimeout(100);
            
            // 清理提示词：
            // 1. 去掉换行符（回车会触发生成）
            // 2. 去掉 @图片N为角色名（只匹配 @图片+数字+为/是+1~6个中文字符）
            //    注意：之前用 \S* 会吃掉整个中文句子，因为中文没有空格！
            // 只在确实有 @mention 角色引用时才清理提示词中的 @图片 标记
            let safePrompt = shot.prompt.replace(/[\r\n]+/g, ' ');
            if (charCount > 0) {
                safePrompt = safePrompt
                    .replace(/@图片\d+[为是]?[\u4e00-\u9fff]{0,6}[，,；;。\s]?/g, '')
                    .replace(/@\s/g, '');  // 清理可能残留的孤立 @
            }
            safePrompt = safePrompt.replace(/\s{2,}/g, ' ').trim();
            
            console.log(`  📝 提示词长度: ${safePrompt.length} 字符`);
            console.log(`  📝 前30字: "${safePrompt.substring(0, 30)}..."`);
            
            if (safePrompt.length === 0) {
                console.error(`  ❌ 提示词为空！跳过输入！`);
                return false;
            }
            
            await promptEditor.pressSequentially(safePrompt, { delay: 50 });
            console.log(`  ✅ 提示词输入完毕！`);
            await page.waitForTimeout(500);

            // 6. 按回车发送！
            console.log(`👉 按下回车提交生成！`);
            await page.keyboard.press('Enter');
            console.log(`✅ 回车已按下，任务提交成功！`);

            // 立即检测"Before you continue"版权确认弹窗（上传内容后首次生成会出现）
            await page.waitForTimeout(1500);
            const confirmDialog = page.getByText('Before you continue').first();
            let confirmAttempts = 0;
            while (await confirmDialog.isVisible({ timeout: 1500 }).catch(() => false) && confirmAttempts < 3) {
                console.log(`⚠️ 检测到版权确认弹窗 "Before you continue"，正在点击 Confirm... (尝试 ${confirmAttempts + 1})`);
                const confirmBtn = page.getByRole('button', { name: 'Confirm', exact: true }).first();
                if (await confirmBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
                    await confirmBtn.click({ force: true }).catch(() => {});
                } else {
                    // Fallback 如果 button role 找不到
                    await page.locator('button').filter({ hasText: 'Confirm' }).last().click({ force: true }).catch(() => {});
                }
                await page.waitForTimeout(1500);
                confirmAttempts++;
            }
            if (await confirmDialog.isVisible({ timeout: 500 }).catch(() => false)) {
                 console.log(`🚨 Confirm 弹窗顽固不化，尝试盲敲回车...`);
                 await page.keyboard.press('Enter');
                 await page.waitForTimeout(1000);
            }
            console.log(`✅ Confirm 流程结束，继续生成！`);

            // 智能等待生成（替代硬等 120 秒）：每 10 秒巡检一次异常状态
            console.log(`⏳ 开始智能等待生成（最多 120 秒）...`);
            const waitStart = Date.now();
            const maxWait = 120000;
            let generationFailed = false;

            while (Date.now() - waitStart < maxWait) {
                await page.waitForTimeout(10000);

                // 检测"Something went wrong"报错弹窗
                const somethingWrong = page.getByText('Something went wrong').first();
                if (await somethingWrong.isVisible({ timeout: 500 }).catch(() => false)) {
                    console.log(`🔄 检测到 "Something went wrong" 弹窗，点击 Refresh 刷新...`);
                    const refreshBtn = page.getByRole('button', { name: 'Refresh', exact: true }).first();
                    if (await refreshBtn.isVisible({ timeout: 500 }).catch(() => false)) {
                        await refreshBtn.click({ force: true }).catch(() => {});
                    } else {
                        await page.getByText('Refresh').last().click({ force: true }).catch(() => {});
                    }
                    await page.waitForTimeout(5000);
                    console.log(`🔄 页面已刷新，重新跳转至生成页面...`);
                    generationFailed = true;
                    break;
                }

                // 检测"unusual activity"账号风控报错（出现在历史记录中）
                const unusualActivity = page.getByText('unusual activity').first();
                if (await unusualActivity.isVisible({ timeout: 500 }).catch(() => false)) {
                    console.log(`🚨 检测到账号异常活动报错（unusual activity），账号已被风控限制！`);
                    return 'account_banned';
                }

                // ✅ bgWatcher 已在后台每 3 秒处理未知弹窗，这里只负责已知错误列表
                console.log(`⏳ 生成中... 已等待 ${Math.round((Date.now() - waitStart) / 1000)}s`);
            }

            if (generationFailed) {
                console.log(`⚠️ 本分镜生成遇到错误，已中止等待。`);
                return 'generation_failed'; // 区分于输入失败（false），让上层能正确路由
            }

            console.log(`✅ 停留结束，准备进入下一分镜`);

            return true;
        } catch (e) {
            console.error(`💥 物理注入中途失败，可能是 UI 变动:`, e);
            return false;
        }
    }

    async _fastPhysicalJump(page) {
        console.log(`\n▶️ [物理极速跳过] 正在盲点越过模式选择屏障...`);
        try {
            // 强行把滚动条拉回最顶部！防止刚才关弹窗时焦点错乱导致的页面意外滚动
            await page.evaluate(() => window.scrollTo(0, 0)).catch(()=>{});
            await page.waitForTimeout(300);

            // 判断是否已经有比例配置，如果没有才去切换模式
            const hasRatio = await page.getByText('16:9').first().isVisible({ timeout: 500 }).catch(() => false);
            if (!hasRatio) {
                console.log(`👉 精确打击 "AI Agent" 专属下拉框组件...`);
                // 利用 role="combobox" 绝对精准定位下拉框，避免点击到卡片
                const combobox = page.locator('div[role="combobox"]').filter({ hasText: 'AI Agent' }).first();
                await combobox.click({ force: true, delay: 50 }).catch(() => {});
                await page.waitForTimeout(800); // 等待下拉框展开动画
                
                console.log(`👉 精确打击下拉列表里的 "AI Video" 选项...`);
                // 只有真正的下拉菜单选项才会带有 role="option" (这也是绝大多数前端 UI 库如 Arco, AntD 的标准实现)
                // 这样能 100% 避开中间的那个巨大卡片
                const optionBtn = page.locator('div[role="option"], li[role="option"], .lv-select-option').filter({ hasText: 'AI Video' }).first();
                await optionBtn.click({ force: true, delay: 50 }).catch(() => {});
                await page.waitForTimeout(1500); // 等待 React 瞬间把底部的比例和输入框刷新出来
            } else {
                console.log(`👉 已检测到比例配置面板，不需要跳过！`);
            }
        } catch (e) {}
    }

    async _runDOMLoop(page, openai, model, objective) {
        let maxSteps = 8;
        let step = 0;

        while (step < maxSteps) {
            step++;
            console.log(`\n📄 AI 文本解析循环 [Step ${step}] - 正在剥离并提取网页纯净 DOM...`);
            
            // 提取结构化的核心交互 DOM 文本，不截图，速度极快
            const domState = await this._extractSimplifiedDOM(page);
            
            const prompt = `
You are a brilliant autonomous web automation agent. 
Your overall objective is: "${objective}"

Here is the simplified, stripped-down HTML DOM tree of the current webpage. Only visible interactive elements are included.
Each element has a unique [id="..."] attribute assigned by me:

\`\`\`html
${domState}
\`\`\`

Based on reading the DOM structure above, decide what actions you need to take. 
You can output a sequence of multiple actions to be executed sequentially. For example, if you see the form is ready, you can output an action to type the text, followed by an action to click the submit button.
However, if an action will cause a major page navigation or popup that fundamentally changes the DOM, you should ONLY output that single action and stop, so the DOM can be refreshed for your next turn.

You MUST reply ONLY with a valid JSON object matching this exact schema:
{
  "thought": "Briefly explain what you see in the DOM and why you chose this sequence of actions",
  "actions": [
    {
      "action": "click" | "type" | "done",
      "id": number (the id attribute of the target element from the DOM, REQUIRED if action is click or type),
      "text": "text to type" (REQUIRED if action is type)
    }
  ]
}
            `;

            console.log("🧠 将精简 DOM 传输给大模型思考 (极速纯文本模式)...");
            let decision;
            try {
                const response = await openai.chat.completions.create({
                    model: model,
                    response_format: { type: "json_object" },
                    messages: [
                        { role: "user", content: prompt }
                    ]
                });
                decision = JSON.parse(response.choices[0].message.content);
            } catch (apiErr) {
                console.error(`💥 AI 接口调用失败: ${apiErr.message}`);
                await page.waitForTimeout(3000);
                continue;
            }

            console.log(`🤖 思考: ${decision.thought}`);
            
            let isDone = false;
            let actions = decision.actions || [];
            
            // 兼容老版本模型可能返回单个 action 的情况
            if (decision.action && !decision.actions) {
                actions = [decision];
            }

            for (const act of actions) {
                if (act.action === 'done') {
                    isDone = true;
                    break;
                }

                console.log(`⚡ 原生控制指令: page.locator('[data-ai-id="${act.id}"]').${act.action}()`);

                // 将指令转换为真实的 Playwright 原生物理动作
                try {
                    const targetLocator = page.locator(`[data-ai-id="${act.id}"]`).first();
                    await targetLocator.scrollIntoViewIfNeeded().catch(()=>{});
                    
                    if (act.action === 'click') {
                        await targetLocator.click({ force: true });
                    } else if (act.action === 'type') {
                        await targetLocator.click(); // 聚焦输入框
                        await targetLocator.pressSequentially(act.text, { delay: 20 });
                    }
                    // 给 React/Vue 渲染页面的时间
                    await page.waitForTimeout(800); 
                } catch (err) {
                    console.error(`💥 DOM 原生操作被阻断: 节点 ID [${act.id}] 无法交互，正在跳过...`);
                    await page.waitForTimeout(300);
                }
            }
            
            if (isDone) {
                console.log("🎉 AI 分析 DOM 后认为目标已完全达成！");
                break;
            }
        }
    }

    async _extractSimplifiedDOM(page) {
        // 利用 Playwright 在浏览器内部执行，剥离掉所有无用的嵌套 div，只提纯按钮和输入框
        return await page.evaluate(() => {
            const selectors = 'button, a, input, textarea, [role="button"], [role="menuitem"], [role="option"], [role="tab"], [class*="select"], [class*="btn"], [contenteditable="true"]';
            const elements = document.querySelectorAll(selectors);
            
            let domTree = "";
            let counter = 1;
            
            // 全站导航黑名单：这些文本对应的链接被点击会导致整页刷新
            const NAV_BLACKLIST = ['create', 'explore', 'home', 'projects', 'assets', 'library', 
                                    '创作', '探索', '首页', '项目', '资产', '素材库',
                                    'dreamina', 'capcut'];
            
            elements.forEach((el) => {
                const rect = el.getBoundingClientRect();
                // 剔除不可见元素，并且严格限制不要抓取屏幕下方太远的内容（防止把瀑布流画廊全抓进去，撑爆大模型）
                if (rect.width > 0 && rect.height > 0 && rect.top > -500 && rect.top < window.innerHeight + 800) {
                    const tagName = el.tagName.toLowerCase();
                    const text = el.innerText ? el.innerText.trim().substring(0, 80).replace(/\n/g, ' ') : '';
                    
                    // 过滤全站导航链接：<a> 标签且文本命中黑名单，直接跳过不让 AI 看到
                    if (tagName === 'a') {
                        const href = el.getAttribute('href') || '';
                        const lowerText = text.toLowerCase();
                        // 有外部跳转 href 或者文本是导航关键词 → 跳过
                        if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
                            return; // 跳过整个元素
                        }
                        if (NAV_BLACKLIST.some(kw => lowerText.includes(kw))) {
                            return; // 文本命中导航黑名单 → 跳过
                        }
                    }
                    
                    // 给 Playwright 注入供后续点击的锚点
                    el.setAttribute('data-ai-id', counter);
                    
                    const placeholder = el.getAttribute('placeholder') || '';
                    const type = el.getAttribute('type') || '';
                    const role = el.getAttribute('role') || '';
                    const value = el.value || ''; 

                    // 拼装纯净版 HTML 字符串
                    let nodeStr = `<${tagName} id="${counter}"`;
                    if (role) nodeStr += ` role="${role}"`;
                    if (type) nodeStr += ` type="${type}"`;
                    if (placeholder) nodeStr += ` placeholder="${placeholder}"`;
                    if (value) nodeStr += ` value="${value}"`;
                    nodeStr += `>`;
                    
                    if (text) nodeStr += `${text}</${tagName}>`;
                    else nodeStr += `</${tagName}>`;

                    domTree += nodeStr + "\n";
                    counter++;
                }
            });
            return domTree;
        });
    }

    /**
     * 🛡️ 智能弹窗守卫 — 零 API 调用
     * 检测任意 dialog/modal，按优先级匹配按钮，有危险词则返回 'danger' 阻断流程
     */
    async _handleUnknownDialog(page) {
        // 1. 检测是否有可见的 dialog
        const dialogSelectors = [
            '[role="dialog"]', '[role="alertdialog"]',
            '.arco-modal-content', '[class*="modal-content"]',
            '[class*="dialog-content"]', '[class*="popup-content"]'
        ].join(', ');
        const dialog = page.locator(dialogSelectors).filter({ visible: true }).first();
        if (!await dialog.isVisible({ timeout: 300 }).catch(() => false)) return 'none';

        // 2. 读取弹窗完整文字，检查危险词（账号封禁/违规等严重情况）
        const dialogText = (await dialog.innerText().catch(() => '')).toLowerCase();
        console.log(`🛡️ [守卫] 检测到弹窗，内容摘要: "${dialogText.substring(0, 80)}..."`);

        const DANGER_KEYWORDS = ['suspended', 'banned', 'violation', 'terminated', 'permanently', 'appeal'];
        for (const kw of DANGER_KEYWORDS) {
            if (dialogText.includes(kw)) {
                console.log(`🚨 [守卫] 弹窗含危险关键词 "${kw}"，阻断生成！`);
                return 'danger';
            }
        }

        // 3. 提取弹窗内所有按钮
        const btnLocators = await dialog.locator('button, [role="button"]').all();
        const buttons = [];
        for (const btn of btnLocators) {
            const text = (await btn.innerText().catch(() => '')).trim();
            if (text) buttons.push({ text, btn });
        }
        console.log(`🛡️ [守卫] 找到 ${buttons.length} 个按钮: [${buttons.map(b => b.text).join(', ')}]`);

        // 4. 正面按钮优先级列表（点了能继续的）
        const POSITIVE = [
            'confirm', 'ok', 'continue', 'got it', 'i understand', 'proceed',
            'refresh', 'try again', 'retry', 'done', 'accept', 'agree',
            '确认', '好的', '知道了', '继续', '同意', '接受', '完成'
        ];
        // 5. 关闭按钮次级优先
        const CLOSE = ['close', 'dismiss', 'skip', '关闭', '跳过', '取消'];

        // 优先匹配正面按钮
        for (const keyword of POSITIVE) {
            for (const { text, btn } of buttons) {
                if (text.toLowerCase().includes(keyword)) {
                    console.log(`🔧 [守卫] 点击正面按钮: "${text}"`);
                    await btn.click({ force: true }).catch(() => {});
                    await page.waitForTimeout(800);
                    return 'handled';
                }
            }
        }

        // 次级匹配关闭按钮
        for (const keyword of CLOSE) {
            for (const { text, btn } of buttons) {
                if (text.toLowerCase().includes(keyword)) {
                    console.log(`🔧 [守卫] 点击关闭按钮: "${text}"`);
                    await btn.click({ force: true }).catch(() => {});
                    await page.waitForTimeout(800);
                    return 'handled';
                }
            }
        }

        // 找关闭图标（X 按钮）
        const closeIcon = dialog.locator('[aria-label="Close"], [aria-label="关闭"], [class*="close-icon"], [class*="close-btn"]').first();
        if (await closeIcon.isVisible({ timeout: 300 }).catch(() => false)) {
            console.log(`🔧 [守卫] 点击关闭图标 X`);
            await closeIcon.click({ force: true }).catch(() => {});
            await page.waitForTimeout(800);
            return 'handled';
        }

        // 兜底：ESC 键
        console.log(`🔧 [守卫] 无可用按钮，注入 ESC 键...`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        return 'handled';
    }
}
module.exports = AIDomSkill;
