const { OpenAI } = require('openai');
const Skill = require('../../core/Skill');

class AIVisionSkill extends Skill {
    constructor() {
        super('AIVisionSkill(大模型自动驾驶模式)');
    }

    async execute(page, data) {
        const aiConfig = data.config.aiConfig;
        if (!aiConfig || !aiConfig.apiKey) {
            throw new Error('未配置 AI 语言大模型参数 (apiKey)，无法启动 AI 视觉技能！');
        }

        console.log(`\n========================================`);
        console.log(`🤖 [V-Agent] 已连接大模型 API: ${aiConfig.model || 'gpt-4o'}`);
        console.log(`========================================\n`);

        const openai = new OpenAI({
            apiKey: aiConfig.apiKey,
            baseURL: aiConfig.baseURL || 'https://api.openai.com/v1',
        });

        const shots = data.shots || [];
        for (let i = 0; i < shots.length; i++) {
             const shot = shots[i];
             
             // 动态生成大模型的【系统指令/提示词】
             const objective = `
                你在操作一个视频生成工具。你的目标是：
                1. 确保当前模式切换到了 "AI Video" (如果在别的模式，请点击切换)。
                2. 设置视频比例为 ${data.config.ratio || '16:9'} (如果尚未设置)。
                3. 设置时长为 ${data.config.duration || '5s'} (如果尚未设置)。
                4. 在输入框(textarea)中输入这句提示词: "${shot.prompt}"。
                5. 点击 "Generate" 或 "生成" 按钮提交。
             `;
             
             console.log(`\n🎯 AI 接受第 ${i+1} 个分镜任务...`);
             await this._runVisionLoop(page, openai, aiConfig.model || 'gpt-4o', objective);
             
             console.log(`✅ [${shot.uuid}] AI 判定分镜提交成功，进入排队等待...`);
             await page.waitForTimeout(15000);
        }
    }

    async _runVisionLoop(page, openai, model, objective) {
        let maxSteps = 12; // 防止大模型陷入死循环的硬性限制
        let step = 0;

        while (step < maxSteps) {
            step++;
            console.log(`\n👀 AI 观察循环 [Step ${step}] - 正在解析网页 UI...`);
            
            // 1. 注入黑客脚本，把页面上所有的按钮、输入框加上红框和数字 ID
            const elementsCount = await this._markInteractiveElements(page);
            await page.waitForTimeout(800); // 等待红框渲染完毕

            // 2. 将标注好的页面截图转换为 Base64
            const buffer = await page.screenshot({ type: 'jpeg', quality: 50 });
            const base64Image = buffer.toString('base64');
            const dataUrl = `data:image/jpeg;base64,${base64Image}`;

            // 3. 立刻清理红框，防止挡住正常页面的后续交互操作
            await this._cleanupMarks(page);

            // 4. 定义发给大模型的 JSON 响应约束 (Schema)
            const prompt = `
            You are an autonomous web automation agent. Your objective is: "${objective}".
            Look at the attached screenshot. ALL interactive elements are marked with red boxes and a numeric ID (e.g. [12]).
            Based on the current screen state, decide the VERY NEXT SINGLE ACTION to progress towards the objective.
            
            You MUST output ONLY a valid JSON object matching this exact schema:
            {
              "thought": "A brief explanation of what you see and what you decided to do",
              "action": "click" | "type" | "done",
              "elementId": number (the ID of the element to interact with, REQUIRED if action is click or type),
              "text": "text to type" (REQUIRED if action is type)
            }
            
            Rules:
            1. If the current UI indicates the prompt is currently being submitted or generated, output action "done".
            2. If you need to open a dropdown to select a ratio/model, "click" the dropdown trigger first. In the NEXT step you will see the options.
            3. Do not assume you can do multiple actions. ONE action per response.
            `;

            console.log("🧠 正在通过 API 将网页快照传给大模型思考...");
            let decision;
            try {
                const response = await openai.chat.completions.create({
                    model: model,
                    response_format: { type: "json_object" },
                    messages: [
                        {
                            role: "user",
                            content: [
                                { type: "text", text: prompt },
                                { type: "image_url", image_url: { url: dataUrl, detail: "high" } }
                            ]
                        }
                    ]
                });
                decision = JSON.parse(response.choices[0].message.content);
            } catch (apiErr) {
                console.error(`💥 AI 接口调用失败: ${apiErr.message}`);
                await page.waitForTimeout(3000);
                continue;
            }

            console.log(`🤖 AI 想法: ${decision.thought}`);
            
            if (decision.action === 'done') {
                console.log("🎉 AI 判断本分镜目标已全部达成！");
                break;
            }

            console.log(`⚡ 执行动作: [${decision.action.toUpperCase()}] -> 元素编号 ${decision.elementId}`);

            // 5. 将大模型的 JSON 指令转换为 Playwright 的物理动作
            try {
                // 通过我们刚才注入并保留的 data-ai-mark-id 属性来精确定位
                const targetLocator = page.locator(`[data-ai-mark-id="${decision.elementId}"]`).first();
                
                // 确保元素可见且存在
                await targetLocator.scrollIntoViewIfNeeded().catch(()=>{});
                
                if (decision.action === 'click') {
                    await targetLocator.click({ force: true });
                } else if (decision.action === 'type') {
                    await targetLocator.fill('');
                    await this.typeHumanLike(targetLocator, decision.text);
                }
                // 等待页面发生变化 (给点时间让下拉框弹出来，或者等页面跳转)
                await page.waitForTimeout(2500);
            } catch (err) {
                console.error(`💥 AI 指导的物理操作失败: 元素 [${decision.elementId}] 可能被遮挡或不存在。自动重试...`);
                await page.waitForTimeout(1000);
            }
        }
    }

