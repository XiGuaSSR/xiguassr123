import React from 'react';
import { Play, Square, Download, Trash2, Settings, Terminal, Monitor, Mail } from 'lucide-react';
import { IAppConfig } from '../types';

interface SidebarProps {
  isRunning: boolean;
  onStart: () => void;
  onStop: () => void;
  logs: string[];
  progressPercent: number;
  config: IAppConfig;
  setConfig: React.Dispatch<React.SetStateAction<IAppConfig>>;
}

export const Sidebar: React.FC<SidebarProps> = ({ isRunning, onStart, onStop, logs, progressPercent, config, setConfig }) => {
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
            <button className="flex-1 py-1.5 bg-[#2a2a35] hover:bg-[#323240] text-gray-300 rounded flex justify-center items-center text-sm transition-colors">
              <Trash2 className="w-3.5 h-3.5 mr-1" /> 清空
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

      <div className="h-48 border-t border-[#2a2a35] flex flex-col bg-[#14141c]">
        <h2 className="text-xs text-gray-500 font-semibold p-2 border-b border-[#2a2a35] flex items-center bg-[#1a1a24]">
          <Terminal className="w-3 h-3 mr-1" /> 运行日志
        </h2>
        <div className="flex-1 overflow-y-auto p-2 font-mono text-[11px] space-y-1 text-gray-400">
          {logs.slice().reverse().map((log, idx) => (
            <div key={idx} className={log.includes('失败') || log.includes('Error') || log.includes('停止') ? 'text-red-400' : 'text-gray-400 break-words'}>
              {log}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};
