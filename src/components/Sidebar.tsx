import React from 'react';
import { Play, Square, Download, Trash2, Settings, Terminal, Monitor, Mail, Cpu, Save, Zap, Clapperboard, Globe } from 'lucide-react';
import { Command } from '@tauri-apps/plugin-shell';
import { IAppConfig, IAiConfig } from '../types';
import { storeService } from '../services/storeService';

interface SidebarProps {
  isRunning: boolean;
  onStart: () => void;
  onStop: () => void;
  logs: string[];
  progressPercent: number;
  config: IAppConfig;
  setConfig: React.Dispatch<React.SetStateAction<IAppConfig>>;
  onAddLog: (msg: string) => void;
  savedAiConfigs: IAiConfig[];
  setSavedAiConfigs: React.Dispatch<React.SetStateAction<IAiConfig[]>>;
  onClearLogs: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isRunning, onStart, onStop, logs, progressPercent,
  config, setConfig, onAddLog, savedAiConfigs, setSavedAiConfigs, onClearLogs
}) => {
  const handleTestAI = async () => {
    if (!config.aiConfig?.apiKey) {
      onAddLog('⚠️ 测试中断: 请先输入 API Key');
      return;
    }
    try {
      onAddLog('发起 AI 连通性测试...');
      // 容错处理：自动去掉用户不小心多填的 /chat/completions
      let baseUrl = config.aiConfig.baseURL || 'https://api.openai.com/v1';
      baseUrl = baseUrl.replace(/\/chat\/completions\/?$/, '');

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${config.aiConfig.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: config.aiConfig.model || 'gpt-4o',
          messages: [{ role: 'user', content: 'test' }],
          max_tokens: 1
        })
      });

      if (res.ok) {
        onAddLog(`✅ AI 连通测试成功！模型 [${config.aiConfig.model || 'gpt-4o'}] 响应正常。`);
      } else {
        const errData = await res.text();
        onAddLog(`❌ 连通失败: HTTP ${res.status} - ${errData}`);
      }
    } catch (err) {
      onAddLog(`❌ 连通异常: ${String(err)}`);
    }
  };

  const handleSaveAiConfig = async () => {
    if (!config.aiConfig?.apiKey || !config.aiConfig?.model || !config.aiConfig?.name) {
      onAddLog('⚠️ 保存失败: 必须填写配置名称、API Key 和模型名称。');
      return;
    }

    try {
      let updatedConfigs = [...savedAiConfigs];

      if (config.aiConfig.id) {
        // 更新已有
        const index = updatedConfigs.findIndex(c => c.id === config.aiConfig!.id);
        if (index >= 0) {
          updatedConfigs[index] = { ...config.aiConfig };
        } else {
          updatedConfigs.push({ ...config.aiConfig });
        }
      } else {
        // 新建
        const newConfig = {
          ...config.aiConfig,
          id: 'ai_' + Date.now().toString()
        };
        updatedConfigs.push(newConfig);
        setConfig({ ...config, aiConfig: newConfig });
      }

      await storeService.saveAiConfigs(updatedConfigs);
      setSavedAiConfigs(updatedConfigs);
      onAddLog(`✅ 已保存模型配置: ${config.aiConfig.name}`);
    } catch (err) {
      onAddLog(`❌ 保存配置失败: ${String(err)}`);
    }
  };

  const handleTestProxy = async () => {
    const proxy = (config.globalProxy || '').trim();
    if (!proxy) {
      onAddLog('⚠️ 代理测试中断: 请先填写全局代理地址');
      return;
    }

    try {
      onAddLog(`🌐 开始测试代理出口: ${proxy}`);
      const cmd = Command.create('run-worker', ['worker/test-proxy.js', proxy]);
      const output = await cmd.execute();
      const [ip, countryCode, timezoneId, source] = output.stdout.trim().split('|');

      if (!ip || !timezoneId) {
        throw new Error(`unexpected proxy response: ${output.stdout.trim()}`);
      }

      onAddLog(`✅ 代理出口正常: IP ${ip} | 国家 ${countryCode || 'unknown'} | 时区 ${timezoneId} | 来源 ${source || 'unknown'}`);
    } catch (err) {
      onAddLog(`❌ 代理测试失败: ${String(err)}`);
    }
  };

  return (
    <aside className="w-[285px] bg-gradient-to-b from-[#0e0e1a] to-[#0a0a14] border-r border-white/[0.06] flex flex-col h-full shrink-0">
      {/* Logo */}
      <div className="relative h-24 w-full overflow-hidden shrink-0 flex flex-col justify-center items-center group">
        {/* 底层平滑色 */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#16162c] to-transparent opacity-50"></div>

        {/* 旋转的动态极光渐变 */}
        <div className="absolute top-[-50%] left-[-25%] w-[150%] h-[200%] bg-[conic-gradient(from_0deg_at_50%_50%,rgba(99,102,241,0.2)_0deg,rgba(168,85,247,0.2)_120deg,rgba(56,189,248,0.2)_240deg,rgba(99,102,241,0.2)_360deg)] animate-[spin_8s_linear_infinite] blur-[40px] mix-blend-screen opacity-70"></div>

        {/* 底部过渡遮罩，消除割裂感 */}
        <div className="absolute bottom-0 left-0 w-full h-1/2 bg-gradient-to-t from-[#0e0e1a] to-transparent"></div>

        {/* 内容层 */}
        <div className="relative z-10 flex flex-col items-center mt-1">
          <h1 className="text-[22px] font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-br from-white via-indigo-100 to-purple-300 flex items-center drop-shadow-sm mb-1.5 transition-all group-hover:scale-105 duration-300">
            Seedance 2.0
            <span className="ml-2 text-[10px] text-white bg-gradient-to-r from-indigo-500 to-purple-600 px-2 py-0.5 rounded-md font-bold shadow-[0_0_15px_rgba(139,92,246,0.4)] uppercase tracking-widest animate-logo-breathe">
              Auto
            </span>
          </h1>
          <p className="text-[9px] text-indigo-200/60 tracking-[0.2em] font-medium uppercase">
            v3.0 · 全自动化生成
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* 运行参数 */}
        <div className="p-4 border-b border-white/[0.06]">
          <h2 className="text-[10px] uppercase tracking-widest text-indigo-400/70 font-semibold mb-3 flex items-center">
            <Settings className="w-3 h-3 mr-1.5" /> 运行参数
          </h2>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">并发线程</span>
              <input
                type="number"
                value={config.threads}
                onChange={(e) => setConfig({ ...config, threads: Number(e.target.value) })}
                className="input-field w-14 text-right text-xs"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">视频比例</span>
              <select
                value={config.ratio}
                onChange={(e) => setConfig({ ...config, ratio: e.target.value })}
                className="input-field w-20 text-center text-xs appearance-none pr-6 bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23a1a1aa%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E')] bg-[length:12px_12px] bg-[position:right_8px_center] bg-no-repeat"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="21:9">21:9</option>
                <option value="4:3">4:3</option>
                <option value="3:4">3:4</option>
                <option value="1:1">1:1</option>
              </select>
            </div>
          </div>
        </div>

        {/* 模型配置 */}
        <div className="p-4 border-b border-white/[0.06]">
          <h2 className="text-[10px] uppercase tracking-widest text-cyan-400/70 font-semibold mb-3 flex items-center">
            <Cpu className="w-3 h-3 mr-1.5" /> 模型配置
          </h2>
          <div className="space-y-2 text-xs">
            <select
              className="input-field w-full text-xs appearance-none pr-8 bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23a1a1aa%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E')] bg-[length:14px_14px] bg-[position:right_10px_center] bg-no-repeat"
              value={config.aiConfig?.id || ''}
              onChange={(e) => {
                if (e.target.value === '') {
                  setConfig({ ...config, aiConfig: { apiKey: '', baseURL: 'https://api.openai.com/v1', model: '', name: '' } });
                } else {
                  const selected = savedAiConfigs.find(c => c.id === e.target.value);
                  if (selected) setConfig({ ...config, aiConfig: selected });
                }
              }}
            >
              <option value="">-- 手动输入新配置 --</option>
              {savedAiConfigs.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>

            <div className="flex items-center space-x-2 mt-2">
              <input
                type="text"
                placeholder="配置名称"
                value={config.aiConfig?.name || ''}
                onChange={(e) => setConfig({ ...config, aiConfig: { ...(config.aiConfig || { apiKey: '', baseURL: '', model: '' }), name: e.target.value } })}
                className="input-field flex-1 min-w-0 text-xs"
              />
              <button
                onClick={handleSaveAiConfig}
                className="shrink-0 whitespace-nowrap px-4 py-1.5 bg-gradient-to-br from-indigo-500 to-purple-600 hover:opacity-90 active:scale-95 text-white border-none rounded-lg text-xs font-medium transition-all flex items-center shadow-lg shadow-indigo-500/30 hover:shadow-indigo-500/50"
              >
                <Save className="w-3.5 h-3.5 mr-1.5" /> 保存
              </button>
            </div>

            <input
              type="password"
              placeholder="API Key"
              value={config.aiConfig?.apiKey || ''}
              onChange={(e) => setConfig({ ...config, aiConfig: { ...(config.aiConfig || { baseURL: '', model: '', name: '' }), apiKey: e.target.value } })}
              className="input-field w-full text-xs"
            />
            <input
              type="text"
              placeholder="Base URL"
              value={config.aiConfig?.baseURL || ''}
              onChange={(e) => setConfig({ ...config, aiConfig: { ...(config.aiConfig || { apiKey: '', model: '', name: '' }), baseURL: e.target.value } })}
              className="input-field w-full text-xs"
            />
            <div className="flex items-center space-x-2">
              <input
                type="text"
                placeholder="模型名称"
                value={config.aiConfig?.model || ''}
                onChange={(e) => setConfig({ ...config, aiConfig: { ...(config.aiConfig || { apiKey: '', baseURL: '', name: '' }), model: e.target.value } })}
                className="input-field flex-1 min-w-0 text-xs"
              />
              <button
                onClick={handleTestAI}
                className="shrink-0 whitespace-nowrap px-4 py-1.5 bg-gradient-to-br from-cyan-500 to-blue-600 hover:opacity-90 active:scale-95 text-white border-none rounded-lg text-xs font-medium transition-all flex items-center shadow-lg shadow-cyan-500/30 hover:shadow-cyan-500/50"
              >
                <Zap className="w-3.5 h-3.5 mr-1.5" /> 测试
              </button>
            </div>
            <input
              type="text"
              placeholder="视觉模型（可选，不填则用上方模型，建议 haiku/mini 等轻量模型）"
              value={config.aiConfig?.visionModel || ''}
              onChange={(e) => setConfig({ ...config, aiConfig: { ...(config.aiConfig || { apiKey: '', baseURL: '', model: '', name: '' }), visionModel: e.target.value } })}
              className="input-field w-full text-xs mt-2"
            />
            <p className="text-[10px] text-gray-600 leading-tight">注: 配置完成后请点击"保存"。</p>
          </div>
        </div>

        {/* 选项 */}
        <div className="p-4 border-b border-white/[0.06]">
          <label className="flex items-center space-x-2.5 text-xs text-gray-300 mb-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.showBrowser}
              onChange={(e) => setConfig({ ...config, showBrowser: e.target.checked })}
              className="w-3.5 h-3.5 rounded bg-[#0f0f1a] border-indigo-500/30 text-indigo-500 focus:ring-indigo-500/30"
            />
            <span className="group-hover:text-white transition-colors">显示浏览器窗口</span>
          </label>
          <label className="flex items-center space-x-2.5 text-xs text-gray-300 mb-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.unattended}
              onChange={(e) => setConfig({ ...config, unattended: e.target.checked })}
              className="w-3.5 h-3.5 rounded bg-[#0f0f1a] border-indigo-500/30 text-indigo-500 focus:ring-indigo-500/30"
            />
            <span className="group-hover:text-white transition-colors">无人值守 (自动验证)</span>
          </label>
          {/* 注册模式 */}
          <label className="flex items-center space-x-2.5 text-xs text-gray-300 mb-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.registerMode || false}
              onChange={(e) => setConfig({ ...config, registerMode: e.target.checked })}
              className="w-3.5 h-3.5 rounded bg-[#0f0f1a] border-amber-500/30 text-amber-500 focus:ring-amber-500/30"
            />
            <span className="group-hover:text-white transition-colors">注册模式（新账号注册）</span>
          </label>
          {config.registerMode && (
            <p className="text-[9px] text-amber-400/60 mb-2 ml-6 leading-tight">⚠️ 启用后跳过登录，走注册流程创建新账号</p>
          )}
          {/* 驱动模式切换 */}
          <div className="mt-1">
            <p className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">驱动模式</p>
            <div className="flex rounded-lg overflow-hidden border border-white/[0.08] text-xs">
              <button
                onClick={() => setConfig({ ...config, driverMode: 'dom' })}
                className={`flex-1 py-1.5 font-medium transition-all ${config.driverMode !== 'vision' ? 'bg-indigo-600 text-white' : 'bg-white/[0.03] text-gray-500 hover:text-gray-300'}`}
              >
                ⚡ 极速DOM
              </button>
              <button
                onClick={() => setConfig({ ...config, driverMode: 'vision' })}
                className={`flex-1 py-1.5 font-medium transition-all ${config.driverMode === 'vision' ? 'bg-cyan-600 text-white' : 'bg-white/[0.03] text-gray-500 hover:text-gray-300'}`}
              >
                👁️ 视觉Agent
              </button>
            </div>
            <p className="text-[9px] text-gray-600 mt-1 leading-tight">
              {config.driverMode === 'vision' ? '视觉Agent：截图驱动，适应任意UI变化，消耗更多Token' : '极速DOM：直接操作元素，速度快，Token消耗低'}
            </p>
          </div>

          <div className="mt-3">
            <p className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">浏览器模式</p>
            <div className="flex rounded-lg overflow-hidden border border-white/[0.08] text-xs">
              <button
                onClick={() => setConfig({ ...config, browserEngine: 'chromium' })}
                className={`flex-1 py-1.5 font-medium transition-all ${(config.browserEngine || 'chromium') === 'chromium' ? 'bg-indigo-600 text-white' : 'bg-white/[0.03] text-gray-500 hover:text-gray-300'}`}
              >
                内置 Chromium
              </button>
              <button
                onClick={() => setConfig({ ...config, browserEngine: 'chrome' })}
                className={`flex-1 py-1.5 font-medium transition-all ${config.browserEngine === 'chrome' ? 'bg-cyan-600 text-white' : 'bg-white/[0.03] text-gray-500 hover:text-gray-300'}`}
              >
                本机 Chrome
              </button>
            </div>
            <p className="text-[9px] text-gray-600 mt-1 leading-tight">
              本机 Chrome 更接近手动浏览器；内置 Chromium 与本机手动登录不是同一浏览器身份。
            </p>
          </div>

          {(config.browserEngine || 'chromium') === 'chrome' && (
            <div className="mt-3">
              <p className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">Chrome 路径</p>
              <input
                type="text"
                placeholder="例如：C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
                value={config.chromePath || ''}
                onChange={(e) => setConfig({ ...config, chromePath: e.target.value })}
                className="input-field w-full text-xs"
              />
              <p className="text-[9px] text-gray-600 mt-1 leading-tight">
                请手动填写本机 `chrome.exe` 的完整路径。留空则会回退到内置 Chromium。
              </p>
            </div>
          )}

          {/* 全局代理设置 */}
          <div className="mt-4 pt-3 border-t border-white/[0.06]">
            <h2 className="text-[10px] uppercase tracking-widest text-emerald-400/70 font-semibold mb-2.5 flex items-center">
              <Globe className="w-3 h-3 mr-1.5" /> 网络代理
            </h2>
            <div className="flex flex-col space-y-2">
              <input
                type="text"
                placeholder="如: http://127.0.0.1:7890"
                value={config.globalProxy || ''}
                onChange={(e) => setConfig({ ...config, globalProxy: e.target.value })}
                className="input-field w-full min-w-0 text-xs text-emerald-200/90"
              />
              <div className="flex flex-col space-y-2">
                <button
                  onClick={async () => {
                    try {
                      onAddLog('🔍 正在尝试读取系统代理设置...');
                      const cmd = Command.create('powershell', [
                        '-Command',
                        '(Get-ItemProperty -Path "Registry::HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings").ProxyServer'
                      ]);
                      const output = await cmd.execute();
                      const proxyStr = output.stdout.trim();
                      if (proxyStr) {
                        const formatted = proxyStr.includes('http') ? proxyStr : `http://${proxyStr}`;
                        // 存活检测：验证代理端口是否可达
                        onAddLog(`🔍 检测到注册表代理: ${formatted}，正在验证连通性...`);
                        try {
                          const hostPort = proxyStr.includes(':') ? proxyStr : '127.0.0.1:8080';
                          const [host, port] = hostPort.includes('://') 
                            ? hostPort.split('://')[1].split(':')
                            : hostPort.split(':');
                          const testCmd = Command.create('powershell', [
                            '-Command',
                            `(Test-NetConnection -ComputerName ${host} -Port ${port || '7890'} -WarningAction SilentlyContinue).TcpTestSucceeded`
                          ]);
                          const testOutput = await testCmd.execute();
                          if (testOutput.stdout.trim() === 'True') {
                            setConfig({ ...config, globalProxy: formatted });
                            onAddLog(`✅ 代理存活，已填入: ${formatted}`);
                          } else {
                            onAddLog(`⚠️ 注册表代理 ${formatted} 端口不通（代理软件可能已关闭），请手动确认后填入。`);
                          }
                        } catch {
                          onAddLog(`⚠️ 无法验证代理连通性，已填入注册表值: ${formatted}`);
                          setConfig({ ...config, globalProxy: formatted });
                        }
                      } else {
                        onAddLog('⚠️ 未检测到系统代理，可能是代理软件未开启或使用了TUN网卡模式。');
                      }
                    } catch (e) {
                      onAddLog(`❌ 获取系统代理失败: ${String(e)}`);
                    }
                  }}
                  className="w-full px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-lg text-xs font-medium transition-all active:scale-95"
                >
                  点击获取
                </button>
                <button
                  onClick={handleTestProxy}
                  className="w-full px-3 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded-lg text-xs font-medium transition-all active:scale-95"
                >
                  测试代理
                </button>
              </div>
              <p className="text-[9px] text-gray-500 leading-tight">
                Playwright 默认不走系统代理。设置此项将强制所有账号强制走该代理池。
              </p>
            </div>
          </div>
        </div>


        {/* 操作 */}
        <div className="p-4 border-b border-white/[0.06]">
          {isRunning && (
            <div className="mb-3 px-3 py-2 bg-indigo-500/10 border border-indigo-500/20 rounded-lg flex items-center text-xs text-indigo-300 animate-float-in">
              <span className="w-2 h-2 rounded-full bg-indigo-400 mr-2 animate-pulse-dot"></span>
              自动化运行中...
            </div>
          )}
          <button
            onClick={onStart}
            disabled={isRunning}
            className={`w-full flex justify-center items-center text-sm mb-2.5 py-2.5 rounded-xl font-bold transition-all active:scale-[0.98] shadow-lg
              ${isRunning
                ? 'bg-white/[0.05] text-gray-500 cursor-not-allowed border border-white/[0.05] shadow-none'
                : 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white hover:shadow-indigo-500/40 hover:opacity-90 border-none'
              }`}
          >
            <Play className="w-4 h-4 mr-2" /> 开始执行
          </button>
          <button
            onClick={onStop}
            disabled={!isRunning}
            className={`w-full py-2 rounded-lg flex justify-center items-center text-xs transition-all active:scale-[0.98] mb-2.5 
              ${!isRunning
                ? 'bg-white/[0.03] text-gray-600 cursor-not-allowed border border-white/[0.04]'
                : 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20'
              }`}
          >
            <Square className="w-3.5 h-3.5 mr-1.5" /> 停止
          </button>
          <div className="flex space-x-2">
            <button className="flex-1 py-1.5 bg-white/[0.03] hover:bg-white/[0.06] text-gray-400 hover:text-gray-200 rounded-lg flex justify-center items-center text-xs transition-all border border-white/[0.04]">
              <Download className="w-3 h-3 mr-1" /> 导出
            </button>
            <button
              onClick={onClearLogs}
              className="flex-1 py-1.5 bg-white/[0.03] hover:bg-red-500/10 text-gray-400 hover:text-red-400 rounded-lg flex justify-center items-center text-xs transition-all border border-white/[0.04]"
            >
              <Trash2 className="w-3 h-3 mr-1" /> 清空日志
            </button>
          </div>
        </div>

        {/* 进度 */}
        <div className="p-4">
          <div className="flex justify-between items-end mb-2">
            <h2 className="text-[10px] uppercase tracking-widest text-gray-500 font-semibold">任务进度</h2>
            <span className="text-xs font-semibold text-gray-300">{progressPercent}%</span>
          </div>
          <div className="w-full h-1.5 bg-white/[0.04] rounded-full overflow-hidden">
            <div className="progress-bar h-full" style={{ width: `${progressPercent}%` }}></div>
          </div>
        </div>
      </div>
    </aside>
  );
};
