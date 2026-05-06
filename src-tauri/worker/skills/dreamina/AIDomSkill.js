const { OpenAI } = require('openai');
const Skill = require('../../core/Skill');
const actionCache = require('../../core/ActionCache');

class AIDomSkill extends Skill {
    constructor() {
        super('AIDomSkill(纯文本 DOM 语义解析驾驶)');
    }

    // 随机延迟：在 [min, max] ms 之间随机，模拟人工节奏
    async _rand(page, min = 300, max = 800) {
        const ms = Math.floor(Math.random() * (max - min)) + min;
        await page.waitForTimeout(ms);
    }

    async execute(page, data) {
        const aiConfig = data.config.aiConfig;
        if (!aiConfig || !aiConfig.apiKey) {
            throw new Error('未配置 AI 语言大模型参数 (apiKey)，无法启动 AI 技能！');
        }

        // 存储配置供内部方法（如 _visionRescue）使用
        this._aiConfig = aiConfig;

        console.log(`\n========================================`);
        console.log(`🤖 [DOM-Agent] 极速纯文本模式已启动 | 模型: ${aiConfig.model || 'gpt-4o'}`);
        console.log(`========================================\n`);

        let baseUrl = aiConfig.baseURL || 'https://api.openai.com/v1';
        // 自动抹平路径差异，完美兼容 SDK
        baseUrl = baseUrl.replace(/\/chat\/completions\/?$/, '');

        const openai = new OpenAI({ apiKey: aiConfig.apiKey, baseURL: baseUrl });

        const shots = data.shots || [];
        for (let i = 0; i < shots.length; i++) {
             const shot = shots[i];
             const seq = shot.sequence || (i + 1);
             const slog = (...args) => console.log(`【分镜${seq}】`, ...args);

             slog(`🎯 开始执行...`);
             slog(`▶️ [极速生成链路] 开始物理操作`);

             const abortFlag = { banned: false };
             // bgLock: 阻止 bgWatcher 在关键 UI 操作期间抢焦点
             const bgLock = { skipCookie: false };
             const bgWatcher = setInterval(async () => {
                 const danger = await this._handleUnknownDialog(page).catch(() => 'none');
                 if (danger === 'danger' && !abortFlag.banned) {
                     abortFlag.banned = true;
                     slog(`🚨 [守卫] 检测到账号封禁弹窗，标记中止！`);
                 }
                 if (!bgLock.skipCookie) {
                     await this._handleCookieBanner(page).catch(() => {});
                 }
             }, 3000);

             try {
                 if (abortFlag.banned) {
                     slog(`🚨 账号已被守卫标记为封禁，跳过当前分镜`);
                     slog(`[STATUS:${shot.uuid}:failed]`);
                     throw new Error('account_banned');
                 }

                 // ⚠️ 登录后常残留弹窗（角色选择/QR码推广等），bgWatcher 要 3s 后才首次巡检
                 // → 物理操作前主动清扫，避免弹窗遮挡下拉选择
                 slog(`🔍 物理操作前清扫残留弹窗...`);
                 for (let sweep = 0; sweep < 3; sweep++) {
                     const swept = await this._handleUnknownDialog(page).catch(() => 'none');
                     await this._handleCookieBanner(page).catch(() => {});
                     if (swept === 'none') break;
                     slog(`  🔄 弹窗清扫第${sweep + 1}轮...`);
                     await page.waitForTimeout(400);
                 }

                 await this._fastPhysicalJump(page, seq);
                 const result = await this._fastPhysicalExecute(page, shot, data.config, seq, abortFlag, bgLock);

                 if (result === 'account_banned') {
                     slog(`❌ [致命错误] 账号已被风控限制 (unusual activity)！终止当前账号的全部任务。`);
                     slog(`[STATUS:${shot.uuid}:failed]`);
                     throw new Error('account_banned'); // 抛出错误以中止 Agent 后续技能和分镜
                 } else if (result === 'generation_failed') {
                     // 生成被风控/报错，跳过这个分镜，不重试
                     slog(`⚠️ [${shot.uuid}] 生成失败/被拒，已跳过。`);
                     slog(`[STATUS:${shot.uuid}:failed]`);
                     continue; // 提前进入下一次循环，不再执行下面的"等待队列"逻辑
                 } else if (!result) {
                     // 输入步骤失败，检查是否因封禁
                     if (abortFlag.banned) {
                         slog(`🚨 物理注入期间守卫检测到封禁，跳过 DOM Loop`);
                         slog(`[STATUS:${shot.uuid}:failed]`);
                         throw new Error('account_banned');
                     }
                     // 呼叫 AI DOM Loop 居底
                     slog(`⚠️ 物理注入遇到异常，正在呼叫大模型居底...`);
                     const targetDur = shot.duration || data.config.duration || '5s';
                     const objective = `这是一次视频生成任务，你需要完成：
1. 确保处于 AI Video 模式。2. 设置比例为 ${data.config.ratio || '16:9'}。3. 时长为 ${targetDur}。
4. 在核心输入区输入提示词: "${shot.prompt}"。5. 点击向上箭头生成按钮。最后返回 done。`;
                     const domSuccess = await this._runDOMLoop(page, openai, aiConfig.model, objective);
                     if (domSuccess) {
                         slog(`[STATUS:${shot.uuid}:success]`);
                     } else {
                         slog(`[STATUS:${shot.uuid}:failed]`);
                         slog(`⚠️ DOM Loop 未达成目标，跳过此分镜`);
                         continue;
                     }
                 } else {
                     // 成功
                     slog(`✅ [${shot.uuid}] 极速物理注入完毕！`);
                     slog(`[STATUS:${shot.uuid}:success]`);
                 }

                 // 动态校验任务进入后台队列
                 slog(`⏳ 等待任务进入后台队列...`);
                 await Promise.race([
                     page.waitForSelector('.generating, .progress, [class*="success"]', { timeout: 4000 }).catch(() => {}),
                     page.waitForTimeout(4000)
                 ]);
             } finally {
                 clearInterval(bgWatcher);
             }
        }
    }

