import React, { useState, useEffect, useRef } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { Command, Child } from '@tauri-apps/plugin-shell';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Square as MaximizeIcon, X } from 'lucide-react';
import './App.css';

import { IShot, IAccount, IAppConfig, IAiConfig } from './types';
import { Sidebar } from './components/Sidebar';
import { AccountTable } from './components/AccountTable';
import { ShotList } from './components/ShotList';
import { AlertTriangle, Terminal, Clapperboard } from 'lucide-react';
import { storeService } from './services/storeService';

const TitleBar = () => {
  const [isMaximized, setIsMaximized] = useState(false);
  const appWindow = getCurrentWindow();

  useEffect(() => {
    const checkMaximized = async () => {
      setIsMaximized(await appWindow.isMaximized());
    };
    checkMaximized();

    let unlisten: () => void;
    appWindow.onResized(async () => {
      checkMaximized();
    }).then(fn => unlisten = fn);

    return () => {
      if (unlisten) unlisten();
    };
  }, [appWindow]);

  return (
    <div
      onPointerDown={() => appWindow.startDragging()}
      className="h-[36px] bg-[#050508] border-b border-white/[0.04] flex items-center justify-between select-none shrink-0 cursor-default"
    >
      <div className="flex items-center pl-3 flex-1 h-full pointer-events-none">
        <Clapperboard className="w-3.5 h-3.5 text-indigo-400 mr-2" />
        <span className="text-[11px] font-medium text-gray-300 tracking-wider">Seedance AUTO - 自动化生成引擎</span>
      </div>
      <div
        className="flex h-full shrink-0"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div
          onClick={() => appWindow.minimize()}
          className="w-11 h-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </div>
        <div
          onClick={() => appWindow.toggleMaximize()}
          className="w-11 h-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <MaximizeIcon className="w-3 h-3" />
        </div>
        <div
          onClick={() => appWindow.close()}
          className="w-11 h-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-red-500 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </div>
      </div>
    </div>
  );
};