    async _markInteractiveElements(page) {
        return await page.evaluate(() => {
            // 选择页面上所有具有交互意义的元素
            const selectors = 'button, a, input, textarea, [role="button"], [role="menuitem"], [role="option"], [role="tab"], .arco-select';
            const elements = document.querySelectorAll(selectors);
            let counter = 1;
            elements.forEach((el) => {
                const rect = el.getBoundingClientRect();
                // 过滤掉不可见、尺寸太小的元素
                if (rect.width > 5 && rect.height > 5 && rect.top >= 0 && rect.top <= window.innerHeight) {
                    // 打上唯一的 ID
                    el.setAttribute('data-ai-mark-id', counter);
                    
                    // 绘制数字标签
                    const label = document.createElement('div');
                    label.className = 'ai-vision-mark-label';
                    label.innerText = `[${counter}]`;
                    label.style.position = 'absolute';
                    label.style.left = `${rect.left + window.scrollX}px`;
                    label.style.top = `${rect.top + window.scrollY}px`;
                    label.style.background = '#FF0000';
                    label.style.color = '#FFFFFF';
                    label.style.fontSize = '12px';
                    label.style.fontWeight = '900';
                    label.style.zIndex = '999999';
                    label.style.padding = '2px 4px';
                    label.style.pointerEvents = 'none';
                    document.body.appendChild(label);
                    
                    // 绘制红色边框
                    const box = document.createElement('div');
                    box.className = 'ai-vision-mark-box';
                    box.style.position = 'absolute';
                    box.style.left = `${rect.left + window.scrollX}px`;
                    box.style.top = `${rect.top + window.scrollY}px`;
                    box.style.width = `${rect.width}px`;
                    box.style.height = `${rect.height}px`;
                    box.style.border = '2px solid rgba(255, 0, 0, 0.7)';
                    box.style.zIndex = '999998';
                    box.style.pointerEvents = 'none';
                    document.body.appendChild(box);

                    counter++;
                }
            });
            return counter - 1;
        });
    }

    async _cleanupMarks(page) {
        await page.evaluate(() => {
            // 清理视觉遮挡物，但不删除 data-ai-mark-id 属性，因为后面还要靠它点击
            document.querySelectorAll('.ai-vision-mark-label, .ai-vision-mark-box').forEach(e => e.remove());
        });
    }
}
module.exports = AIVisionSkill;