    async _fastPhysicalExecute(page, shot, config, seq, abortFlag, bgLock) {
        const slog = (...args) => console.log(`【分镜${seq}】`, ...args);
        try {
            // 1. 设置视频比例
            const targetRatio = config.ratio || '16:9';
            // 放弃 exact: true，因为前面有个 SVG 图标，可能会带入隐形空格
            const hasTargetRatio = await page.getByText(targetRatio).filter({ visible: true }).first().isVisible({ timeout: 500 }).catch(() => false);
            if (!hasTargetRatio) {
                // ⚠️ bgWatcher 每 3s 触发一次 Cookie/弹窗处理，可能在选择中途抢焦点
                // → 在下拉操作前主动清一轮 + 加锁阻止 bgWatcher 中途抢焦点
                await this._handleCookieBanner(page).catch(() => {});
                await page.waitForTimeout(200);
                bgLock.skipCookie = true;
                try {
                slog(`👉 调整视频比例为: ${targetRatio}...`);
                // 用正则粗略匹配当前展示的比例
                const currentRatioBtn = page.getByText(/16:9|9:16|1:1|4:3|3:4|21:9/).filter({ visible: true }).first();
                if (await currentRatioBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
                    let ratioSelected = false;
                    for (let retry = 0; retry < 3 && !ratioSelected; retry++) {
                        if (retry > 0) slog(`  🔄 比例选择重试 ${retry}...`);
                        const btn = page.getByText(/16:9|9:16|1:1|4:3|3:4|21:9/).filter({ visible: true }).first();
                        await btn.click({ force: true }).catch(() => {});
                        
                        // 等下拉容器真正出现（不用 isVisible 拿 text，太早返回 true）
                        const containerAppeared = await page.waitForSelector(
                            '[role="listbox"]:visible, [role="menu"]:visible, [class*="dropdown"]:visible, [class*="select-dropdown"]:visible, [class*="popup"]:visible',
                            { timeout: 3000 }
                        ).then(() => true).catch(() => false);
                        if (!containerAppeared) {
                            slog(`  ⚠️ 比例下拉容器未出现，重试...`);
                            await page.waitForTimeout(500);
                            continue;
                        }
                        await page.waitForTimeout(300); // 等动画完成
                        
                        // 下拉菜单里的目标比例用 .last()（DOM 最后出现的）
                        const ratioOption = page.getByText(targetRatio).filter({ visible: true }).last();
                        const dropped = await ratioOption.isVisible({ timeout: 500 }).catch(() => false);
                        if (!dropped) {
                            slog(`  ⚠️ 比例下拉选项未出现，重试...`);
                            await page.waitForTimeout(500);
                            continue;
                        }
                        
                        await ratioOption.click({ force: true });
                        slog(`  ✅ 已选比例 ${targetRatio}`);
                        await page.waitForTimeout(800);
                        if (await page.getByText(targetRatio).filter({ visible: true }).first().isVisible({ timeout: 300 }).catch(() => false)) {
                            ratioSelected = true;
                            break;
                        }
                        slog(`  ⚠️ 比例选择后验证失败，进入下一轮重试`);
                        await page.waitForTimeout(500);
                    }
                    if (!ratioSelected && !await page.getByText(targetRatio).filter({ visible: true }).first().isVisible({ timeout: 500 }).catch(() => false)) {
                        slog(`  ⚠️ 比例调整失败，保持当前比例继续`);
                    } else if (ratioSelected) {
                        slog(`  ✅ 比例调整已确认: ${targetRatio}`);
                    }
                }
                } finally {
                    bgLock.skipCookie = false;
                }
            } else {
                slog(`👉 视频比例已经是 ${targetRatio}，无需调整。`);
            }

            // 2. 设置生成时长（优先使用分镜自带时长，其次用全局配置）
            const targetDuration = shot.duration || config.duration || '5s';
            const hasTargetDuration = await page.getByText(targetDuration).filter({ visible: true }).first().isVisible({ timeout: 500 }).catch(() => false);
            if (!hasTargetDuration) {
                // ⚠️ 同样：在下拉操作前主动清 Cookie + 加锁阻止 bgWatcher 中途抢焦点
                await this._handleCookieBanner(page).catch(() => {});
                await page.waitForTimeout(200);
                bgLock.skipCookie = true;
                try {
                slog(`👉 调整视频时长为: ${targetDuration}（${shot.duration ? '分镜指定' : '全局默认'}）...`);
                const currentDurationBtn = page.getByText(/3s|4s|5s|6s|10s|15s/).filter({ visible: true }).first();
                if (await currentDurationBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
                    // 重试最多3次：点击当前时长 → 等下拉容器出现 + 动画 → 点目标时长
                    let durationSelected = false;
                    for (let retry = 0; retry < 3 && !durationSelected; retry++) {
                        if (retry > 0) slog(`  🔄 时长选择重试 ${retry}...`);
                        // 每次重试前重新定位当前时长按钮（DOM 可能已变）
                        const btn = page.getByText(/3s|4s|5s|6s|10s|15s/).filter({ visible: true }).first();
                        await btn.click({ force: true }).catch(() => {});
                        
                        // ⚠️ 不能只用 getByText 的 isVisible — 文字可能已渲染但下拉容器动画未完
                        // 先等下拉容器真正出现（role="listbox"/role="menu" 是标准语义）
                        const containerAppeared = await page.waitForSelector(
                            '[role="listbox"]:visible, [role="menu"]:visible, [class*="dropdown"]:visible, [class*="select-dropdown"]:visible, [class*="popup"]:visible',
                            { timeout: 3000 }
                        ).then(() => true).catch(() => false);
                        if (!containerAppeared) {
                            slog(`  ⚠️ 下拉容器未出现，重试...`);
                            await page.waitForTimeout(500);
                            continue;
                        }
                        await page.waitForTimeout(300); // 等下拉动画完成
                        
                        // 现在找目标选项（同一个页面里会有多个 duration 文本，.last() 是下拉里的那个）
                        const dropdownOption = page.getByText(targetDuration).filter({ visible: true }).last();
                        const dropped = await dropdownOption.isVisible({ timeout: 500 }).catch(() => false);
                        if (!dropped) {
                            slog(`  ⚠️ 下拉选项未出现，重试...`);
                            await page.waitForTimeout(500);
                            continue;
                        }
                        
                        await dropdownOption.click({ force: true });
                        slog(`  ✅ 已选时长 ${targetDuration}`);
                        await page.waitForTimeout(800);
                        // 验证选择是否生效
                        if (await page.getByText(targetDuration).filter({ visible: true }).first().isVisible({ timeout: 300 }).catch(() => false)) {
                            durationSelected = true;
                            break;
                        }
                        slog(`  ⚠️ 选择后验证失败（可能被弹窗打断），进入下一轮重试`);
                        await page.waitForTimeout(500);
                    }
                    // 所有重试结束，最终验证
                    if (!durationSelected && !await page.getByText(targetDuration).filter({ visible: true }).first().isVisible({ timeout: 500 }).catch(() => false)) {
                        slog(`  ⚠️ 时长调整失败，保持当前时长继续`);
                    } else if (durationSelected) {
                        slog(`  ✅ 时长调整已确认: ${targetDuration}`);
                    }
                }
                } finally {
                    bgLock.skipCookie = false;
                }
            } else {
                slog(`👉 视频时长已经是 ${targetDuration}，无需调整。`);
            }

            // 3. 上传参考图（如果分镜里有的话）
            if (shot.imagePaths && shot.imagePaths.length > 0) {
                slog(`👉 正在上传 ${shot.imagePaths.length} 张参考图...`);
                try {
                    // 方案A（最可靠）：直接往隐藏的 input[type="file"] 里塞文件
                    // 前端框架的上传组件底层一定有一个隐藏的 <input type="file">，
                    // 我们绕过所有 UI 交互，直接用 Playwright 把文件路径注入进去！
                    const fileInput = page.locator('input[type="file"]').first();
                    await fileInput.setInputFiles(shot.imagePaths);
                    
                    // 等待图片上传完成并渲染缩略图
                    await page.waitForTimeout(3000);
                    slog(`✅ 参考图上传完毕！`);
                } catch (e) {
                    slog(`⚠️ 方案A失败，尝试方案B（点击上传区域触发文件选择器）...`);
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
                        slog(`✅ 参考图上传完毕（方案B）！`);
                    } catch (e2) {
                        slog(`⚠️ 参考图上传全部失败，跳过继续:`, e2.message);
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
                // ---- @mention 前置弹窗清扫 ----
                // 参考图上传可能触发教程弹窗，守卫 3 秒间隔可能导致弹窗在
                // @mention 关键窗口期仍存在 → 强制点穿误导 → 打断流程。
                // 这里做一次主动清扫，不求 100% 但要降低风险。
                for (let sweep = 0; sweep < 2; sweep++) {
                    const swept = await this._handleUnknownDialog(page).catch(() => 'none');
                    if (swept === 'none') break;
                    await page.waitForTimeout(400);
                }
                slog(`👉 正在插入 ${charCount} 个角色 @mention 引用...`);
                // 防止页面下漂：强制滚回顶部
                await page.evaluate(() => window.scrollTo(0, 0));
                await page.waitForTimeout(300);
                
                // 用 focus() 而不是 click() 避免焦点跳转导致编辑器失焦
                const editor = page.locator('[contenteditable="true"]').filter({ visible: true }).last();
                await editor.focus();
                await page.waitForTimeout(300);
                
                // 记录 @mention 前已有的标签数（用于验证增量）
                const mentionTags = page.locator('.react-renderer.node-reference-mention-tag, [class*="mention-tag"], [data-type="reference-mention"]');
                let prevTagCount = await mentionTags.count().catch(() => 0);
                
                for (let ci = 0; ci < charCount; ci++) {
                    const charName = shot.characters[ci];
                    if (!charName || !charName.trim()) continue;
                    
                    slog(`  📌 @mention 第${ci + 1}张图 → ${charName}`);
                    
                    // 确保每次循环开始时编辑器都有焦点
                    await editor.focus();
                    await page.waitForTimeout(200);
                    
                    // ---- @mention 核心流程（支持一次重试） ----
                    let mentionOk = false;
                    for (let attempt = 0; attempt < 2 && !mentionOk; attempt++) {
                        if (attempt > 0) {
                            slog(`    🔄 @mention 重试 (清理编辑器后重来)...`);
                            // 清理当前输入：全选 + 退格
                            await page.keyboard.press('Control+a');
                            await page.keyboard.press('Backspace');
                            await page.waitForTimeout(300);
                            // 再次清扫弹窗
                            await this._handleUnknownDialog(page).catch(() => 'none');
                            await page.waitForTimeout(300);
                            await editor.focus();
                            await page.waitForTimeout(200);
                        }
                        
                        // 1. 输入 @
                        await editor.pressSequentially('@');
                        
                        // 2. 等待下拉菜单真正出现（最多 4s，每 400ms 检查一次）
                        slog(`    ⏳ 等待下拉菜单弹出...`);
                        let dropdownReady = false;
                        for (let d = 0; d < 10; d++) {
                            await page.waitForTimeout(400);
                            // 下拉菜单通常以 role="listbox" 或 role="menu" 形式出现
                            const dd = page.locator('[role="listbox"]:visible, [role="menu"]:visible, [class*="dropdown"]:visible, [class*="select-dropdown"]:visible').first();
                            if (await dd.isVisible({ timeout: 200 }).catch(() => false)) {
                                dropdownReady = true;
                                break;
                            }
                        }
                        if (!dropdownReady) {
                            slog(`    ⚠️ 下拉菜单未出现，尝试弹窗清扫...`);
                            await this._handleUnknownDialog(page).catch(() => 'none');
                            // 不清除 @，等重试循环处理
                            continue;  // 进入下一次 attempt
                        }
                        
                        // 3. 键盘导航到目标参考图
                        for (let arrow = 0; arrow < ci; arrow++) {
                            await page.keyboard.press('ArrowDown');
                            await page.waitForTimeout(150);
                        }
                        
                        // 4. Enter 确认
                        await page.keyboard.press('Enter');
                        await page.waitForTimeout(600);
                        
                        // 5. 验证标签数是否增加
                        const nowCount = await mentionTags.count().catch(() => 0);
                        if (nowCount > prevTagCount) {
                            mentionOk = true;
                            prevTagCount = nowCount;
                        } else {
                            slog(`    ⚠️ Enter 后标签未增加 (${prevTagCount}→${nowCount})，可能被弹窗拦截`);
                        }
                    }
                    
                    if (!mentionOk) {
                        slog(`    ❌ @mention 第${ci + 1}张图失败，跳过`);
                        continue;
                    }
                    
                    slog(`    ✅ 已选中第${ci + 1}个参考图`);
                    
                    // 6. 输入角色名称标注
                    await page.keyboard.type(`为${charName} `, { delay: 50 });
                    await page.waitForTimeout(200);
                }
                slog(`✅ 所有角色 @mention 引用插入完毕！`);
                
                // 最终验证
                const finalTagCount = await mentionTags.count().catch(() => 0);
                const insertedTags = finalTagCount - (prevTagCount > 0 ? prevTagCount - 1 : 0);
                slog(`  📊 编辑器内检测到 ${finalTagCount} 个 @mention 标签`);
                if (finalTagCount === 0 || insertedTags < charCount) {
                    slog(`  ⚠️ @mention 标签未完全成功 (${insertedTags}/${charCount})，将带现有引用继续...`);
                }
                
                // @mention 完毕后额外等待，确保编辑器状态稳定
                await page.waitForTimeout(500);
            }

            // 5. 注入提示词（追加在 @mention 之后）
            slog(`👉 注入画面提示词...`);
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
            
            slog(`  📝 提示词长度: ${safePrompt.length} 字符`);
            slog(`  📝 前30字: "${safePrompt.substring(0, 30)}..."`);
            
            if (safePrompt.length === 0) {
                slog(`  ❌ 提示词为空！跳过输入！`);
                return false;
            }
            
            await promptEditor.pressSequentially(safePrompt, { delay: 50 });
            slog(`  ✅ 提示词输入完毕！`);
            await page.waitForTimeout(500);

            // 6. 点击向上箭头按钮提交（不要回车，避免中文输入法残留在编辑器里干扰）
            slog(`👉 点击提交按钮生成...`);
            // 多选择器降级定位提交按钮（Dreamina 的生成按钮通常是右下角向上箭头图标）
            const submitSelectors = [
                'button[class*="submit"]', 'button[class*="send"]', 'button[class*="generate"]',
                'button[aria-label*="submit" i]', 'button[aria-label*="send" i]', 'button[aria-label*="generate" i]',
                'div[role="button"][class*="submit"]', 'div[role="button"][class*="send"]',
                // 兜底：找到编辑器所在的容器，再定位里面的图标按钮
            ];
            let submitted = false;
            for (const sel of submitSelectors) {
                const btn = page.locator(sel).filter({ visible: true }).last();
                if (await btn.isVisible({ timeout: 300 }).catch(() => false)) {
                    await btn.click({ force: true }).catch(() => {});
                    slog(`✅ 已点击提交按钮 (${sel})`);
                    submitted = true;
                    break;
                }
            }
            // 降级方案1：找输入区附近的含 svg 的 button（向上箭头就在输入框旁边）
            if (!submitted) {
                // 策略：先定位编辑器 contenteditable，再在它附近的父容器里找 button:has(svg)
                const editorArea = page.locator('[contenteditable="true"]').filter({ visible: true }).last();
                // 向上走 3 层父级找到工具栏容器，再在里面找含 svg 的按钮
                const nearbySubmitBtn = editorArea.locator('..').locator('..').locator('..')
                    .locator('button:has(svg)').filter({ visible: true }).last();
                if (await nearbySubmitBtn.isVisible({ timeout: 300 }).catch(() => false)) {
                    await nearbySubmitBtn.click({ force: true }).catch(() => {});
                    slog(`✅ 已点击编辑器附近的 SVG 按钮提交`);
                    submitted = true;
                }
            }
            // 降级方案1b：上面的父级路线不靠谱时，全页盲找但排除危险按钮
            if (!submitted) {
                const allSvgBtns = page.locator('button:has(svg)').filter({ visible: true });
                const count = await allSvgBtns.count().catch(() => 0);
                // 从后往前找（提交按钮通常是页面右下方最后一个 svg 按钮）
                for (let i = count - 1; i >= 0 && i >= count - 3; i--) {
                    const btn = allSvgBtns.nth(i);
                    const text = (await btn.innerText().catch(() => '')).toLowerCase();
                    // 排除明显的非提交按钮
                    if (/close|delete|remove|cancel|设置|关闭|删除/.test(text)) continue;
                    await btn.click({ force: true }).catch(() => {});
                    slog(`✅ 已点击 SVG 按钮 #${i} 提交 (排除危险词后)`);
                    submitted = true;
                    break;
                }
            }
            // 降级方案2：实在找不到按钮，最后才回车
            if (!submitted) {
                slog(`⚠️ 找不到提交按钮，降级按回车...`);
                await page.keyboard.press('Enter');
                slog(`✅ 回车已按下`);
            }

            // 立即检测"Before you continue"版权确认弹窗（上传内容后首次生成会出现）
            await page.waitForTimeout(1500);
            const confirmDialog = page.getByText('Before you continue').first();
            let confirmAttempts = 0;
            while (await confirmDialog.isVisible({ timeout: 1500 }).catch(() => false) && confirmAttempts < 3) {
                slog(`⚠️ 检测到版权确认弹窗 "Before you continue"，正在点击 Confirm... (尝试 ${confirmAttempts + 1})`);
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
                 slog(`🚨 Confirm 弹窗顽固不化，尝试盲敲回车...`);
                 await page.keyboard.press('Enter');
                 await page.waitForTimeout(1000);
            }
            slog(`✅ Confirm 流程结束，继续生成！`);

            // 智能等待生成（替代硬等 120 秒）：每 10 秒巡检一次异常状态
            slog(`⏳ 开始智能等待生成（最多 120 秒）...`);
            const waitStart = Date.now();
            const maxWait = 120000;
            let generationFailed = false;

            while (Date.now() - waitStart < maxWait) {
                await page.waitForTimeout(10000);

                // 守卫标记检测（bgWatcher 异步发现的封禁弹窗）
                if (abortFlag.banned) {
                    slog(`🚨 守卫已标记账号封禁，中止等待！`);
                    return 'account_banned';
                }

                // 阳性检测：生成是否已完成？
                const doneIndicators = [
                    page.getByText('Regenerate').first(),
                    page.getByText('Download').first(),
                    page.locator('video, [class*="player"], [class*="preview"]').first(),
                    page.locator('[class*="success"], [class*="completed"]').first(),
                ];
                for (const indicator of doneIndicators) {
                    if (await indicator.isVisible({ timeout: 300 }).catch(() => false)) {
                        slog(`✅ 检测到生成完成标志，提前结束等待！`);
                        return true;
                    }
                }

                // 检测"Something went wrong"报错弹窗
                const somethingWrong = page.getByText('Something went wrong').first();
                if (await somethingWrong.isVisible({ timeout: 500 }).catch(() => false)) {
                    slog(`🔄 检测到 "Something went wrong" 弹窗，点击 Refresh 刷新...`);
                    const refreshBtn = page.getByRole('button', { name: 'Refresh', exact: true }).first();
                    if (await refreshBtn.isVisible({ timeout: 500 }).catch(() => false)) {
                        await refreshBtn.click({ force: true }).catch(() => {});
                    } else {
                        await page.getByText('Refresh').last().click({ force: true }).catch(() => {});
                    }
                    await page.waitForTimeout(5000);
                    slog(`🔄 页面已刷新，重新跳转至生成页面...`);
                    generationFailed = true;
                    break;
                }

                // 检测"unusual activity"账号风控报错（出现在历史记录中）
                const unusualActivity = page.getByText('unusual activity').first();
                if (await unusualActivity.isVisible({ timeout: 500 }).catch(() => false)) {
                    slog(`🚨 检测到账号异常活动报错（unusual activity），账号已被风控限制！`);
                    return 'account_banned';
                }

                // ✅ bgWatcher 已在后台每 3 秒处理未知弹窗，这里只负责已知错误列表
                slog(`⏳ 生成中... 已等待 ${Math.round((Date.now() - waitStart) / 1000)}s`);
            }

            if (generationFailed) {
                slog(`⚠️ 本分镜生成遇到错误，已中止等待。`);
                return 'generation_failed'; // 区分于输入失败（false），让上层能正确路由
            }

            slog(`✅ 停留结束，准备进入下一分镜`);

            return true;
        } catch (e) {
            slog(`💥 物理注入中途失败，可能是 UI 变动:`, e);
            return false;
        }
    }

    async _fastPhysicalJump(page) {
        console.log(`\n▶️ [物理极速跳过] 正在盲点越过模式选择屏障...`);
        try {
            // 强行把滚动条拉回最顶部！防止刚才关弹窗时焦点错乱导致的页面意外滚动
            await page.evaluate(() => window.scrollTo(0, 0)).catch(()=>{});
            await page.waitForTimeout(300);

            // 判断是否已经在生成页面（任意比例文本可见说明已过模式选择）
            const hasRatio = await page.getByText(/16:9|9:16|1:1|4:3|3:4|21:9/).first().isVisible({ timeout: 500 }).catch(() => false);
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
        } catch (e) {
            console.log(`⚠️ [物理极速跳过] 模式切换遇到异常（页面可能已就绪）:`, e.message);
        }
    }

    async _runDOMLoop(page, openai, model, objective) {
        // --- 动作缓存：先查缓存，命中则直接回放 ---
        const pageUrl = page.url();
        if (!actionCache.isExpired(pageUrl)) {
          const replayed = await actionCache.replay(page, pageUrl);
          if (replayed) {
            console.log("🎉 缓存回放成功，跳过 AI 推理！");
            return true;
          }
        }

        let maxSteps = 8;
        let step = 0;
        let consecutiveFails = 0;
        let achieved = false;  // 是否成功达成目标
        const allActions = []; // 收集本次成功执行的动作，用于缓存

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
                consecutiveFails++;
                continue;
            }

            console.log(`🤖 思考: ${decision.thought}`);
            
            let isDone = false;
            let actions = decision.actions || [];
            
            // 兼容老版本模型可能返回单个 action 的情况
            if (decision.action && !decision.actions) {
                actions = [decision];
            }

            // --- 连续失败时，视觉模型救场 ---
            if (consecutiveFails >= 2) {
              console.log(`🆘 [混合驱动] DOM 连续 ${consecutiveFails} 次失败，启动视觉模型救场...`);
              const rescued = await this._visionRescue(page, openai, model);
              if (rescued) {
                consecutiveFails = 0;
                continue; // 执行了救场动作，下一轮用新截图继续
              }
              console.log(`⚠️ 视觉救场也未成功，继续 DOM 尝试...`);
            }

            let stepFails = 0;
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
                        allActions.push({ action: 'click', selector: `[data-ai-id="${act.id}"]` });
                    } else if (act.action === 'type') {
                        await targetLocator.click({ force: true }); // 聚焦输入框
                        await targetLocator.pressSequentially(act.text, { delay: 20 });
                        allActions.push({ action: 'type', selector: `[data-ai-id="${act.id}"]`, text: act.text });
                    }
                    // 给 React/Vue 渲染页面的时间
                    await page.waitForTimeout(800); 
                    consecutiveFails = 0;
                } catch (err) {
                    console.error(`💥 DOM 原生操作被阻断: 节点 ID [${act.id}] 无法交互，正在跳过...`);
                    await page.waitForTimeout(300);
                    stepFails++;
                }
            }
            
            if (stepFails > 0) consecutiveFails++;
            if (consecutiveFails >= 2) {
              console.log(`🆘 [混合驱动] DOM 执行连续失败，启动视觉救场...`);
              const rescued = await this._visionRescue(page, openai, model);
              if (rescued) {
                consecutiveFails = 0;
                continue;
              }
            }
            
            if (isDone) {
                console.log("🎉 AI 分析 DOM 后认为目标已完全达成！");
                achieved = true;
                // 仅在所有动作全部成功时缓存（stepFails > 0 说明有动作被跳过，缓存的序列不完整）
                if (allActions.length > 0 && stepFails === 0) {
                  actionCache.set(pageUrl, allActions);
                  console.log(`  💾 [缓存] 已保存 ${allActions.length} 个动作，下次同页面直接回放`);
                } else if (stepFails > 0) {
                  console.log(`  ⚠️ [缓存] 本序列有 ${stepFails} 个动作失败，不缓存避免污染`);
                }
                break;
            }
        }
        if (!achieved) {
            console.log(`⚠️ DOM Loop 在 ${maxSteps} 步内未达成目标，可能失败`);
        }
        return achieved;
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
     * 🆘 视觉救场：DOM 失败时截一张压缩图，让视觉模型看一眼，返回一个动作并执行
     * @returns true 如果成功执行了救场动作
     */
    async _visionRescue(page, openai, model) {
      try {
        // 视觉模型降级：visionModel 优先，不填则用主模型
        const visionModel = (this._aiConfig && this._aiConfig.visionModel) || model;
        // 1. 标记可交互元素（极简版：只用红框+编号）
        await page.evaluate(() => {
          const selectors = 'button, a, input, textarea, [role="button"], [role="menuitem"], [role="option"], [role="tab"], [role="combobox"], [contenteditable="true"]';
          const els = document.querySelectorAll(selectors);
          let counter = 1;
          els.forEach(el => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 2 || rect.height <= 2 || rect.top < -100 || rect.top > window.innerHeight + 100) return;
            el.setAttribute('data-ai-mark-id', counter);
            const label = document.createElement('div');
            label.className = 'ai-vision-rescue-label';
            Object.assign(label.style, {
              position: 'fixed', left: rect.left + 'px', top: rect.top + 'px',
              background: '#FF0000', color: '#FFF', fontSize: '10px', fontWeight: '900',
              zIndex: '2147483647', padding: '1px 3px', pointerEvents: 'none',
              fontFamily: 'monospace', lineHeight: '1.2'
            });
            label.innerText = String(counter);
            document.body.appendChild(label);
            const box = document.createElement('div');
            box.className = 'ai-vision-rescue-box';
            Object.assign(box.style, {
              position: 'fixed', left: rect.left + 'px', top: rect.top + 'px',
              width: rect.width + 'px', height: rect.height + 'px',
              border: '1.5px solid rgba(255,0,0,0.8)', zIndex: '2147483646',
              pointerEvents: 'none', boxSizing: 'border-box'
            });
            document.body.appendChild(box);
            counter++;
          });
        });
        await page.waitForTimeout(300);

        // 2. 极限压缩截图
        const buffer = await page.screenshot({ type: 'jpeg', quality: 30, scale: 'css' });

        // 3. 清理标注
        await page.evaluate(() => {
          document.querySelectorAll('.ai-vision-rescue-label, .ai-vision-rescue-box').forEach(e => e.remove());
        });

        // 4. 调用视觉模型（detail: 'low' 仅 85 tokens，模型可降级）
        const response = await openai.chat.completions.create({
          model: visionModel,
          response_format: { type: 'json_object' },
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: 'You see a webpage screenshot with red-boxed elements numbered [1], [2], etc. Choose ONE action to unblock the situation. Reply JSON: {"action":"click"|"type"|"press_esc"|"none", "elementId": number, "text": "optional", "reason": "why"}' },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${buffer.toString('base64')}`, detail: 'low' } }
            ]
          }]
        });

        const decision = JSON.parse(response.choices[0].message.content);
        console.log(`  🆘 [视觉救场] ${decision.reason || '无说明'} → action=${decision.action} id=${decision.elementId || 'N/A'}`);

        // 5. 执行救场动作
        if (decision.action === 'click' && decision.elementId) {
          const el = page.locator(`[data-ai-mark-id="${decision.elementId}"]`).first();
          await el.scrollIntoViewIfNeeded().catch(() => {});
          await el.click({ force: true });
          await page.waitForTimeout(1000);
          return true;
        }
        if (decision.action === 'type' && decision.elementId && decision.text) {
          const el = page.locator(`[data-ai-mark-id="${decision.elementId}"]`).first();
          await el.scrollIntoViewIfNeeded().catch(() => {});
          await el.click();
          await el.pressSequentially(decision.text, { delay: 30 });
          await page.waitForTimeout(800);
          return true;
        }
        if (decision.action === 'press_esc') {
          await page.keyboard.press('Escape');
          await page.waitForTimeout(500);
          return true;
        }
        return false;
      } catch (err) {
        console.log(`  🆘 视觉救场失败: ${err.message}`);
        return false;
      }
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

        // ---- 特殊弹窗：参考图使用教程 "reference use to mention..." ----
        // 上传参考图后 Dreamina 会弹出教程提示。此弹窗的 X 按钮用 force:true
        // 关闭时可能穿透到背后元素，误触参考图缩略图 → 打开图片预览弹窗 → 打断 @mention。
        // 策略：直接用 ESC 安全关闭，避免任何 DOM 点击。
        if (dialogText.includes('reference') && (dialogText.includes('mention') || dialogText.includes('@image'))) {
            console.log(`🛡️ [守卫] 检测到参考图教程弹窗，ESC 安全关闭...`);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(800);
            // 二次确认：如果弹窗还在，再按一次 ESC
            if (await dialog.isVisible({ timeout: 300 }).catch(() => false)) {
                await page.keyboard.press('Escape');
                await page.waitForTimeout(500);
            }
            return 'handled';
        }

        // ---- 特殊弹窗：图片预览/详情弹窗（误触参考图缩略图触发） ----
        // 常见特征：包含 Use prompt / Remix / Download / Share / Report 等按钮
        // 使用 ESC 安全关闭，不做任何 DOM 点击以免递归触发新的弹窗
        const imgPopupKeywords = ['use prompt', 'remix', 'download\nshare', 'download', 'share', 'report'];
        const matchImgPopup = imgPopupKeywords.filter(kw => dialogText.includes(kw));
        if (matchImgPopup.length >= 2) {
            console.log(`🛡️ [守卫] 检测到图片预览弹窗 (关键词: ${matchImgPopup.join(', ')})，ESC 关闭...`);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(800);
            return 'handled';
        }

        // ---- 特殊弹窗：角色选择 "What role best describes you?" ----
        // 策略：直接点 X 关闭，不绑定任何角色 → 更干净、无副作用
        if (dialogText.includes('what role') || dialogText.includes('role best describes')) {
            console.log(`🛡️ [守卫] 检测到角色选择弹窗，尝试 X 关闭...`);
            // 3 层降级找 X 关闭按钮
            const xSelectors = [
                'svg[class*="close"]', '[class*="close-icon"]', '[class*="close-btn"]',
                '[aria-label="Close"]', '[aria-label="关闭"]',
                'button:has(svg)',  // 弹窗右上角的图标按钮通常是 button > svg
            ];
            for (const sel of xSelectors) {
                const xBtn = dialog.locator(sel).first();
                if (await xBtn.isVisible({ timeout: 200 }).catch(() => false)) {
                    await xBtn.click({ force: true }).catch(() => {});
                    console.log(`  ✅ 已点 X 关闭角色弹窗 (${sel})`);
                    await page.waitForTimeout(800);
                    return 'handled';
                }
            }
            // 降级：找不到 X 就硬按 ESC
            console.log(`  ⚠️ 找不到 X 按钮，按 ESC 关闭`);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(800);
            return 'handled';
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
        // 关键：force:true 可能穿透弹窗误点到背后元素（如参考图缩略图）→ 打开图片预览弹窗 → 打断 @mention
        // 改用普通 click，失败则 ESC 安全关闭
        const closeIcon = dialog.locator('svg[class*="close"], [aria-label="Close"], [aria-label="关闭"], [class*="close-icon"], [class*="close-btn"]').first();
        let xClicked = false;
        if (await closeIcon.isVisible({ timeout: 300 }).catch(() => false)) {
            console.log(`🔧 [守卫] 点击关闭图标 X`);
            xClicked = await closeIcon.click().then(() => true).catch(() => false);
            if (xClicked) {
                await page.waitForTimeout(800);
                return 'handled';
            }
        }
        // X 不可见或点击失败 → ESC 兜底（比 force:true 安全，不会穿透到背后元素）
        console.log(`🔧 [守卫] X 关闭${xClicked ? '' : '不可用，'}使用 ESC 键关闭弹窗`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        return 'handled';
    }

    /**
     * 🍪 Cookie 同意横幅处理 — 零 API 调用
     * 增强版：覆盖 iframe、Accept All/Decline 变体、多层降级
     */
    async _handleCookieBanner(page) {
        try {
            // 第1层：主页面 button 文本匹配
            const cookieTexts = ['accept all', 'accept cookies', 'accept', 'agree', 'allow all', 'i accept', '同意', '接受', '允许', 'got it', 'ok', 'continue'];
            for (const kw of cookieTexts) {
                const btn = page.locator('button, [role="button"], a[href="#"]')
                    .filter({ hasText: new RegExp(kw, 'i') })
                    .first();
                if (await btn.isVisible({ timeout: 300 }).catch(() => false)) {
                    await btn.click({ force: true }).catch(() => {});
                    console.log(`  🍪 Cookie 弹窗已处理: "${kw}"`);
                    await page.waitForTimeout(500);
                    return;
                }
            }
            // 第2层：iframe 内查找（GDPR 平台常用 iframe 加载 Consent 弹窗）
            const frames = page.frames();
            for (const frame of frames) {
                if (frame === page.mainFrame()) continue;
                for (const kw of cookieTexts) {
                    try {
                        const btn = frame.locator('button, [role="button"]')
                            .filter({ hasText: new RegExp(kw, 'i') })
                            .first();
                        if (await btn.isVisible({ timeout: 200 }).catch(() => false)) {
                            await btn.click({ force: true }).catch(() => {});
                            console.log(`  🍪 iframe Cookie 弹窗已处理: "${kw}"`);
                            await page.waitForTimeout(500);
                            return;
                        }
                    } catch (_) {}
                }
            }
            // 第3层：通用遮罩层关闭（Esc 或点击 body 关闭）
            const overlaySelectors = [
                '[id*="cookie" i]', '[class*="cookie" i]', '[id*="consent" i]', '[class*="consent" i]',
                '[aria-label*="cookie" i]', '[aria-label*="consent" i]', '[id*="gdpr" i]', '[class*="gdpr" i]'
            ];
            for (const sel of overlaySelectors) {
                const overlay = page.locator(sel).first();
                if (await overlay.isVisible({ timeout: 200 }).catch(() => false)) {
                    // 先尝试在 overlay 内找 accept 按钮
                    for (const kw of cookieTexts) {
                        const innerBtn = overlay.locator('button, [role="button"]')
                            .filter({ hasText: new RegExp(kw, 'i') })
                            .first();
                        if (await innerBtn.isVisible({ timeout: 150 }).catch(() => false)) {
                            await innerBtn.click({ force: true }).catch(() => {});
                            console.log(`  🍪 Overlay Cookie 已处理: "${sel}" → "${kw}"`);
                            await page.waitForTimeout(500);
                            return;
                        }
                    }
                    // 没有找到 accept 按钮则按 Esc
                    await page.keyboard.press('Escape').catch(() => {});
                    console.log(`  🍪 Overlay Cookie 已通过 Esc 关闭: "${sel}"`);
                    await page.waitForTimeout(300);
                    return;
                }
            }
        } catch (_) {
            // Cookie 横幅处理是尽力而为，失败不阻塞
        }
    }
}
module.exports = AIDomSkill;
