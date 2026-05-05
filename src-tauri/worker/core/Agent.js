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
      
      const maxRetries = skill.maxRetries || 1;
      let attempt = 0;
      let success = false;
      
      while (attempt < maxRetries) {
        attempt++;
        try {
          await skill.execute(this.page, data, this.context);
          success = true;
          break; // 成功则跳出重试循环
        } catch (err) {
          console.error(`💥 [Agent] 技能 ${skill.name} 运行崩溃 (尝试 ${attempt}/${maxRetries}): ${err.message}`);
          if (attempt >= maxRetries) {
            // 已达到最大重试次数，抛出异常阻断全流程
            throw new Error(`技能 ${skill.name} 执行失败: ${err.message}`);
          }
          console.log(`🔄 [Agent] 准备进行第 ${attempt + 1} 次重试...`);
          await this.page.waitForTimeout(2000 * attempt); // 退避重试延迟
        }
      }
    }
    console.log("✅ [Agent] 所有技能链执行完毕！");
  }
}
module.exports = Agent;
