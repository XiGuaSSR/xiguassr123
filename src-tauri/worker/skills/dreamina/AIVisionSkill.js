const { OpenAI } = require('openai');
const Skill = require('../../core/Skill');

/**
 * AIVisionSkill V2 - 生产级视觉 Agent
 *
 * 三大核心升级：
 * 1. 多轮对话记忆：AI 知道自己每一步做了什么，不再"失忆"
 * 2. 扩展工具集：scroll / press_key / wait / upload_file 全覆盖
 * 3. 反思机制：连续两步截图无变化时，AI 主动换策略
 */
class AIVisionSkill extends Skill {
    constructor() {
        super('AIVisionSkill(视觉Agent V2 · 多轮记忆)');
    }

    async execute(page, data) {
        const aiConfig = data.config.aiConfig;
        if (!aiConfig || !aiConfig.apiKey) {
            throw new Error('未配置 AI 大模型参数 (apiKey)，无法启动视觉 Agent！');
        }

        let baseUrl = aiConfig.baseURL || 'https://api.openai.com/v1';
        baseUrl = baseUrl.replace(/\/chat\/completions\/?$/, '');

        const openai = new OpenAI({ apiKey: aiConfig.apiKey, baseURL: baseUrl });

        console.log(`\n========================================`);
        console.log(`🤖 [V-Agent V2] 多轮记忆视觉驾驶已启动 | 模型: ${aiConfig.model || 'gpt-4o'}`);
        console.log(`========================================\n`);

        const shots = data.shots || [];
        for (let i = 0; i < shots.length; i++) {
            const shot = shots[i];

            const objective = `
你在操作一个叫做 Dreamina 的 AI 视频生成工具，需要完成第 ${i + 1} 个分镜的视频生成。
具体步骤：
1. 确保当前模式是 "AI Video"（如果不是，切换过去）。
2. 设置视频比例为 ${data.config.ratio || '16:9'}。
3. 设置视频时长为 ${shot.duration || data.config.duration || '5s'}。
4. 在输入框中输入提示词（禁止换行）: "${shot.prompt.replace(/[\r\n]+/g, ' ').substring(0, 200)}"
5. 点击"生成"或"Generate"按钮提交。
6. 看到生成进度条或成功提示后，输出 done。

⚠️ 重要规则：
- 遇到任何弹窗/广告/引导，先关掉再继续主任务。
- 如果某步失败了，换一种方法，不要重复同样操作超过 2 次。
- 看到登录页面，直接输出 done（系统会处理登录）。
            `.trim();

            console.log(`\n🎯 [V-Agent] 接受第 ${i + 1}/${shots.length} 个分镜任务...`);
            // 视觉模型降级：visionModel 优先，不填则用主模型
            const visionModel = aiConfig.visionModel || aiConfig.model || 'gpt-4o';
            await this._runVisionLoop(page, openai, visionModel, objective, shot);

            // 发出结构化状态日志，供前端解析更新分镜卡片颜色
            console.log(`[STATUS:${shot.uuid || shot.id}:success]`);
            console.log(`\n⏳ [V-Agent] 分镜 ${i + 1} 已提交，等待生成完成（120秒）...`);
            await page.waitForTimeout(120000);
            console.log(`✅ [V-Agent] 分镜 ${i + 1} 等待完毕，进入下一个...`);
        }
    }

