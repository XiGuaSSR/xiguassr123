class Skill {
  constructor(name, options = {}) {
    this.name = name;
    this.maxRetries = options.maxRetries || 1;
  }
  
  async execute(page, data, browserContext) {
    throw new Error('Method execute() must be implemented.');
  }

  // 辅助方法：模拟真人打字（使用 pressSequentially 替代已废弃的 .type()）
  async typeHumanLike(locator, text) {
    await locator.click({ force: true });
    await locator.pressSequentially(text, { delay: Math.floor(Math.random() * 40) + 20 });
  }

  // 辅助方法：随机延迟 (建议在后续升级中被 page.waitForResponse 取代)
  async randomDelay(page, min = 500, max = 1500) {
    const delay = Math.floor(Math.random() * (max - min + 1)) + min;
    await page.waitForTimeout(delay);
  }

  // 健壮性检查：等待元素出现
  async waitForElement(page, selector, timeout = 5000) {
    try {
      await page.waitForSelector(selector, { state: 'visible', timeout });
      return true;
    } catch (e) {
      return false;
    }
  }

  // 结构化日志辅助
  log(msg) {
    console.log(`[${this.name}] ${msg}`);
  }
  
  logWarn(msg) {
    console.warn(`⚠️ [${this.name}] ${msg}`);
  }
  
  logError(msg) {
    console.error(`🚨 [${this.name}] ${msg}`);
  }
}
module.exports = Skill;
