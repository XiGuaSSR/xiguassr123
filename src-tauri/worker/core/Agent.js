class Agent {
  constructor(page, browserContext) {
    this.page = page;
    this.context = browserContext;
    this.skills = [];
  }

  addSkill(skill) {
    this.skills.push(skill);
  }

  async run(data) {
    console.log("🚀 [Agent] 启动任务编排中枢...");
    for (const skill of this.skills) {
      console.log(`\n======================================`);
      console.log(`🤖 [Agent] 正在调度技能 => ${skill.name}`);
      console.log(`======================================`);
      try {
        await skill.execute(this.page, data, this.context);
      } catch (err) {
        console.error(`💥 [Agent] 技能 ${skill.name} 运行崩溃: ${err.message}`);
        // 可以根据不同的异常类型决定是重试、跳过还是阻断全流程
        throw err; 
      }
    }
    console.log("✅ [Agent] 所有技能链执行完毕！");
  }
}
module.exports = Agent;
