import { load } from '@tauri-apps/plugin-store';
import { IAccount, IAiConfig } from '../types';

// tauri plugin store 默认存放路径，可以通过 tauri.conf.json 调整
const STORE_PATH = 'jimeng_accounts.json';

// 获取 store 实例
const getStore = async () => {
  return await load(STORE_PATH, { autoSave: true });
};

export const storeService = {
  // 获取所有账号
  async getAccounts(): Promise<IAccount[]> {
    const store = await getStore();
    const accounts = await store.get<IAccount[]>('accounts');
    return accounts || [];
  },

  // 保存所有账号 (全量覆盖)
  async saveAccounts(accounts: IAccount[]): Promise<void> {
    const store = await getStore();
    await store.set('accounts', accounts);
    await store.save(); // autoSave 虽然开了，但手动 save 确保即时写入
  },

  // 添加单个账号
  async addAccount(account: Omit<IAccount, 'id'>): Promise<IAccount[]> {
    const accounts = await this.getAccounts();
    const newId = accounts.length > 0 ? Math.max(...accounts.map(a => a.id)) + 1 : 1;
    const newAccount: IAccount = { ...account, id: newId };
    
    accounts.push(newAccount);
    await this.saveAccounts(accounts);
    return accounts;
  },

  // 删除单个账号
  async deleteAccount(id: number): Promise<IAccount[]> {
    const accounts = await this.getAccounts();
    const filtered = accounts.filter(a => a.id !== id);
    await this.saveAccounts(filtered);
    return filtered;
  },

  // 获取所有保存的 AI 模型配置
  async getAiConfigs(): Promise<IAiConfig[]> {
    const store = await getStore();
    const configs = await store.get<IAiConfig[]>('aiConfigs');
    return configs || [];
  },

  // 保存所有 AI 模型配置
  async saveAiConfigs(configs: IAiConfig[]): Promise<void> {
    const store = await getStore();
    await store.set('aiConfigs', configs);
    await store.save();
  }
};
