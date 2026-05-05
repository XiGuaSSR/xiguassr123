export interface IShot {
  uuid: string;
  sequence?: number;
  imagePaths: string[];
  characters?: string[];  // 与 imagePaths 一一对应的角色名，用于 @mention 引用
  duration?: string;      // 该分镜的视频时长，如 "3s" "5s" "10s"，优先于全局配置
  prompt: string;
  status: 'pending' | 'running' | 'success' | 'failed';
  optimizedPrompt?: string;
  log?: string;
  tags?: string[];
}

export interface IAccount {
  id: number;
  email: string;
  password?: string;
  status: 'unused' | 'running' | 'success' | 'failed' | 'banned';
  note?: string;
}

export interface IAiConfig {
  id?: string;
  name?: string;
  apiKey: string;
  baseURL: string;
  model: string;
}

export interface IAppConfig {
  targetAccounts: number;
  threads: number;
  emailService: string;
  showBrowser: boolean;
  unattended: boolean;
  ratio: string;
  duration: string;
  driverMode: 'dom' | 'vision'; // 'dom'=极速DOM驱动, 'vision'=视觉Agent V2
  registerMode?: boolean;        // true=注册模式（新账号），false=登录模式（默认）
  aiConfig?: IAiConfig;
}
