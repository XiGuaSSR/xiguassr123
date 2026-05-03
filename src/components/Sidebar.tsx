import React from 'react';
import { Play, Square, Download, Trash2, Settings, Terminal, Monitor, Mail, Cpu, Save } from 'lucide-react';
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

  return (
    <aside className="w-[320px] bg-[#1a1a24] border-r border-[#2a2a35] flex flex-col h-full shrink-0">
      <div className="p-4 border-b border-[#2a2a35] flex items-center space-x-2">
        <div className="w-6 h-6 rounded bg-blue-600 flex items-center justify-center text-white font-bold text-xs">S</div>
        <h1 className="text-sm font-bold text-gray-200">Seedance 2.0 V3.0 <span className="text-[10px] bg-blue-600 px-1 rounded ml-1">PRO</span></h1>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="p-4 border-b border-[#2a2a35]">
          <h2 className="text-xs text-gray-500 font-semibold mb-3 flex items-center"><Settings className="w-3 h-3 mr-1" /> 运行参数</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">目标账号数</span>
              <input 
                type="number" 
                value={config.targetAccounts} 
                onChange={(e) => setConfig({...config, targetAccounts: Number(e.target.value)})}
                className="w-16 bg-[#23232f] border border-[#333340] rounded px-2 py-1 text-gray-200 text-right outline-none" 
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">并发线程</span>
              <input 
                type="number" 
                value={config.threads} 
                onChange={(e) => setConfig({...config, threads: Number(e.target.value)})}
                className="w-16 bg-[#23232f] border border-[#333340] rounded px-2 py-1 text-gray-200 text-right outline-none" 
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">邮箱服务</span>
              <select 
                value={config.emailService}
                onChange={(e) => setConfig({...config, emailService: e.target.value})}
                className="w-24 bg-[#23232f] border border-[#333340] rounded px-2 py-1 text-gray-200 outline-none text-right"
              >
                <option value="tempmail.lol">tempmail.lol</option>
              </select>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">视频比例</span>
              <select 
                value={config.ratio}
                onChange={(e) => setConfig({...config, ratio: e.target.value})}
                className="w-20 bg-[#23232f] border border-[#333340] rounded px-2 py-1 text-gray-200 outline-none text-right"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="21:9">21:9</option>
                <option value="4:3">4:3</option>
                <option value="3:4">3:4</option>
                <option value="1:1">1:1</option>
              </select>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">生成时长</span>
              <select 
                value={config.duration}
                onChange={(e) => setConfig({...config, duration: e.target.value})}
                className="w-20 bg-[#23232f] border border-[#333340] rounded px-2 py-1 text-gray-200 outline-none text-right"
              >
                {[4,5,6,7,8,9,10,11,12,13,14,15].map(s => (
                  <option key={s} value={`${s}s`}>{s}s</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="p-4 border-b border-[#2a2a35]">
          <h2 className="text-xs text-blue-400 font-semibold mb-3 flex items-center"><Cpu className="w-3 h-3 mr-1" /> 模型配置</h2>
          <div className="space-y-2 text-sm">
            <div className="flex space-x-2">
              <select 
                className="flex-1 bg-[#23232f] border border-[#333340] rounded px-2 py-1.5 text-gray-200 outline-none text-xs"
                value={config.aiConfig?.id || ''}
                onChange={(e) => {
                  if (e.target.value === '') {
                    // 新建模式
                    setConfig({...config, aiConfig: { apiKey: '', baseURL: 'https://api.openai.com/v1', model: '', name: '' }});
                  } else {
                    const selected = savedAiConfigs.find(c => c.id === e.target.value);
                    if (selected) setConfig({...config, aiConfig: selected});
                  }
                }}
              >
                <option value="">-- 手动输入新配置 --</option>
                {savedAiConfigs.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            
            <div className="flex space-x-2 mt-2">
              <input 
                type="text" 
                placeholder="起个名字 (如: DeepSeek 官方)"
                value={config.aiConfig?.name || ''} 
                onChange={(e) => setConfig({...config, aiConfig: {...(config.aiConfig || {apiKey:'', baseURL:'', model:''}), name: e.target.value}})}
                className="flex-1 bg-[#23232f] border border-[#333340] rounded px-2 py-1.5 text-gray-200 outline-none text-xs placeholder-gray-600" 
              />
              <button 
                onClick={handleSaveAiConfig}
                className="px-3 bg-[#2a2a35] hover:bg-[#323240] rounded text-xs text-gray-300 transition-colors flex items-center"
                title="保存到本地"
              >
                <Save className="w-3 h-3 mr-1" /> 保存
              </button>
            </div>

            <div>
              <input 
                type="password" 
                placeholder="API Key (sk-...)"
                value={config.aiConfig?.apiKey || ''} 
                onChange={(e) => setConfig({...config, aiConfig: {...(config.aiConfig || {baseURL:'', model:''}), apiKey: e.target.value}})}
                className="w-full bg-[#23232f] border border-[#333340] rounded px-2 py-1.5 text-gray-200 outline-none text-xs placeholder-gray-600 mt-2 mb-2" 
              />
              <input 
                type="text" 
                placeholder="Base URL (例如: https://api.openai.com/v1)"
                value={config.aiConfig?.baseURL || ''} 
                onChange={(e) => setConfig({...config, aiConfig: {...(config.aiConfig || {apiKey:'', model:''}), baseURL: e.target.value}})}
                className="w-full bg-[#23232f] border border-[#333340] rounded px-2 py-1.5 text-gray-200 outline-none text-xs placeholder-gray-600 mb-2" 
              />
              <div className="flex space-x-2">
                <input 
                  type="text" 
                  placeholder="模型名称 (如: gpt-4o)"
                  value={config.aiConfig?.model || ''} 
                  onChange={(e) => setConfig({...config, aiConfig: {...(config.aiConfig || {apiKey:'', baseURL:''}), model: e.target.value}})}
                  className="flex-1 bg-[#23232f] border border-[#333340] rounded px-2 py-1.5 text-gray-200 outline-none text-xs placeholder-gray-600" 
                />
                <button 
                  onClick={handleTestAI}
                  className="px-3 bg-blue-600 hover:bg-blue-500 rounded text-xs text-white transition-colors flex-shrink-0"
                >
                  测试连通
                </button>
              </div>
              <p className="text-[10px] text-gray-500 mt-2 leading-tight">注: 配置完成后请点击"保存"。</p>
            </div>
          </div>
        </div>

        <div className="p-4 border-b border-[#2a2a35]">
          <label className="flex items-center space-x-2 text-sm text-gray-300 mb-2 cursor-pointer">
            <input 
              type="checkbox" 
              checked={config.showBrowser}
              onChange={(e) => setConfig({...config, showBrowser: e.target.checked})}
              className="form-checkbox rounded bg-[#23232f] border-[#333340] text-blue-500" 
            />
            <span>显示浏览器窗口</span>
          </label>
          <label className="flex items-center space-x-2 text-sm text-gray-300 cursor-pointer">
            <input 
              type="checkbox" 
              checked={config.unattended}
              onChange={(e) => setConfig({...config, unattended: e.target.checked})}
              className="form-checkbox rounded bg-[#23232f] border-[#333340] text-blue-500" 
            />
            <span>无人值守 (自动验证)</span>
          </label>
        </div>

        <div className="p-4 border-b border-[#2a2a35]">
          <h2 className="text-xs text-gray-500 font-semibold mb-3 flex items-center"><Monitor className="w-3 h-3 mr-1" /> 操作</h2>
          <button 
            onClick={onStart}
            disabled={isRunning}
            className={`w-full py-2.5 rounded flex justify-center items-center font-medium text-sm transition-colors mb-2 ${isRunning ? 'bg-[#2a2a35] text-gray-500 cursor-not-allowed' : 'bg-[#4f46e5] hover:bg-[#4338ca] text-white shadow-lg shadow-indigo-500/20'}`}
          >
            <Play className="w-4 h-4 mr-2" /> 开始执行
          </button>
          <button 
            onClick={onStop}
            disabled={!isRunning}
            className={`w-full py-2 rounded flex justify-center items-center text-sm transition-colors mb-2 ${!isRunning ? 'bg-[#2a2a35] text-gray-500 cursor-not-allowed' : 'bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30'}`}
          >
            <Square className="w-4 h-4 mr-2" /> 停止
          </button>
          <div className="flex space-x-2">
            <button className="flex-1 py-1.5 bg-[#2a2a35] hover:bg-[#323240] text-gray-300 rounded flex justify-center items-center text-sm transition-colors">
              <Download className="w-3.5 h-3.5 mr-1" /> 导出
            </button>
            <button 
              onClick={onClearLogs}
              className="flex-1 py-1.5 bg-[#2a2a35] hover:bg-[#323240] hover:text-red-400 text-gray-300 rounded flex justify-center items-center text-sm transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" /> 清空日志
            </button>
          </div>
        </div>

        <div className="p-4 border-b border-[#2a2a35]">
          <div className="flex justify-between items-end mb-2">
            <h2 className="text-xs text-gray-500 font-semibold flex items-center">主重进度</h2>
            <span className="text-sm font-medium text-gray-200">0 / 0</span>
          </div>
          <div className="w-full h-1.5 bg-[#2a2a35] rounded-full overflow-hidden">
            <div className="h-full bg-blue-500" style={{ width: `${progressPercent}%` }}></div>
          </div>
        </div>
      </div>

    </aside>
  );
};