export default function App() {
  const [shots, setShots] = useState<IShot[]>([]);
  const [logs, setLogs] = useState<string[]>([
    "系统初始化完成。Sidecar 引擎准备就绪。"
  ]);
  const [isRunning, setIsRunning] = useState(false);
  const [showWarning, setShowWarning] = useState(false);
  const [jsonFilePath, setJsonFilePath] = useState<string | null>(null);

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
        const workspacePath = filePath.replace(/\.json$/i, '_workspace.json');
        setJsonFilePath(workspacePath);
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
        addLog(`成功读取项目: 共 ${importedShots.length} 个分镜。`);

        // 立即创建一个非破坏性的工作区文件
        try {
          const exportData = importedShots.map(s => ({
            sequence: s.sequence,
            prompt: s.prompt,
            duration: s.duration,
            ...(s.imagePaths && s.imagePaths.length > 0 ? { imagePaths: s.imagePaths } : {}),
            ...(s.characters && s.characters.length > 0 ? { characters: s.characters } : {}),
          }));
          await writeTextFile(workspacePath, JSON.stringify(exportData, null, 2));
          addLog(`已创建并绑定工作区副本: ${workspacePath.split('\\').pop()}`);
        } catch (err) {
          addLog(`创建工作区副本失败: ${String(err)}`);
        }

        // 如果账号不够，显示警告 modal
        if (importedShots.length > accounts.length) {
          setShowWarning(true);
        }
      }
    } catch (err) {
      addLog(`导入 JSON 失败: ${String(err)}`);
    }
  };

  const handleExportJSON = async () => {
    if (shots.length === 0) {
      addLog("当前没有可导出的分镜。");
      return;
    }
    try {
      const filePath = await save({
        filters: [{ name: 'JSON Config', extensions: ['json'] }],
        defaultPath: 'exported_shots.json',
      });
      if (filePath) {
        const exportData = shots.map(s => ({
          sequence: s.sequence,
          prompt: s.prompt,
          duration: s.duration,
          ...(s.imagePaths && s.imagePaths.length > 0 ? { imagePaths: s.imagePaths } : {}),
          ...(s.characters && s.characters.length > 0 ? { characters: s.characters } : {}),
        }));
        await writeTextFile(filePath, JSON.stringify(exportData, null, 2));
        addLog(`成功导出分镜到: ${filePath.split('\\').pop()}`);
      }
    } catch (err) {
      addLog(`导出分镜失败: ${String(err)}`);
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

  const syncShotsToJson = (updatedShots: IShot[], actionDesc: string) => {
    if (jsonFilePath) {
      const exportData = updatedShots.map(s => ({
        sequence: s.sequence,
        prompt: s.prompt,
        duration: s.duration,
        ...(s.imagePaths && s.imagePaths.length > 0 ? { imagePaths: s.imagePaths } : {}),
        ...(s.characters && s.characters.length > 0 ? { characters: s.characters } : {}),
      }));
      writeTextFile(jsonFilePath, JSON.stringify(exportData, null, 2))
        .then(() => addLog(`已同步更新工作区：${actionDesc}`))
        .catch(err => addLog(`同步工作区失败: ${String(err)}`));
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
    <div className="flex flex-col h-screen overflow-hidden bg-[#0a0a12] text-gray-200">
      <TitleBar />
      <div className="flex flex-1 overflow-hidden">
        {/* 警告弹窗 */}
        {showWarning && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center">
            <div className="glass-card rounded-2xl shadow-2xl w-[440px] overflow-hidden border border-white/[0.08]">
              <div className="p-4 border-b border-white/[0.06] flex items-center space-x-2.5 bg-white/[0.02]">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
                <h3 className="font-semibold text-sm text-white">账号数量提示</h3>
              </div>
              <div className="p-6">
                <p className="text-gray-300 text-sm leading-relaxed mb-4">
                  当前项目共需处理 <span className="text-white font-bold">{shots.length}</span> 个分镜，
                  账号池内可用账号为 <span className="text-white font-bold">{accounts.length}</span> 个，
                  仍缺少 <span className="text-red-400 font-bold">{Math.max(0, shots.length - accounts.length)}</span> 个账号。
                </p>
                <p className="text-gray-600 text-xs">该提示仅用于容量评估，不影响后续功能使用。</p>
              </div>
              <div className="p-4 border-t border-white/[0.06] flex justify-end">
                <button
                  onClick={() => setShowWarning(false)}
                  className="btn-primary px-6 py-2 text-sm"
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

        {/* 中间：分镜列表 */}
        <ShotList
          shots={shots}
          onImport={handleImportJSON}
          onExport={handleExportJSON}
          onGenerateSingle={handleGenerateSingle}
          onDeleteShot={(uuid) => {
            const targetShot = shots.find(s => s.uuid === uuid);
            const updated = shots.filter(s => s.uuid !== uuid);
            setShots(updated);
            syncShotsToJson(updated, `删除分镜 ${targetShot?.sequence}`);
          }}
          onClearShots={() => {
            setShots([]);
            syncShotsToJson([], `清空所有分镜`);
          }}
          onUpdateDuration={(uuid, dur) => {
            const updated = shots.map(s => s.uuid === uuid ? { ...s, duration: dur } : s);
            setShots(updated);
            const targetShot = updated.find(s => s.uuid === uuid);
            syncShotsToJson(updated, `修改分镜 ${targetShot?.sequence} 时长 → ${dur}`);
          }}
          isRunning={isRunning}
        />

        {/* 右侧区域：账号 + 日志 上下分屏 */}
        <div className="flex-[1] flex flex-col min-w-0 bg-[#0c0c16]">
          {/* 上半部分：账号列表 */}
          <div className="h-[35%] min-h-[200px] shrink-0 flex flex-col border-b border-white/[0.06]">
            <AccountTable
              accounts={accounts}
              onAddAccount={handleAddAccount}
              onDeleteAccount={handleDeleteAccount}
              onImportAccounts={handleImportAccounts}
            />
          </div>

          {/* 下半部分：运行日志 */}
          <div className="flex-1 flex flex-col min-h-0 bg-[#08080f]">
            <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between bg-gradient-to-r from-[#0e0e1a] to-[#0c0c18] shrink-0">
              <h2 className="text-xs font-bold text-white flex items-center tracking-tight">
                <Terminal className="w-3.5 h-3.5 mr-2 text-green-400" />
                运行日志
              </h2>
              <button
                onClick={() => setLogs([])}
                className="text-[10px] text-gray-600 hover:text-red-400 transition-colors px-2 py-1 rounded hover:bg-red-500/10 active:scale-95"
              >
                清空
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 text-xs leading-relaxed space-y-1 text-gray-500 antialiased" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
              {logs.map((log, idx) => {
                let colorClass = 'text-gray-500';
                if (log.includes('失败') || log.includes('Error') || log.includes('停止') || log.includes('💥') || log.includes('❌')) {
                  colorClass = 'text-red-400';
                } else if (log.includes('成功') || log.includes('✅') || log.includes('🎉')) {
                  colorClass = 'text-emerald-400';
                } else if (log.includes('⚠️')) {
                  colorClass = 'text-amber-400';
                } else if (log.includes('⚡') || log.includes('🤖')) {
                  colorClass = 'text-cyan-400';
                }

                return (
                  <div key={idx} className={`${colorClass} break-words log-entry`}>
                    {log}
                  </div>
                );
              })}
              <div ref={logsEndRef} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
