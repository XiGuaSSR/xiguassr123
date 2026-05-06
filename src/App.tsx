import React, { useState, useEffect, useRef } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { Command, Child } from '@tauri-apps/plugin-shell';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Square as MaximizeIcon, X } from 'lucide-react';
import './App.css';

import { IShot, IAccount, IAppConfig, IAiConfig } from './types';
import { Sidebar } from './components/Sidebar';
import { AccountTable } from './components/AccountTable';
import { ShotList } from './components/ShotList';
import { AlertTriangle, Terminal, Clapperboard } from 'lucide-react';
import { storeService } from './services/storeService';
import { parseSanitizedJSON, normalizeShots } from './utils/jsonParser';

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
    "Ciallo～(∠・ω< )  欢迎来到 Seedance 2.0 AUTO ！！",
    "[系统] 引擎就绪。"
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

  // 运行中的子进程引用（支持多并发）
  const activeProcesses = useRef<Child[]>([]);

  // 账号和模型配置状态
  const [accounts, setAccounts] = useState<IAccount[]>([]);
  const [savedAiConfigs, setSavedAiConfigs] = useState<IAiConfig[]>([]);

  // 运行配置状态
  const [config, setConfig] = useState<IAppConfig>({
    targetAccounts: 1,
    threads: 1,
    emailService: 'tempmail.lol',
    showBrowser: true,
    unattended: true,
    ratio: '16:9',
    duration: '5s',
    driverMode: 'dom',
    browserEngine: 'chromium',
    chromePath: '',
    registerMode: false,
    emailApiBaseUrl: 'https://www.appleemail.top',
    emailApiPassword: '',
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
        if (activeProcesses.current.length > 0) {
          Promise.all(activeProcesses.current.map(p => p.kill().catch(() => {}))).then(() => {
            setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ⚠️ 触发全局急停快捷键 (Ctrl+Shift+X)，已强杀所有进程！`]);
            setIsRunning(false);
            activeProcesses.current = [];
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

  const maskEmail = (text: string): string => {
    // 全局隐藏邮箱，和账号池一致：abc***@***.com（保留前3个字符）
    return text.replace(/([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, (_, user, domain) => {
      const tld = domain.split('.').pop() || 'com';
      const prefix = user.slice(0, 3);
      return prefix + '***@***.' + tld;
    });
  };

  const addLog = (msg: string) => {
    setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${maskEmail(msg)}`]);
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
        
        // 使用独立工具函数进行容错解析和规范化（解耦主容器）
        const parsed = parseSanitizedJSON(fileContent);
        const importedShots = normalizeShots(parsed);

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

  const handleImportAccountsTxt = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: 'TXT 账号文件', extensions: ['txt'] }]
      });

      if (selected && typeof selected === 'string') {
        const fileContent = await readTextFile(selected);
        const lines = fileContent.split(/\r?\n/).filter(line => line.trim());

        const formattedAccounts: IAccount[] = [];
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          // 格式：邮箱----密码----client_id----refresh_token----proxy
          const parts = line.split('----');
          if (parts.length >= 2) {
            formattedAccounts.push({
              id: i + 1,
              email: parts[0] || '',
              password: parts[1] || '',
              clientId: parts[2] || '',
              refreshToken: parts[3] || '',
              proxy: parts[4] || '',
              status: 'unused',
              note: ''
            });
          }
        }

        if (formattedAccounts.length === 0) {
          throw new Error("未能解析任何有效账号，请检查 TXT 格式。");
        }

        await storeService.saveAccounts(formattedAccounts);
        setAccounts(formattedAccounts);
        addLog(`成功从 TXT 导入 ${formattedAccounts.length} 个账号（含 OAuth Token）。`);
      }
    } catch (err) {
      addLog(`导入 TXT 账号失败: ${String(err)}`);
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

  const skipNoise = (text: string): boolean => {
    if (!text || !text.trim()) return true;
    // 分隔线
    if (/^[=\-]{8,}$/.test(text.trim())) return true;
    // 框架噪音
    if (/正在初始化.*Playwright/.test(text)) return true;
    if (/启动任务编排中枢/.test(text)) return true;
    if (/正在调度技能/.test(text)) return true;
    // ANSI 转义码
    if (/\x1b\[/.test(text)) return true;
    // Call log 调试追踪
    if (/^Call log:/.test(text.trim())) return true;
    return false;
  };

  const runWorker = async (shotsToRun: IShot[]) => {
    setIsRunning(true);
    setShots(prev => prev.map(s =>
      shotsToRun.find(r => r.uuid === s.uuid) ? { ...s, status: 'running' } : s
    ));

    if (!config.aiConfig || !config.aiConfig.apiKey) {
      addLog("❌ 启动阻断：未配置大模型 API Key！");
      setIsRunning(false);
      setShots(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
      return;
    }

    // 计算并发数：最多 5，且不超过可用账号数
    // 注册模式下额外过滤：已注册成功/已存在的账号不参与下一轮
    const activeAccounts = accounts.filter(a => {
      if (a.status === 'banned') return false;
      if (config.registerMode && (a.status === 'success' || a.status === 'failed')) return false;
      return true;
    });
    const concurrency = Math.min(config.threads || 1, activeAccounts.length || 1, 5, shotsToRun.length);
    addLog(`✅ 配置校验通过：[${config.aiConfig.model}] | 并发 ${concurrency} 个账号 | 共 ${shotsToRun.length} 个分镜`);

    // 将分镜按并发数均匀分片（轮询分配）
    const chunks: IShot[][] = Array.from({ length: concurrency }, () => []);
    shotsToRun.forEach((shot, i) => chunks[i % concurrency].push(shot));

    // 注册模式：账号也按并发数均匀分配，每个 worker 会逐一尝试直到成功
    const accountChunks: IAccount[][] = Array.from({ length: concurrency }, () => []);
    if (config.registerMode) {
      activeAccounts.forEach((acc, i) => accountChunks[i % concurrency].push(acc));
    }

    // 记录哪些 worker（按 label）已被标记为"已注册跳过"
    const skippedWorkers = new Set<string>();

    try {
      const spawnedChildren: Child[] = [];

      for (let idx = 0; idx < concurrency; idx++) {
        const accountForWorker = config.registerMode 
          ? accountChunks[idx] 
          : [activeAccounts[idx]].filter(Boolean);
        const chunkForWorker = chunks[idx];
        if (chunkForWorker.length === 0) continue;

        const payload = { config, accounts: accountForWorker, shots: chunkForWorker };
        const tmpFile = `C:\\Users\\Administrator\\Desktop\\jimengAuto\\.tmp_payload_${Date.now()}_${idx}.json`;
        await writeTextFile(tmpFile, JSON.stringify(payload));

        // Rust 信号量：最多 4 个并发浏览器
        await invoke('acquire_slot');
        addLog(`🟢 [槽位] 获取到并发槽位 (${idx + 1}/${concurrency})`);

        const command = Command.create('run-worker', ['worker/index.js', tmpFile]);
        const firstAccount = accountForWorker[0];
        const accountLabel = firstAccount 
          ? (maskEmail(firstAccount.email) || `账号${idx + 1}`)
          : `Worker${idx + 1}`;
        // 用 idx 作为唯一标识（label 可能重复）
        const workerId = `worker_${idx}`;

        command.on('close', async data => {
          addLog(`[${accountLabel}] 进程结束，退出码: ${data.code}`);
          await invoke('release_slot');
          addLog(`🔵 [槽位] 释放并发槽位`);
          activeProcesses.current = activeProcesses.current.filter(p => p !== child);
          
          // 如果是"已注册跳过"，将 shots 还原为 pending（不标记失败）
          if (skippedWorkers.has(workerId)) {
            const chunkUuids = new Set(chunkForWorker.map(s => s.uuid));
            setShots(prev => prev.map(s => 
              chunkUuids.has(s.uuid) ? { ...s, status: 'pending' } : s
            ));
            addLog(`⏭️ [${accountLabel}] 账号已存在，已将 ${chunkForWorker.length} 个任务还原为待处理`);
          }
          
          if (activeProcesses.current.length === 0) {
            setIsRunning(false);
            setShots(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
          }
        });

        command.on('error', error => {
          addLog(`[${accountLabel}] 进程错误: ${error}`);
        });

        command.stdout.on('data', line => {
          if (!skipNoise(line)) {
            addLog(`[${accountLabel}] ${line}`);
          }
          // 检测注册状态标记 → 更新账号状态
          const regMatch = line.match(/\[STATUS-REG:(ALREADY_EXISTS|SUCCESS):([^\]]+)\]/);
          if (regMatch) {
            const [, regStatus, regEmail] = regMatch;
            if (regStatus === 'ALREADY_EXISTS') {
              skippedWorkers.add(workerId);
              // 标记账号为"已存在"（保留下次跳过）
              setAccounts(prev => prev.map(a => 
                a.email === regEmail ? { ...a, status: 'failed' as const, note: '已注册' } : a
              ));
              console.log(`  ⏭️ 账号已存在: ${regEmail}，标记 worker: ${workerId}`);
            } else if (regStatus === 'SUCCESS') {
              // 注册成功
              setAccounts(prev => prev.map(a => 
                a.email === regEmail ? { ...a, status: 'success' as const, note: '注册成功' } : a
              ));
              console.log(`  ✅ 注册成功: ${regEmail}`);
            }
          }
          const statusMatch = line.match(/\[STATUS:([\w-]+):(success|failed|running)\]/);
          if (statusMatch) {
            const [, uuid, status] = statusMatch;
            setShots(prev => prev.map(s => s.uuid === uuid ? { ...s, status: status as IShot['status'] } : s));
          }
        });

        command.stderr.on('data', line => {
          if (!skipNoise(line)) {
            addLog(`[${accountLabel}][ERR] ${line}`);
          }
        });

        const child = await command.spawn();
        spawnedChildren.push(child);
      }

      activeProcesses.current = spawnedChildren;
    } catch (err) {
      addLog(`启动任务失败: ${String(err)}`);
      setIsRunning(false);
      activeProcesses.current = [];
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
    if (activeProcesses.current.length > 0) {
      addLog(`收到停止指令，正在强制结束 ${activeProcesses.current.length} 个 Playwright 进程...`);
      try {
        await Promise.all(activeProcesses.current.map(p => p.kill().catch(() => {})));
        addLog("已强制停止所有自动化任务。");
      } catch (err) {
        addLog(`强制停止失败: ${String(err)}`);
      }
      setIsRunning(false);
      activeProcesses.current = [];
    } else {
      addLog("当前没有运行中的任务。");
    }
  };

  const completedCount = shots.filter(s => s.status === 'success' || s.status === 'failed').length;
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
              onImportTxt={handleImportAccountsTxt}
              onRefresh={async () => {
                const refreshed = await storeService.getAccounts();
                setAccounts(refreshed);
                addLog('🔄 已刷新账号池');
              }}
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
            <div className="flex-1 overflow-y-auto px-4 py-3 text-xs leading-relaxed space-y-0.5 text-gray-500 antialiased" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
              {logs.map((log, idx) => {
                let colorClass = 'text-gray-500';
                // 错误 / 阻断
                if (log.includes('失败') || log.includes('Error') || log.includes('Fatal') || log.includes('💥') || log.includes('❌') || log.includes('⛔') || log.includes('account_banned')) {
                  colorClass = 'text-red-400';
                // 成功 / 完成
                } else if (log.includes('成功') || log.includes('✅') || log.includes('🎉') || log.includes('注册流程完成')) {
                  colorClass = 'text-emerald-400 font-semibold';
                // 关键发现（验证码、登录、跳转）
                } else if (log.includes('📬') || log.includes('发现验证码') || log.includes('🔓') || log.includes('验证码页面已就绪')) {
                  colorClass = 'text-yellow-300 font-semibold';
                // 警告
                } else if (log.includes('⚠️') || log.includes('🚨') || log.includes('超时') || log.includes('未检测到')) {
                  colorClass = 'text-amber-400';
                // 进度 / 步骤
                } else if (log.includes('👉') || log.includes('▸') || log.includes('Step') || log.includes('第一步') || log.includes('第二步') || log.includes('第三步') || log.includes('第四步') || log.includes('第五步') || log.includes('第六步') || log.includes('第七步') || log.includes('第八步') || log.includes('第九步') || log.includes('第十步') || log.includes('第十一步')) {
                  colorClass = 'text-indigo-300';
                // 系统框架日志（分隔线、初始化）
                } else if (log.includes('===') || log.includes('初始化') || log.includes('启动') || log.includes('【') || log.includes('Agent')) {
                  colorClass = 'text-gray-600 text-[10px]';
                // 普通信息
                } else if (log.includes('📧') || log.includes('⏳') || log.includes('📊') || log.includes('🌐') || log.includes('🔍') || log.includes('🎂') || log.includes('🤖') || log.includes('⚡') || log.includes('🛡️') || log.includes('🟢') || log.includes('🆕') || log.includes('🛑')) {
                  colorClass = 'text-cyan-400/70';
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
