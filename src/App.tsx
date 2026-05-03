import React, { useState, useEffect, useRef } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { readTextFile } from '@tauri-apps/plugin-fs';
import { Command, Child } from '@tauri-apps/plugin-shell';
import './App.css';

import { IShot, IAccount, IAppConfig, IAiConfig } from './types';
import { Sidebar } from './components/Sidebar';
import { AccountTable } from './components/AccountTable';
import { ShotList } from './components/ShotList';
import { AlertTriangle, Terminal } from 'lucide-react';
import { storeService } from './services/storeService';

export default function App() {
  const [shots, setShots] = useState<IShot[]>([]);
  const [logs, setLogs] = useState<string[]>([
    "系统初始化完成。Sidecar 引擎准备就绪。"
  ]);
  const [isRunning, setIsRunning] = useState(false);
  const [showWarning, setShowWarning] = useState(false);

  const logsEndRef = useRef<HTMLDivElement>(null);

  // 自动滚动到最新日志
  useEffect(() => {
    if (logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  // 运行中的子进程引用，用于强制关闭
  const activeProcess = useRef<Child | null>(null);

  // 账号和模型配置状态
  const [accounts, setAccounts] = useState<IAccount[]>([]);
  const [savedAiConfigs, setSavedAiConfigs] = useState<IAiConfig[]>([]);

  // 运行配置状态
  const [config, setConfig] = useState<IAppConfig>({
    targetAccounts: 1,
    threads: 1,
    emailService: 'tempmail.lol',
    showBrowser: true, // 默认开启显示浏览器，方便扫码登录
    unattended: true,
    ratio: '16:9',
    duration: '5s',
    aiConfig: {
      apiKey: '',
      baseURL: 'https://api.openai.com/v1',
      model: 'gpt-4o'
    }
  });

  // 初始加载数据库中的账号
  useEffect(() => {
    const initStore = async () => {
      try {
        const storedAccounts = await storeService.getAccounts();
        const storedAiConfigs = await storeService.getAiConfigs();
        
        setAccounts(storedAccounts);
        setSavedAiConfigs(storedAiConfigs);
        
        // 如果有保存的 AI 配置，启动时自动选中第一个
        if (storedAiConfigs.length > 0) {
          setConfig(prev => ({ ...prev, aiConfig: storedAiConfigs[0] }));
        }
        
        addLog(`成功从本地数据库加载 ${storedAccounts.length} 个账号, ${storedAiConfigs.length} 个 AI 配置。`);
      } catch (err) {
        addLog(`加载本地数据失败: ${String(err)}`);
      }
    };
    initStore();

    // 注册全局急停快捷键 (即使应用在后台也能响应)
    import('@tauri-apps/plugin-global-shortcut').then(({ register }) => {
      register('CommandOrControl+Shift+X', () => {
        if (activeProcess.current) {
          activeProcess.current.kill().then(() => {
            setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ⚠️ 触发全局急停快捷键 (Ctrl+Shift+X)，已强杀进程！`]);
            setIsRunning(false);
            activeProcess.current = null;
          }).catch(err => {
            setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] 强制停止失败: ${String(err)}`]);
          });
        }
      }).catch(err => console.error("快捷键注册失败", err));
    });

  }, []);

  const handleAddAccount = async (account: Omit<IAccount, 'id'>) => {
    try {
      const updated = await storeService.addAccount(account);
      setAccounts(updated);
      addLog(`成功添加新账号: ${account.email}`);
    } catch (err) {
      addLog(`添加账号失败: ${String(err)}`);
    }
  };

  const handleDeleteAccount = async (id: number) => {
    try {
      const updated = await storeService.deleteAccount(id);
      setAccounts(updated);
      addLog(`已删除账号 ID: ${id}`);
    } catch (err) {
      addLog(`删除账号失败: ${String(err)}`);
    }
  };

  const addLog = (msg: string) => {
    setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const handleImportJSON = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: 'JSON Config', extensions: ['json'] }]
      });

      if (selected) {
        const filePath = selected as string;
        const fileContent = await readTextFile(filePath);
        // 容错：去掉尾部逗号、注释等常见 JSON 语法错误
        const sanitized = fileContent
          .replace(/\/\/.*$/gm, '')          // 去掉单行注释
          .replace(/\/\*[\s\S]*?\*\//g, '')  // 去掉多行注释
          .replace(/,\s*([\]}])/g, '$1');    // 去掉尾部逗号
        const parsed = JSON.parse(sanitized);
        
        let importedShots: IShot[] = [];
        
        const parseItem = (item: any, index: number): IShot => {
          let paths: string[] = [];
          if (Array.isArray(item.imagePaths)) {
            paths = item.imagePaths;
          } else if (item.imagePath) {
            paths = [item.imagePath];
          }
          const seq = item.sequence || index + 1;
          return {
            uuid: item.uuid || `shot_${String(seq).padStart(3, '0')}`,
            sequence: seq,
            imagePaths: paths,
            characters: Array.isArray(item.characters) ? item.characters : [],
            duration: item.duration || undefined,
            prompt: item.prompt || '',
            status: 'pending'
          };
        };

        if (Array.isArray(parsed)) {
          importedShots = parsed.map(parseItem);
        } else if (parsed.shots && Array.isArray(parsed.shots)) {
           importedShots = parsed.shots.map(parseItem);
        }
        
        setShots(importedShots);
        addLog(`成功导入项目: 共 ${importedShots.length} 个分镜。`);

        // 如果账号不够，显示警告 modal
        if (importedShots.length > accounts.length) {
          setShowWarning(true);
        }
      }
    } catch (err) {
      addLog(`导入 JSON 失败: ${String(err)}`);
    }
  };

  const handleImportAccounts = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      
      if (selected && typeof selected === 'string') {
        const fileContent = await readTextFile(selected);
        const parsed = JSON.parse(fileContent);
        
        if (Array.isArray(parsed)) {
          // 自动补齐用户缺失的字段
          const formattedAccounts: IAccount[] = parsed.map((acc: any, index: number) => ({
            id: acc.id || index + 1,
            email: acc.email || '',
            password: acc.password || '',
            status: acc.status || 'unused',
            note: acc.note || ''
          }));
          
          // 覆盖并保存
          await storeService.saveAccounts(formattedAccounts);
          setAccounts(formattedAccounts);
          addLog(`成功从文件导入并格式化了 ${formattedAccounts.length} 个账号。`);
        } else {
          throw new Error("账号文件格式错误，应为 JSON 数组。");
        }
      }
    } catch (err) {
      addLog(`导入账号失败: ${String(err)}`);
    }
  };

  const runWorker = async (shotsToRun: IShot[]) => {
    setIsRunning(true);
    
    // 将要运行的分镜状态设置为 running
    setShots(prev => prev.map(s => 
      shotsToRun.find(r => r.uuid === s.uuid) ? { ...s, status: 'running' } : s
    ));

    try {
      const payload = {
        config,
        accounts,
        shots: shotsToRun
      };

      if (!config.aiConfig || !config.aiConfig.apiKey) {
        addLog("❌ 启动阻断：未配置或未选中大模型 API Key！本系统已全面升级为纯净大模型驱动，不再支持脆弱的旧版硬编码模式。请在左侧选择模型并确保填入 Key。");
        setIsRunning(false);
        setShots(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
        return;
      } else {
        addLog(`✅ 配置校验通过：正在使用大模型 [${config.aiConfig.model}] 发起自动化驾驶...`);
      }

      // 转换为 Base64，避免 Windows CMD 下传参时的双引号/换行符转义问题
      const base64Payload = btoa(encodeURIComponent(JSON.stringify(payload)));

      const command = Command.create('run-worker', [
        'worker/index.js',
        base64Payload
      ]);
      
      command.on('close', data => {
        addLog(`任务进程结束，退出码: ${data.code}`);
        setIsRunning(false);
        activeProcess.current = null;
        // 如果有仍处于 running 的，说明异常终止了
        setShots(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
      });
      
      command.on('error', error => {
        addLog(`进程错误: ${error}`);
        setIsRunning(false);
        activeProcess.current = null;
        setShots(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
      });
      
      command.stdout.on('data', line => {
        addLog(`[Worker] ${line}`);
        // 从日志中解析状态
        const matchStart = line.match(/\[(shot_[a-zA-Z0-9_]+|UUID_[a-zA-Z0-9_]+)\] 开始处理/);
        const matchSuccess = line.match(/\[(shot_[a-zA-Z0-9_]+|UUID_[a-zA-Z0-9_]+)\] 任务执行完毕/);
        
        if (matchSuccess) {
          setShots(prev => prev.map(s => s.uuid === matchSuccess[1] ? { ...s, status: 'success' } : s));
        }
      });
      
      command.stderr.on('data', line => {
        addLog(`[Worker Error] ${line}`);
        const matchError = line.match(/\[(shot_[a-zA-Z0-9_]+|UUID_[a-zA-Z0-9_]+)\]/);
        if (matchError) {
          setShots(prev => prev.map(s => s.uuid === matchError[1] ? { ...s, status: 'failed' } : s));
        }
      });

      const child = await command.spawn();
      activeProcess.current = child;
    } catch (err) {
      addLog(`启动任务失败: ${String(err)}`);
      setIsRunning(false);
      activeProcess.current = null;
      setShots(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
    }
  };

  const handleStartTask = async () => {
    if (shots.length === 0) {
      addLog("没有可执行的分镜任务，请先导入项目。");
      return;
    }
    addLog(`启动队列任务 [共 ${shots.length} 个镜头, 线程: ${config.threads}, 显示浏览器: ${config.showBrowser}]...`);
    await runWorker(shots);
  };

  const handleGenerateSingle = async (singleShot: IShot) => {
    addLog(`启动单镜头任务 [镜头序列: ${singleShot.sequence || singleShot.uuid}]...`);
    await runWorker([singleShot]);
  };

  const handleStopTask = async () => {
    if (activeProcess.current) {
      addLog("收到停止指令，正在强制结束 Playwright 进程...");
      try {
        await activeProcess.current.kill();
        addLog("已强制停止自动化任务。");
      } catch (err) {
        addLog(`强制停止失败: ${String(err)}`);
      }
      setIsRunning(false);
      activeProcess.current = null;
    } else {
      addLog("当前没有运行中的任务。");
    }
  };

  const completedCount = shots.filter(s => s.status === 'success').length;
  const progressPercent = shots.length > 0 ? Math.round((completedCount / shots.length) * 100) : 0;

  return (
    <div className="flex h-screen overflow-hidden bg-[#16161f] text-gray-200 font-sans">
      
      {/* 警告弹窗 */}
      {showWarning && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center">
          <div className="bg-[#1a1a24] border border-[#2a2a35] rounded-xl shadow-2xl w-[500px] overflow-hidden">
            <div className="p-4 border-b border-[#2a2a35] flex items-center space-x-2 bg-[#23232f]">
              <AlertTriangle className="w-5 h-5 text-yellow-500" />
              <h3 className="font-semibold text-sm">账号数量提示</h3>
            </div>
            <div className="p-6">
              <p className="text-gray-300 text-sm leading-relaxed mb-4">
                当前项目共需处理 <span className="text-white font-bold">{shots.length}</span> 个分镜，
                账号池内可用账号为 <span className="text-white font-bold">{accounts.length}</span> 个，
                仍缺少 <span className="text-red-400 font-bold">{Math.max(0, shots.length - accounts.length)}</span> 个账号。
              </p>
              <p className="text-gray-500 text-xs">该提示仅用于容量评估，不影响当前项目导入和后续功能使用。</p>
            </div>
            <div className="p-4 border-t border-[#2a2a35] flex justify-end">
              <button 
                onClick={() => setShowWarning(false)}
                className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2 rounded-lg text-sm transition-colors"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 左侧控制栏 */}
      <Sidebar 
        isRunning={isRunning} 
        onStart={handleStartTask} 
        onStop={handleStopTask}
        logs={logs} 
        progressPercent={progressPercent} 
        config={config}
        setConfig={setConfig}
        onAddLog={addLog}
        savedAiConfigs={savedAiConfigs}
        setSavedAiConfigs={setSavedAiConfigs}
        onClearLogs={() => setLogs([])}
      />

      {/* 中间区域：上下分屏 */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#16161f] border-r border-[#2a2a35]">
        {/* 上半部分：账号列表 (固定最小高度，禁止被挤压) */}
        <div className="h-[35%] min-h-[250px] shrink-0 flex flex-col border-b border-[#2a2a35]">
          <AccountTable 
            accounts={accounts} 
            onAddAccount={handleAddAccount} 
            onDeleteAccount={handleDeleteAccount}
            onImportAccounts={handleImportAccounts}
          />
        </div>
        
        {/* 下半部分：运行日志 (自适应剩余空间，内部滚动) */}
        <div className="flex-1 flex flex-col min-h-0 bg-[#111118]">
          <div className="p-3 border-b border-[#2a2a35] flex items-center justify-between bg-[#1a1a24] shrink-0">
            <h2 className="text-sm font-semibold text-gray-200 flex items-center">
              <Terminal className="w-4 h-4 mr-2" />
              运行日志
            </h2>
            <button 
              onClick={() => setLogs([])}
              className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
            >
              清空日志
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 font-mono text-xs leading-relaxed space-y-1.5 text-gray-400">
            {logs.map((log, idx) => {
              let colorClass = 'text-gray-400';
              if (log.includes('失败') || log.includes('Error') || log.includes('停止') || log.includes('💥') || log.includes('❌')) {
                colorClass = 'text-red-400';
              } else if (log.includes('成功') || log.includes('✅') || log.includes('🎉')) {
                colorClass = 'text-green-400';
              } else if (log.includes('⚠️')) {
                colorClass = 'text-yellow-400';
              } else if (log.includes('⚡') || log.includes('🤖')) {
                colorClass = 'text-blue-300';
              }

              return (
                <div key={idx} className={`${colorClass} break-words`}>
                  {log}
                </div>
              );
            })}
            <div ref={logsEndRef} />
          </div>
        </div>
      </div>

      {/* 右侧分镜列表 */}
      <ShotList 
        shots={shots} 
        onImport={handleImportJSON} 
        onGenerateSingle={handleGenerateSingle}
        onDeleteShot={(uuid) => setShots(prev => prev.filter(s => s.uuid !== uuid))}
        onClearShots={() => setShots([])}
        isRunning={isRunning}
      />

    </div>
  );
}