    async _runVisionLoop(page, openai, model, objective, shot) {
        const maxSteps = 15;
        const conversationHistory = []; // ← 核心：多轮对话记忆
        let lastFingerprint = '';
        let sameScreenCount = 0;

        const systemPrompt = `You are an expert browser automation agent. Your objective: "${objective}"

All interactive elements are marked with red boxes and numeric IDs like [12].
You execute ONE action per turn and receive an updated screenshot after each action.

Reply ONLY with valid JSON:
{
  "thought": "What you see and why you chose this action",
  "action": "click" | "type" | "scroll_down" | "scroll_up" | "press_key" | "wait" | "done",
  "elementId": <number, required for click/type>,
  "text": "<string, required for type>",
  "key": "<string, required for press_key, e.g. Escape Enter Tab ArrowDown>",
  "reason_done": "<string, required for done>"
}

Tool descriptions:
- click: Click element by its red-box ID
- type: Click element and type text (use pressSequentially)
- scroll_down / scroll_up: Scroll the page 400px
- press_key: Press a keyboard key
- wait: Wait 2s for animations to finish
- done: Task complete or unrecoverable error`;

        for (let step = 1; step <= maxSteps; step++) {
            console.log(`\n👀 [Step ${step}/${maxSteps}] 获取页面快照...`);

            // 1. 标注可交互元素
            await this._markInteractiveElements(page);
            await page.waitForTimeout(400);

            // 2. 极限压缩截图：低质量 + CSS像素（非设备像素，在高DPI屏减半分辨率）
            const buffer = await page.screenshot({ type: 'jpeg', quality: 40, scale: 'css' });
            const base64Image = buffer.toString('base64');

            // 3. 立即清理标注（不影响后续交互）
            await this._cleanupMarks(page);

            // 4. 反思机制：屏幕指纹对比
            const fingerprint = base64Image.substring(0, 300);
            if (fingerprint === lastFingerprint) {
                sameScreenCount++;
                if (sameScreenCount >= 2) {
                    console.log(`⚠️ [反思] 连续 ${sameScreenCount} 步屏幕无变化，注入反思提示...`);
                }
            } else {
                sameScreenCount = 0;
            }
            lastFingerprint = fingerprint;

            // 5. 构建本轮用户消息
            const userContent = [];

            if (sameScreenCount >= 2) {
                userContent.push({
                    type: 'text',
                    text: `⚠️ 警告：屏幕已连续 ${sameScreenCount} 步无变化，你之前的操作可能没有生效。请仔细重新分析截图，尝试完全不同的方法。`
                });
            }

            userContent.push({
                type: 'text',
                text: step === 1
                    ? `Step ${step}: 这是当前页面状态，请决定第一个操作。`
                    : `Step ${step}: 这是执行上一步后的最新页面状态，请继续推进目标。`
            });

            userContent.push({
                type: 'image_url',
                image_url: { url: `data:image/jpeg;base64,${base64Image}`, detail: 'low' }
            });

            // 6. 追加到对话历史
            conversationHistory.push({ role: 'user', content: userContent });

            // 7. 构造发送给模型的纯净历史：只保留最新一轮截图，旧轮次剥离 image_url 仅留文本
            const cleanHistory = conversationHistory.map((msg, idx) => {
              if (msg.role !== 'user') return msg;
              const isLastUser = idx === conversationHistory.length - 1;
              if (isLastUser) return msg; // 最后一轮保留完整 content（含截图）
              // 旧轮次：过滤掉 image_url，只留文本内容
              const textOnly = Array.isArray(msg.content)
                ? msg.content.filter(c => c.type === 'text')
                : msg.content;
              return { role: 'user', content: textOnly };
            });

            const trimmedHistory = cleanHistory.length > 8
                ? cleanHistory.slice(-8)
                : cleanHistory;
            console.log(`🧠 调用 AI（${trimmedHistory.length} 条记忆，总轮数 ${conversationHistory.length}）...`);
            let decision;
            try {
                const response = await openai.chat.completions.create({
                    model,
                    response_format: { type: 'json_object' },
                    messages: [
                        { role: 'system', content: systemPrompt },
                        ...trimmedHistory
                    ]
                });
                decision = JSON.parse(response.choices[0].message.content);

                // 将 AI 回复也追加到历史（形成完整多轮）
                conversationHistory.push({
                    role: 'assistant',
                    content: response.choices[0].message.content
                });
            } catch (apiErr) {
                console.error(`💥 AI 接口调用失败: ${apiErr.message}`);
                await page.waitForTimeout(3000);
                continue;
            }

            console.log(`🤖 [思考] ${decision.thought}`);
            const actionDesc = [
                `动作: ${(decision.action || '').toUpperCase()}`,
                decision.elementId ? `元素#${decision.elementId}` : '',
                decision.text ? `文字: "${String(decision.text).substring(0, 30)}"` : '',
                decision.key ? `按键: ${decision.key}` : '',
            ].filter(Boolean).join(' | ');
            console.log(`⚡ [决策] ${actionDesc}`);

            // 8. 判断是否完成
            if (decision.action === 'done') {
                console.log(`🎉 [V-Agent] 任务达成: ${decision.reason_done || '目标完成'}`);
                break;
            }

            // 9. 执行动作
            await this._executeAction(page, decision);
        }
    }

