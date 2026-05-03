class Skill {
  constructor(name) {
    this.name = name;
  }
  
  async execute(page, data, browserContext) {
    throw new Error('Method execute() must be implemented.');
  }

  // 辅助方法：模拟真人打字
  async typeHumanLike(locator, text) {
    await locator.click({ force: true });
    for (const char of text) {
      await locator.type(char, { delay: Math.floor(Math.random() * 50) + 10 });
    }
  }

  // 辅助方法：随机延迟 (建议在后续升级中被 page.waitForResponse 取代)
  async randomDelay(page, min = 500, max = 1500) {
    const delay = Math.floor(Math.random() * (max - min + 1)) + min;
    await page.waitForTimeout(delay);
  }
}
module.exports = Skill;
