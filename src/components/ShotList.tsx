import React, { useState, useEffect } from 'react';
import { IShot } from '../types';
import { FolderUp, Plus, Download, Trash2, LayoutGrid, CheckCircle, Play, ImageIcon } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';

// 本地图片缩略图组件
const ThumbnailImg: React.FC<{ path: string; index: number }> = ({ path, index }) => {
  const [failed, setFailed] = useState(false);
  // 直接用 convertFileSrc 转换本地路径为 asset 协议 URL
  const src = convertFileSrc(path);

  if (failed) {
    const fileName = path.split(/[/\\]/).pop() || '?';
    return (
      <div className="w-12 h-12 rounded bg-[#23232f] border border-red-500/30 flex items-center justify-center" title={path}>
        <span className="text-[8px] text-red-400 text-center leading-tight px-0.5 truncate">{fileName}</span>
      </div>
    );
  }

  return (
    <img 
      src={src} 
      alt={`ref-${index}`} 
      className="w-12 h-12 object-cover rounded bg-black/50 border border-[#333340]" 
      onError={() => setFailed(true)}
    />
  );
};

interface ShotListProps {
  shots: IShot[];
  onImport: () => void;
  onGenerateSingle: (shot: IShot) => void;
  onDeleteShot: (uuid: string) => void;
  onClearShots: () => void;
  isRunning: boolean;
}

export const ShotList: React.FC<ShotListProps> = ({ shots, onImport, onGenerateSingle, onDeleteShot, onClearShots, isRunning }) => {
  return (
    <div className="w-[450px] flex flex-col bg-[#16161f] shrink-0">
      <div className="p-4 border-b border-[#2a2a35] flex justify-between items-center bg-[#1a1a24]">
        <div className="flex items-center space-x-2">
          <h2 className="text-sm font-semibold text-gray-200">自动化分镜</h2>
          <span className="bg-[#2a2a35] text-blue-400 text-[10px] px-2 py-0.5 rounded-full font-bold">{shots.length}</span>
        </div>
        <div className="flex space-x-2">
          <button className="text-gray-400 hover:text-white px-2 py-1 rounded flex items-center text-xs transition-colors">
            <CheckCircle className="w-3 h-3 mr-1" /> 检测状态
          </button>
          <button 
            onClick={onClearShots}
            className="text-red-400 hover:text-red-300 px-2 py-1 rounded flex items-center text-xs transition-colors"
          >
            <Trash2 className="w-3 h-3 mr-1" /> 删除选中
          </button>
          <button 
            onClick={onImport}
            className="bg-[#2a2a35] border border-blue-500/50 hover:bg-[#323240] text-blue-400 px-3 py-1 rounded text-xs font-medium flex items-center transition-all shadow-[0_0_10px_rgba(59,130,246,0.1)]"
          >
            <FolderUp className="w-3.5 h-3.5 mr-1 text-yellow-400" /> 导入自动化项目
          </button>
        </div>
      </div>

      <div className="flex justify-end px-4 py-2 bg-[#16161f] border-b border-[#2a2a35] text-xs text-gray-500 space-x-4">
        <span>音效设计</span>
        <span>人脸替换</span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {shots.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-gray-500 border-2 border-dashed border-[#2a2a35] rounded-xl">
            <LayoutGrid className="w-10 h-10 mb-2 opacity-20" />
            <p className="text-sm">点击右上角导入分镜项目</p>
          </div>
        ) : (
          shots.map((shot, idx) => {
            return (
              <div key={shot.uuid} className="bg-[#1a1a24] border border-[#2a2a35] rounded-lg overflow-hidden flex shadow-lg">
                {/* 左侧内容区 */}
                <div className="flex-1 p-3 flex flex-col justify-between">
                  <div className="flex space-x-3 mb-2">
                    <div className="flex flex-wrap gap-1 shrink-0 max-w-[140px]">
                      {shot.imagePaths && shot.imagePaths.length > 0 ? (
                        shot.imagePaths.map((p, i) => (
                          <ThumbnailImg key={i} path={p} index={i} />
                        ))
                      ) : (
                        <div className="w-16 h-16 rounded bg-[#23232f] border border-[#333340] flex items-center justify-center text-[10px] text-gray-500">
                          无图
                        </div>
                      )}
                    </div>
                    <div className="flex-1">
                      <h3 className="text-sm font-semibold text-gray-200 mb-1 flex items-center">
                        分镜 {shot.sequence}
                        {shot.duration && (
                          <span className="ml-2 text-[10px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded font-normal">{shot.duration}</span>
                        )}
                      </h3>
                      <div className="text-[11px] text-gray-400 leading-relaxed line-clamp-3">
                        {shot.prompt}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex space-x-2">
                    <button className="flex-1 border border-green-500/30 text-green-400 hover:bg-green-500/10 py-1.5 rounded text-xs font-medium transition-colors flex items-center justify-center">
                      <Download className="w-3 h-3 mr-1" /> 下载
                    </button>
                    <button 
                      onClick={() => onDeleteShot(shot.uuid)}
                      className="px-3 border border-[#333340] text-gray-400 hover:text-red-400 hover:border-red-400/50 py-1.5 rounded text-xs transition-colors flex items-center justify-center"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              
                {/* 右侧控制区 */}
                <div className="w-[120px] bg-[#23232f] border-l border-[#2a2a35] p-3 flex flex-col items-center justify-center space-y-2">
                  <button className="w-full bg-[#1a1a24] border border-[#333340] text-gray-300 py-1.5 rounded text-xs hover:border-gray-500 transition-colors">
                    连帧编号
                  </button>
                  
                  {shot.status === 'running' ? (
                    <button disabled className="w-full py-1.5 rounded text-xs transition-colors flex items-center justify-center bg-[#1a1a24] border border-blue-500/50 text-blue-400">
                      <span className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mr-1"></span> 生成中
                    </button>
                  ) : shot.status === 'success' ? (
                    <button className="w-full py-1.5 rounded text-xs transition-colors flex items-center justify-center bg-green-500/20 text-green-400 border border-green-500/30">
                      <CheckCircle className="w-3 h-3 mr-1" /> 生成成功
                    </button>
                  ) : shot.status === 'failed' ? (
                    <button 
                      onClick={() => onGenerateSingle(shot)}
                      disabled={isRunning}
                      className="w-full py-1.5 rounded text-xs transition-colors flex items-center justify-center bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30"
                    >
                      <Play className="w-3 h-3 mr-1" /> 重新生成
                    </button>
                  ) : (
                    <button 
                      onClick={() => onGenerateSingle(shot)}
                      disabled={isRunning}
                      className={`w-full py-1.5 rounded text-xs transition-colors flex items-center justify-center ${isRunning ? 'bg-[#1a1a24] border border-[#333340] text-gray-500 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20'}`}
                    >
                      <Play className="w-3 h-3 mr-1" /> 单独生成
                    </button>
                  )}
                  
                  <div className="flex items-center space-x-2 text-xs text-gray-400 mt-2">
                    <input type="checkbox" className="form-checkbox rounded bg-[#1a1a24] border-[#333340] text-blue-500" />
                    <span>不主动提交</span>
                  </div>
                  <div className="w-full flex items-center justify-between text-xs mt-2">
                    <span className="text-gray-500">账号ID</span>
                    <span className="bg-[#1a1a24] px-2 py-0.5 rounded border border-[#333340] text-gray-400">自动</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