    async _executeAction(page, decision) {
        try {
            switch (decision.action) {
                case 'click': {
                    const el = page.locator(`[data-ai-mark-id="${decision.elementId}"]`).first();
                    await el.scrollIntoViewIfNeeded().catch(() => {});
                    await el.click({ force: true });
                    await page.waitForTimeout(1500);
                    break;
                }
                case 'type': {
                    const el = page.locator(`[data-ai-mark-id="${decision.elementId}"]`).first();
                    await el.scrollIntoViewIfNeeded().catch(() => {});
                    await el.focus();
                    await page.waitForTimeout(200);
                    await el.pressSequentially(String(decision.text || ''), { delay: 40 });
                    await page.waitForTimeout(800);
                    break;
                }
                case 'scroll_down': {
                    await page.evaluate(() => window.scrollBy(0, 400));
                    await page.waitForTimeout(600);
                    break;
                }
                case 'scroll_up': {
                    await page.evaluate(() => window.scrollBy(0, -400));
                    await page.waitForTimeout(600);
                    break;
                }
                case 'press_key': {
                    await page.keyboard.press(decision.key || 'Escape');
                    await page.waitForTimeout(800);
                    break;
                }
                case 'wait': {
                    console.log(`⏳ AI 主动等待 2 秒（等待页面加载/动画）...`);
                    await page.waitForTimeout(2000);
                    break;
                }
                default:
                    console.warn(`⚠️ 未知动作类型: ${decision.action}，跳过。`);
            }
        } catch (err) {
            console.error(`💥 执行 [${decision.action}] 失败: ${err.message}，继续下一步...`);
            await page.waitForTimeout(500);
        }
    }

    async _markInteractiveElements(page) {
        return await page.evaluate(() => {
            const selectors = [
                'button', 'a', 'input', 'textarea',
                '[role="button"]', '[role="menuitem"]', '[role="option"]',
                '[role="tab"]', '[role="combobox"]',
                '[class*="select"]', '[contenteditable="true"]'
            ].join(', ');

            const NAV_BLACKLIST = [
                'create', 'explore', 'home', 'projects', 'assets', 'library',
                '创作', '探索', '首页', '项目', '资产', '素材库', 'dreamina', 'capcut'
            ];

            const elements = document.querySelectorAll(selectors);
            let counter = 1;

            elements.forEach((el) => {
                const rect = el.getBoundingClientRect();
                if (rect.width <= 5 || rect.height <= 5) return;
                if (rect.top < -100 || rect.top > window.innerHeight + 100) return;

                // 过滤全站导航链接
                if (el.tagName.toLowerCase() === 'a') {
                    const href = el.getAttribute('href') || '';
                    const text = (el.innerText || '').toLowerCase();
                    if (href && !href.startsWith('#') && !href.startsWith('javascript:')) return;
                    if (NAV_BLACKLIST.some(kw => text.includes(kw))) return;
                }

                el.setAttribute('data-ai-mark-id', counter);

                // 数字标签（fixed 定位确保截图位置准确）
                const label = document.createElement('div');
                label.className = 'ai-vision-mark-label';
                label.innerText = `[${counter}]`;
                Object.assign(label.style, {
                    position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`,
                    background: '#FF0000', color: '#FFFFFF', fontSize: '11px',
                    fontWeight: '900', zIndex: '2147483647', padding: '1px 3px',
                    pointerEvents: 'none', lineHeight: '1.2',
                    fontFamily: 'monospace', borderRadius: '2px',
                });
                document.body.appendChild(label);

                // 红色边框
                const box = document.createElement('div');
                box.className = 'ai-vision-mark-box';
                Object.assign(box.style, {
                    position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`,
                    width: `${rect.width}px`, height: `${rect.height}px`,
                    border: '1.5px solid rgba(255,0,0,0.8)', zIndex: '2147483646',
                    pointerEvents: 'none', boxSizing: 'border-box',
                });
                document.body.appendChild(box);

                counter++;
            });
            return counter - 1;
        });
    }

    async _cleanupMarks(page) {
        await page.evaluate(() => {
            document.querySelectorAll('.ai-vision-mark-label, .ai-vision-mark-box').forEach(e => e.remove());
        });
    }
}

module.exports = AIVisionSkill;
