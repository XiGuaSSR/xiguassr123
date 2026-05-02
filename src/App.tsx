import React, { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { readTextFile } from '@tauri-apps/plugin-fs';
import { Command } from '@tauri-apps/plugin-shell';
import './App.css';

interface IShot {
  uuid: string;
  imagePath: string;
  prompt: string;
  status: 'pending' | 'running' | 'success' | 'failed';
  optimizedPrompt?: string;
  log?: string;
}

export default function App() {
  const [shots, setShots] = useState<IShot[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);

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
        const parsed = JSON.parse(fileContent);
        
        let importedShots: IShot[] = [];
        if (Array.isArray(parsed)) {
          importedShots = parsed.map((item, index) => ({
            uuid: item.uuid || `UUID_${index + 1}`,
            imagePath: item.imagePath || '',
            prompt: item.prompt || '',
            status: 'pending'
          }));
        }
        
        setShots(importedShots);
        addLog(`成功导入配置: ${filePath}，共 ${importedShots.length} 个分镜。`);
      }
    } catch (err) {
      addLog(`导入 JSON 失败: ${String(err)}`);
    }
  };

  const handleStartTask = async () => {
    if (shots.length === 0) {
      addLog("没有可执行的分镜任务，请先导入配置。");
      return;
    }
    setIsRunning(true);
    addLog("启动 Playwright 自动化任务...");
    
    try {
      // TODO: 这里的相对路径可以根据实际 Sidecar 或 Node 脚本路径进行调整
      // 假设我们使用 tauri-plugin-shell 直接调用 node 运行本地 worker
      const command = Command.create('run-worker', [
        JSON.stringify(shots)
      ]);
      
      command.on('close', data => {
        addLog(`任务进程结束，退出码: ${data.code}`);
        setIsRunning(false);
      });
      
      command.on('error', error => {
        addLog(`进程错误: ${error}`);
        setIsRunning(false);
      });
      
      command.stdout.on('data', line => addLog(`[Worker] ${line}`));
      command.stderr.on('data', line => addLog(`[Worker Error] ${line}`));

      await command.spawn();
    } catch (err) {
      addLog(`启动任务失败: ${String(err)}`);
      setIsRunning(false);
    }
  };

  const completedCount = shots.filter(s => s.status === 'success').length;
  const progressPercent = shots.length > 0 ? Math.round((completedCount / shots.length) * 100) : 0;

  return (
    <div className="flex h-screen overflow-hidden bg-[#121212] text-zinc-100 font-sans">
      {/* 左侧导航栏 */}
      <aside className="w-64 bg-[#0a0a0a] border-r border-zinc-800/60 flex flex-col">
        <div className="p-6 border-b border-zinc-800/60">
          <h1 className="text-xl font-bold tracking-wider bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">JIMENG AUTO</h1>
        </div>
        <nav className="flex-1 py-4">
          <ul className="space-y-1">
            {['项目导入', '账号管理', '任务列表', '运行日志', '全局设置'].map((item, idx) => (
              <li key={idx}>
                <a href="#" className={`block px-6 py-3 hover:bg-zinc-800/50 transition-colors ${idx === 2 ? 'bg-zinc-800/50 text-blue-400 border-r-2 border-blue-500' : 'text-zinc-400'}`}>
                  {item}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="flex-1 flex flex-col">
        {/* 顶部状态栏 */}
        <header className="h-14 bg-[#121212] border-b border-zinc-800/60 flex items-center px-6 justify-between shrink-0">
          <div className="flex items-center space-x-6">
            <div className="flex items-center space-x-2">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
              <span className="text-sm text-zinc-400">活动账号: account_01</span>
            </div>
            <div className="text-sm text-zinc-400 flex items-center space-x-2">
              <span>并发线程: 2</span>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <div className="text-sm text-zinc-400">总进度 {progressPercent}%</div>
            <div className="w-48 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${progressPercent}%` }}></div>
            </div>
          </div>
        </header>

        {/* 主体区域 */}
        <div className="flex-1 flex overflow-hidden">
          {/* 中部主视图 (分镜列表) */}
          <main className="flex-1 overflow-y-auto p-6 bg-[#121212]">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-medium text-zinc-200">分镜列表</h2>
              <button 
                onClick={handleImportJSON}
                className="text-sm bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 rounded-lg text-zinc-300 transition-colors border border-zinc-700">
                导入 JSON
              </button>
            </div>
            
            {shots.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-zinc-500 space-y-4">
                <svg className="w-12 h-12 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <p>请点击右上角导入包含分镜配置的 JSON 文件</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-6">
                {shots.map((shot, idx) => (
                  <div key={shot.uuid} className={`bg-[#1a1a1a] rounded-xl border ${shot.status === 'running' ? 'border-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,0.1)]' : 'border-zinc-800'} overflow-hidden hover:border-zinc-700 transition-all cursor-pointer group`}>
                    <div className="aspect-video bg-zinc-900/50 flex items-center justify-center relative overflow-hidden">
                      <span className="text-zinc-600 text-xs px-4 text-center break-all">{shot.imagePath || '无关联图片'}</span>
                      {shot.status === 'running' && <div className="absolute inset-0 border-2 border-blue-500/20 rounded-t-xl pointer-events-none"></div>}
                    </div>
                    <div className="p-4">
                      <div className="flex justify-between items-start mb-3">
                        <h3 className="font-medium text-sm text-zinc-200 group-hover:text-blue-400 transition-colors" title={shot.uuid}>Shot_{String(idx + 1).padStart(3, '0')}</h3>
                        <span className={`text-xs px-2 py-1 rounded-md ${
                          shot.status === 'running' ? 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20' : 
                          shot.status === 'success' ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 
                          shot.status === 'failed' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 
                          'bg-zinc-800 text-zinc-500'}`}>
                          {shot.status === 'running' ? '处理中' : shot.status === 'success' ? '已完成' : shot.status === 'failed' ? '失败' : '等待中'}
                        </span>
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs text-zinc-500 line-clamp-2">
                          <span className="text-zinc-400">提示词: </span>
                          {shot.prompt || '暂无内容'}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </main>

          {/* 右侧配置面板 */}
          <aside className="w-80 bg-[#0a0a0a] border-l border-zinc-800/60 p-6 overflow-y-auto shrink-0">
            <h2 className="text-lg font-medium mb-6 text-zinc-200">参数配置</h2>
            <div className="space-y-6">
              <div>
                <label className="block text-sm text-zinc-400 mb-2">模型选择</label>
                <select className="w-full bg-[#121212] border border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all">
                  <option>Jimeng Pro V2</option>
                  <option>Jimeng Anime V1</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-zinc-400 mb-2">画面比例</label>
                <div className="grid grid-cols-3 gap-2">
                  <button className="bg-blue-500/10 text-blue-400 border border-blue-500/30 rounded-lg py-2 text-sm hover:bg-blue-500/20 transition-colors">16:9</button>
                  <button className="bg-[#121212] text-zinc-400 border border-zinc-800 rounded-lg py-2 text-sm hover:border-zinc-700 transition-colors">9:16</button>
                  <button className="bg-[#121212] text-zinc-400 border border-zinc-800 rounded-lg py-2 text-sm hover:border-zinc-700 transition-colors">1:1</button>
                </div>
              </div>
              <div>
                <label className="block text-sm text-zinc-400 mb-2">风格滤镜</label>
                <input type="text" placeholder="输入风格词，例如: 赛博朋克" className="w-full bg-[#121212] border border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all placeholder:text-zinc-600" />
              </div>
              
              <div className="pt-6 border-t border-zinc-800/60 mt-6">
                <h3 className="text-sm font-medium text-zinc-300 mb-4">高级选项</h3>
                <label className="flex items-center space-x-3 cursor-pointer">
                  <input type="checkbox" className="form-checkbox h-4 w-4 text-blue-500 rounded border-zinc-700 bg-zinc-900 focus:ring-blue-500 focus:ring-offset-zinc-900" defaultChecked />
                  <span className="text-sm text-zinc-400">启用自动重试 (最多3次)</span>
                </label>
              </div>
            </div>
          </aside>
        </div>

        {/* 底部悬浮控制台 */}
        <footer className="h-48 bg-[#0a0a0a] border-t border-zinc-800/60 flex flex-col shrink-0">
          <div className="flex items-center justify-between px-6 py-2.5 border-b border-zinc-800/60 bg-[#0a0a0a]">
            <div className="flex items-center space-x-2">
              <div className="w-1.5 h-4 bg-blue-500 rounded-full"></div>
              <h3 className="text-sm font-medium text-zinc-300">系统日志</h3>
            </div>
            <div className="flex space-x-3">
              <button className="px-4 py-1.5 bg-[#121212] border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-sm rounded-lg transition-colors">暂停</button>
              <button className="px-4 py-1.5 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 text-sm rounded-lg transition-colors">停止</button>
              <button 
                onClick={handleStartTask}
                disabled={isRunning || shots.length === 0}
                className={`px-6 py-1.5 text-white text-sm rounded-lg font-medium transition-all ${isRunning || shots.length === 0 ? 'bg-zinc-700 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500 shadow-[0_0_15px_rgba(37,99,235,0.3)]'}`}>
                {isRunning ? '运行中...' : '开始任务'}
              </button>
            </div>
          </div>
          <div className="flex-1 p-4 font-mono text-[13px] text-zinc-500 overflow-y-auto space-y-1.5 bg-[#050505] flex flex-col-reverse">
            {logs.slice().reverse().map((log, i) => (
              <div key={i} className={log.includes('失败') || log.includes('Error') ? 'text-red-400' : log.includes('成功') ? 'text-green-400' : 'text-zinc-400'}>
                {log}
              </div>
            ))}
            <div className="text-blue-400">[{new Date().toLocaleTimeString()}] 系统初始化完成。Sidecar 引擎准备就绪。</div>
          </div>
        </footer>
      </div>
    </div>
  );
}
