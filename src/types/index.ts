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
  clientId?: string;        // OAuth2 client_id，用于邮箱API取件
  refreshToken?: string;    // OAuth2 refresh_token，用于邮箱API取件
  proxy?: string;           // 代理地址: http://user:pass@ip:port 或 http://ip:port
  status: 'unused' | 'running' | 'success' | 'failed' | 'banned';
  note?: string;
}

export interface IAiConfig {
  id?: string;
  name?: string;
  apiKey: string;
  baseURL: string;
  model: string;
  visionModel?: string;  // 视觉任务专用模型（可选，不填则用 model）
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
  browserEngine?: 'chromium' | 'chrome'; // 'chromium'=Playwright 自带 Chromium, 'chrome'=本机 Chrome
  chromePath?: string;           // 手动指定本机 chrome.exe 路径
  registerMode?: boolean;        // true=注册模式（新账号），false=登录模式（默认）
  emailApiBaseUrl?: string;       // 邮箱API基础URL（默认 https://api.appleemail.top）
  emailApiPassword?: string;      // 邮箱API服务密码
  aiConfig?: IAiConfig;
  globalProxy?: string;           // 全局代理地址
}
