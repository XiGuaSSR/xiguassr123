const Skill = require('../../core/Skill');

class AntiPopupSkill extends Skill {
  constructor() {
    super('AntiPopupSkill(全局干扰弹窗拦截)');
  }

  async execute(page) {
    console.log("🛡️ 开启全局干扰弹窗巡检...");
    // 强制等待 2.5 秒，让网站各种慢吞吞的推广弹窗彻底弹出来（动画加载完）
    await this.randomDelay(page, 2000, 3000);

    // 策略 0：特别处理海外版常见的 Cookie 同意弹窗
    try {
        const cookieAcceptBtn = page.getByRole('button', { name: /Accept all/i }).first();
        if (await cookieAcceptBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
            console.log("🍪 检测到 Cookie 同意弹窗，正在点击 [Accept all]...");
            await cookieAcceptBtn.click({ force: true });
            await this.randomDelay(page, 800, 1500);
        }
    } catch (e) {}

    // 关键词库：只放弹窗/推广/引导专属文案，不放通用 UI 词（如 Close/取消），避免误判正常页面元素
    const popupTexts = [
      // Dreamina 专属推广/引导弹窗
      'Dreamina AI for mobile', 'Download the app', 'Get the app',
      'What role best describes you', 'personalize your experience',
      // 通用引导/跳过提示（这些词在正常编辑器 UI 里不会出现）
      'Got it', 'Remind me later', 'Maybe later', 'Not now', 'No, thanks',
      'I understand', 'Try it now',
      // 中文引导专属（不含"关闭"/"取消"等通用操作词）
      '知道了', '我知道了', '以后再说', '不感兴趣', '下次再说',
      '稍后提醒', '限时优惠', '问卷调查', '新手引导',
    ];
    let popupExists = false;
    
    for (const pt of popupTexts) {
       if (await page.getByText(pt, { exact: false }).first().isVisible({ timeout: 1000 }).catch(() => false)) {
          popupExists = true;
          break;
       }
    }
    
    // 增强检测：如果没匹配到关键词，但页面上有明显的弹窗 DOM 结构，也视为有弹窗
    if (!popupExists) {
      const dialogSelectors = [
          '[role="dialog"]', '[role="alertdialog"]',
          '.arco-modal-content', '[class*="modal-content"]',
          '[class*="dialog-content"]', '[class*="popup-content"]'
      ].join(', ');
      const dialog = page.locator(dialogSelectors).filter({ visible: true }).first();
      if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
          console.log("⚠️ 发现未知内容的弹窗 DOM 结构！");
          popupExists = true;
      }
    }
    
    if (popupExists) {
      console.log("⚠️ 拦截到强插页/活动弹窗，启动三重销毁策略...");

      // 策略 1：精准狙击 —— 寻找明确的 X 关闭按钮（兼容主流 UI 框架）
      try {
          const closeBtn = page.locator('.arco-modal-close-icon, .arco-drawer-close-icon, [aria-label="Close"], [aria-label="关闭"], [class*="close-icon"], [class*="close-btn"]').filter({ visible: true }).first();
          if (await closeBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
              console.log("👉 找到明确的 [X] 关闭按钮，正在点击...");
              await closeBtn.click({ force: true });
              await this.randomDelay(page, 800, 1500);
          }
      } catch (e) {}

      // 验证策略 1 是否成功
      let stillExists = false;
      for (const pt of popupTexts) {
         if (await page.getByText(pt, { exact: false }).first().isVisible({ timeout: 1000 }).catch(() => false)) {
            stillExists = true;
            break;
         }
      }

      // 策略 2：注入 ESC 按键销毁（对付没有明确 X 的弹窗）
      if (stillExists) {
          console.log("⚠️ 弹窗依然顽固，尝试注入 ESC 按键销毁...");
          await page.keyboard.press('Escape');
          await this.randomDelay(page, 800, 1500);
          
          stillExists = false;
          for (const pt of popupTexts) {
             if (await page.getByText(pt, { exact: false }).first().isVisible({ timeout: 1000 }).catch(() => false)) {
                stillExists = true;
                break;
             }
          }
      }
      
      // 策略 3：外围蒙版(Mask)点击销毁策略
      if (stillExists) {
         console.log("⚠️ ESC 按键无效，切换至外围蒙版(Mask)点击销毁策略...");
         // 绝对不能点 10,10，改为点击屏幕最右侧中间的空白边缘
         const size = page.viewportSize();
         if (size) {
            await page.mouse.click(size.width - 10, size.height / 2);
         } else {
            await page.mouse.click(800, 400); // 兜底坐标
         }
      }
      console.log("✅ 弹窗已被清除（或已执行完整清除序列）！");
    } else {
      console.log("✨ 视口干净，未发现弹窗。");
    }
  }
}
module.exports = AntiPopupSkill;
