export interface IShot {
  uuid: string;
  sequence?: number;
  imagePaths: string[];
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

export interface IAppConfig {
  targetAccounts: number;
  threads: number;
  emailService: string;
  showBrowser: boolean;
  unattended: boolean;
  ratio: string;
  duration: string;
}
