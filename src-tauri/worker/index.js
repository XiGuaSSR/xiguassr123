const { launchBrowser } = require('./core/browser');
const Agent = require('./core/Agent');

// 系统级技能
const LoginSkill = require('./skills/system/LoginSkill');
const RegisterSkill = require('./skills/system/RegisterSkill');
const AntiPopupSkill = require('./skills/system/AntiPopupSkill');
// 业务级技能 (动态引入)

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
    if (!rawArg.startsWith('{') && !rawArg.startsWith('[')) {
      jsonString = decodeURIComponent(Buffer.from(rawArg, 'base64').toString('utf-8'));
    }
    payload = JSON.parse(jsonString);
  } catch (err) {
    console.error("Error: Failed to parse JSON payload", err);
    process.exit(1);
  }

  const config = payload.config || {};
  const accounts = payload.accounts || [];
  const accountId = accounts.length > 0 ? accounts[0].id : 'default';

  console.log("==========================================");
  console.log("🟢 正在初始化 Playwright + Skill AI 自动化框架...");
  console.log("==========================================");
  
  const { browser, context, page } = await launchBrowser(accountId, !config.showBrowser);

  try {
    // 初始化调度引擎
    const agent = new Agent(page, context);
    
    // ===================================
    // 编排技能流 (Skill Workflow)
    // ===================================
    
    // 1. 挂载身份认证系统（注册模式与登录模式互斥）
    if (config.registerMode) {
        console.log("🆕 注册模式已开启，将跳过登录，走注册流程...");
        agent.addSkill(new RegisterSkill());
    } else {
        agent.addSkill(new LoginSkill());
    }
    // 2. 挂载防弹窗干扰系统
    agent.addSkill(new AntiPopupSkill());
    
    // 3. 根据 driverMode 动态加载核心驱动技能
    if (!config.aiConfig || !config.aiConfig.apiKey) {
        console.error("💥 致命错误：未检测到 AI 语言模型配置！");
        throw new Error("请在前端界面选择或填写有效的大模型 API Key。");
    }

    if (config.driverMode === 'vision') {
        console.log(`🌟 核心驱动：【视觉 Agent V2 · 多轮记忆】启动 | 模型: ${config.aiConfig.model}`);
        const AIVisionSkill = require('./skills/dreamina/AIVisionSkill');
        agent.addSkill(new AIVisionSkill());
    } else {
        console.log(`🌟 核心驱动：【极速 DOM 语义】启动 | 模型: ${config.aiConfig.model}`);
        const AIDomSkill = require('./skills/dreamina/AIDomSkill');
        agent.addSkill(new AIDomSkill());
    }

    // ===================================
    
    // 启动引擎执行
    await agent.run(payload);
    
  } catch (err) {
    console.error(`\n💥 [Fatal Error] 工作流严重中断: ${err.message}`);
  } finally {
    console.log("\n🛑 任务结束，正在释放底层无头浏览器资源...");
    setTimeout(async () => {
      await browser.close();
      process.exit(0);
    }, 3000);
  }
}

main();
