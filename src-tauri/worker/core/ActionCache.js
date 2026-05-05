/**
 * ActionCache - 页面动作缓存（"肌肉记忆"）
 *
 * 按 URL 路径签名缓存成功的元素选择器路径。
 * 第 N+1 次访问同一页面时，直接回放缓存动作，零 API 调用。
 * 缓存失效时（选择器找不到），自动降级回 AI 推理。
 */

class ActionCache {
  constructor() {
    /** @type {Map<string, Array<{action: string, selector: string, text?: string}>>} */
    this._store = new Map();
    this._maxEntries = 100; // 最多缓存 100 个页面
  }

  /**
   * 从 URL 提取签名（去参数、去 hash）
   * e.g. "https://dreamina.capcut.com/ai-tool/home?tab=video" → "dreamina.capcut.com/ai-tool/home"
   */
  _signature(pageUrl) {
    try {
      const url = new URL(pageUrl);
      return url.host + url.pathname.replace(/\/$/, '');
    } catch {
      return pageUrl.replace(/[?#].*$/, '').replace(/\/$/, '');
    }
  }

  /**
   * 获取缓存的页面动作序列
   * @returns {Array|null} 缓存的actions数组或null
   */
  get(pageUrl) {
    const sig = this._signature(pageUrl);
    return this._store.get(sig) || null;
  }

  /**
   * 存入缓存
   * @param {string} pageUrl
   * @param {Array} actions - [{ action: 'click', selector: 'button:has-text("Generate")', text?: '' }]
   * @param {object} [options]
   * @param {number} [options.ttlMs] - 有效期，默认 30 分钟
   */
  set(pageUrl, actions, options = {}) {
    const sig = this._signature(pageUrl);
    // LRU：超过上限删除最旧的
    if (this._store.size >= this._maxEntries) {
      const firstKey = this._store.keys().next().value;
      this._store.delete(firstKey);
    }
    // 存储时附带时间戳
    this._store.set(sig, {
      actions,
      cachedAt: Date.now(),
      ttlMs: options.ttlMs || 30 * 60 * 1000,
    });
  }

  /**
   * 检查缓存是否过期
   */
  isExpired(pageUrl) {
    const sig = this._signature(pageUrl);
    const entry = this._store.get(sig);
    if (!entry) return true;
    return Date.now() - entry.cachedAt > entry.ttlMs;
  }

  /**
   * 回放缓存动作（执行成功返回 true，任何一步失败返回 false 并清除缓存）
   */
  async replay(page, pageUrl) {
    const sig = this._signature(pageUrl);
    const entry = this._store.get(sig);
    if (!entry || this.isExpired(pageUrl)) {
      if (entry) this._store.delete(sig);
      return false;
    }

    console.log(`🧠 [缓存] 命中！回放 ${entry.actions.length} 个缓存动作...`);
    for (let i = 0; i < entry.actions.length; i++) {
      const act = entry.actions[i];
      try {
        const el = page.locator(act.selector).first();
        // 只回放可见元素
        if (!await el.isVisible({ timeout: 500 }).catch(() => false)) {
          console.log(`  ⚠️ [缓存] 步骤${i + 1}: 选择器 "${act.selector}" 不可见，缓存失效。`);
          this._store.delete(sig);
          return false;
        }
        await el.scrollIntoViewIfNeeded().catch(() => {});
        if (act.action === 'click') {
          await el.click({ force: true });
          await page.waitForTimeout(600);
        } else if (act.action === 'type') {
          await el.click();
          await el.pressSequentially(act.text || '', { delay: 30 });
          await page.waitForTimeout(400);
        }
        console.log(`  ✅ [缓存] 步骤${i + 1}: ${act.action} "${act.selector}"`);
      } catch (err) {
        console.log(`  💥 [缓存] 步骤${i + 1} 失败: ${err.message}，缓存清除。`);
        this._store.delete(sig);
        return false;
      }
    }
    console.log(`  🎉 [缓存] 全部 ${entry.actions.length} 个动作回放完毕！`);
    return true;
  }

  /**
   * 当前缓存命中率（调试用）
   */
  stats() {
    return {
      entries: this._store.size,
      keys: [...this._store.keys()],
    };
  }
}

// 单例
module.exports = new ActionCache();
