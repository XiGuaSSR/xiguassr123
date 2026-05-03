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

        const openai = new OpenAI({
            apiKey: aiConfig.apiKey,
            baseURL: baseUrl,
        });

        const shots = data.shots || [];
        for (let i = 0; i < shots.length; i++) {
             const shot = shots[i];
             
             console.log(`\n🎯 AI 接受第 ${i+1} 个分镜任务...`);
             console.log(`\n▶️ 正在校验页面环境并配置生成参数...`);
             
             const objective = `这是一次视频生成分镜任务，你需要依次完成以下目标（如果当前页面已经满足了某一项，就无需重复操作）：
1. 确保当前处于 "AI Video" 创作模式（如果你看到视频比例设置如 16:9，就说明已经在 AI Video 模式；否则请点击页面中央的 "AI Video" 大卡片，绝对不要点左侧或顶部导航栏）。
2. 确保视频比例设置为: ${data.config.ratio || '16:9'}。
3. 确保生成时长设置为: ${data.config.duration || '5s'}。
4. 找到底部的核心富文本输入区（提示语为 "Upload up to 12 references..." 或类似文本框），输入提示词: "${shot.prompt}"。
5. 点击输入框右侧的 "Generate" 或 "生成" 按钮进行提交。

注意：你可以一次性返回多条需要按顺序执行的动作！如果你发现有些操作需要等网页加载新元素（比如切换模式后），你可以先只返回点击模式的动作；如果你发现各种设置都已经就绪，你可以直接同时返回填写提示词和点击生成的动作，并在最后附加一个 done 动作。`;

             await this._runDOMLoop(page, openai, aiConfig.model, objective);
             
             console.log(`✅ [${shot.uuid}] 分镜参数注入并提交完毕！`);
             await page.waitForTimeout(15000);
        }
    }

    async _runDOMLoop(page, openai, model, objective) {
        let maxSteps = 15;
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
                    await page.waitForTimeout(1500); 
                } catch (err) {
                    console.error(`💥 DOM 原生操作被阻断: 节点 ID [${act.id}] 无法交互，正在跳过...`);
                    await page.waitForTimeout(500);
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
}
module.exports = AIDomSkill;
