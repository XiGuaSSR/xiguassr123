import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { IShot } from '../types';
import { FolderUp, FolderDown, Plus, Trash2, LayoutGrid, CheckCircle, Play, ImageIcon, Clock, Hash } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';

// 全局图片缓存（不随组件卸载而丢失）
const imgCache = new Map<string, string>();

// 本地图片缩略图组件（带 Hover 预览）
const ThumbnailImg: React.FC<{ path: string; index: number }> = ({ path, index }) => {
  const [failed, setFailed] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewPos, setPreviewPos] = useState({ right: 0, verticalPos: 0, isUpperHalf: true });

  // 缓存转换后的 URL
  const src = imgCache.get(path) || (() => {
    const url = convertFileSrc(path);
    imgCache.set(path, url);
    return url;
  })();

  const handleMouseEnter = useCallback((e: React.MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const right = window.innerWidth - rect.left + 16;
    // 判断缩略图在屏幕的上半部分还是下半部分
    const isUpperHalf = rect.top < window.innerHeight / 2;
    
    // 如果在上半部分，大图的顶部和缩略图顶部对齐；如果在下半部分，大图底部和缩略图底部对齐
    const verticalPos = isUpperHalf 
      ? Math.max(20, rect.top)
      : Math.max(20, window.innerHeight - rect.bottom);

    setPreviewPos({ right, verticalPos, isUpperHalf });
    setShowPreview(true);
  }, []);

  if (failed) {
    const fileName = path.split(/[/\\]/).pop() || '?';
    return (
      <div className="w-12 h-12 rounded-lg bg-white/[0.03] border border-red-500/20 flex items-center justify-center" title={path}>
        <span className="text-[8px] text-red-400 text-center leading-tight px-0.5 truncate">{fileName}</span>
      </div>
    );
  }

  return (
    <>
      <div 
        className="relative"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={() => setShowPreview(false)}
      >
        <img 
          src={src} 
          alt={`ref-${index}`} 
          className="w-12 h-12 object-cover rounded-lg bg-black/50 border border-white/[0.08] hover:border-indigo-400/50 transition-colors cursor-pointer" 
          onError={() => setFailed(true)}
        />
        <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-[20px] rounded-md text-white text-[9px] font-bold flex items-center justify-center shadow-lg shadow-indigo-500/40 bg-gradient-to-br from-indigo-500 to-purple-600">
          {index + 1}
        </span>
      </div>
      {/* Portal: 渲染到 body 层，不受父容器 overflow 裁剪 */}
      {showPreview && ReactDOM.createPortal(
        <div 
          className="fixed z-[9999] animate-float-in pointer-events-none"
          style={{ 
            right: previewPos.right, 
            ...(previewPos.isUpperHalf ? { top: previewPos.verticalPos } : { bottom: previewPos.verticalPos }) 
          }}
        >
          <img 
            src={src} 
            alt="preview" 
            className="max-w-[800px] xl:max-w-[900px] max-h-[85vh] object-contain rounded-xl shadow-[0_0_60px_rgba(0,0,0,0.8)] border border-white/[0.1] bg-[#0c0c16]/95 backdrop-blur-md"
          />
        </div>,
        document.body
      )}
    </>
  );
};

// 可点击的时长标签组件
const DurationBadge: React.FC<{ duration?: string; onChange: (val: string) => void }> = ({ duration, onChange }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const options = Array.from({ length: 12 }, (_, i) => `${i + 4}s`);
  const current = duration || '5s';

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        btnRef.current && !btnRef.current.contains(e.target as Node) &&
        menuRef.current && !menuRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleClick = () => {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setPos({ x: rect.left, y: rect.bottom + 4 });
    }
    setOpen(!open);
  };

  return (
    <>
      <button
        ref={btnRef}
        onClick={handleClick}
        className="text-[10px] bg-cyan-500/15 text-cyan-400 px-2 py-0.5 rounded-md font-medium flex items-center border border-cyan-500/15 hover:bg-cyan-500/25 hover:border-cyan-500/30 transition-all cursor-pointer"
      >
        <Clock className="w-2.5 h-2.5 mr-0.5" />{current}
      </button>
      {open && ReactDOM.createPortal(
        <div 
          ref={menuRef}
          className="fixed z-[9999] bg-[#16162a]/95 backdrop-blur-xl border border-white/[0.1] rounded-lg shadow-xl shadow-black/50 overflow-hidden animate-float-in"
          style={{ left: pos.x, top: pos.y }}
        >
          {options.map(opt => (
            <button
              key={opt}
              onClick={() => { onChange(opt); setOpen(false); }}
              className={`block w-full px-5 py-1.5 text-[11px] text-left transition-colors ${
                opt === current ? 'bg-cyan-500/20 text-cyan-300' : 'text-gray-400 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
};

interface ShotListProps {
  shots: IShot[];
  onImport: () => void;
  onExport: () => void;
  onGenerateSingle: (shot: IShot) => void;
  onDeleteShot: (uuid: string) => void;
  onClearShots: () => void;
  onUpdateDuration: (uuid: string, duration: string) => void;
  isRunning: boolean;
}

export const ShotList: React.FC<ShotListProps> = ({ shots, onImport, onExport, onGenerateSingle, onDeleteShot, onClearShots, onUpdateDuration, isRunning }) => {
  return (
    <div className="flex-[2] flex flex-col bg-[#0c0c16] min-w-0 border-r border-white/[0.06]">
      {/* 顶部工具栏 */}
      <div className="px-5 py-3.5 border-b border-white/[0.06] flex justify-between items-center bg-gradient-to-r from-[#0e0e1a] to-[#0c0c18]">
        <div className="flex items-center space-x-3">
          <h2 className="text-sm font-bold text-white tracking-tight">自动化分镜</h2>
          <span className="bg-indigo-500/15 text-indigo-400 text-[10px] px-2.5 py-0.5 rounded-full font-bold border border-indigo-500/20">
            {shots.length}
          </span>
        </div>
        <div className="flex space-x-2">
          <button 
            onClick={onClearShots}
            className="text-gray-500 hover:text-red-400 px-2.5 py-1.5 rounded-lg flex items-center text-xs transition-all hover:bg-red-500/10 active:scale-95"
          >
            <Trash2 className="w-3 h-3 mr-1" /> 清空
          </button>
          <button 
            onClick={onExport}
            className="bg-white/[0.05] border border-white/[0.1] hover:border-emerald-500/50 hover:bg-emerald-500/10 text-gray-300 hover:text-emerald-400 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center transition-all active:scale-95"
            title="导出为 JSON"
          >
            <FolderDown className="w-3.5 h-3.5 mr-1" /> 导出分镜
          </button>
          <button 
            onClick={onImport}
            className="bg-gradient-to-br from-indigo-500 to-purple-600 border-none text-white px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center transition-all hover:shadow-lg hover:shadow-indigo-500/40 hover:opacity-90 active:scale-95"
          >
            <FolderUp className="w-3.5 h-3.5 mr-1.5" /> 导入项目
          </button>
        </div>
      </div>

      {/* 分镜列表 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {shots.length === 0 ? (
          <div onClick={onImport} className="flex flex-col items-center justify-center h-64 text-gray-500 border-2 border-dashed border-white/[0.06] rounded-2xl bg-white/[0.01] cursor-pointer hover:border-indigo-500/30 hover:bg-indigo-500/[0.03] transition-all">
            <LayoutGrid className="w-12 h-12 mb-3 opacity-10" />
            <p className="text-sm text-gray-500">点击此处导入分镜项目</p>
            <p className="text-[10px] text-gray-600 mt-1">支持 JSON 格式，可包含注释和尾部逗号</p>
          </div>
        ) : (
          shots.map((shot, idx) => {
            const statusColors: Record<string, string> = {
              running: 'border-blue-500/30 bg-blue-500/[0.03]',
              success: 'border-green-500/20 bg-green-500/[0.02]',
              failed: 'border-red-500/20 bg-red-500/[0.02]',
              pending: 'border-white/[0.06] bg-white/[0.02]',
            };
            const borderStyle = statusColors[shot.status] || statusColors.pending;

            return (
              <div 
                key={shot.uuid} 
                className={`relative glass-card rounded-xl flex animate-float-in ${borderStyle} ${shot.status === 'success' ? 'shot-success-flash' : ''}`}
                style={{ animationDelay: `${idx * 50}ms` }}
              >
                {/* 扫描线动画层 (不影响缩略图溢出) */}
                {shot.status === 'running' && (
                  <div className="absolute inset-0 overflow-hidden rounded-xl pointer-events-none">
                    <div className="absolute top-0 w-[30%] h-full bg-gradient-to-r from-transparent via-indigo-500/10 to-transparent animate-[scan-line_2s_ease-in-out_infinite]" />
                  </div>
                )}
                {/* 左侧序号指示器 */}
                <div className="w-10 shrink-0 bg-white/[0.02] flex flex-col items-center justify-center border-r border-white/[0.04]">
                  <span className="text-xs font-bold text-indigo-400">{shot.sequence}</span>
                </div>

                {/* 中间内容区 */}
                <div className="flex-1 flex flex-col min-h-[100px] relative" style={{ marginBottom: '0' }}>
                  {/* 信息 */}
                  <div className="flex-1 min-w-0 p-3">
                    <div className="flex items-center gap-2 mb-1.5">
                      <h3 className="text-sm font-semibold text-white">分镜 {shot.sequence}</h3>
                      <DurationBadge duration={shot.duration} onChange={(val) => onUpdateDuration(shot.uuid, val)} />
                      {shot.characters && shot.characters.length > 0 && (
                        <span className="text-[10px] bg-purple-500/15 text-purple-400 px-2 py-0.5 rounded-md font-medium border border-purple-500/15">
                          {shot.characters.join(', ')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-gray-400 leading-relaxed line-clamp-5">
                      {shot.prompt}
                    </div>
                  </div>
                  {/* 缩略图 - 挂在底部边框上 */}
                  {shot.imagePaths && shot.imagePaths.length > 0 && (
                    <div className="absolute -top-3 right-3 flex gap-1.5 z-10">
                      {shot.imagePaths.map((p, i) => (
                        <ThumbnailImg key={i} path={p} index={i} />
                      ))}
                    </div>
                  )}
                </div>

                {/* 右侧操作区 */}
                <div className="w-[100px] shrink-0 border-l border-white/[0.04] p-2.5 flex flex-col items-center justify-center space-y-2">
                  {shot.status === 'running' ? (
                    <button disabled className="w-full py-1.5 rounded-lg text-[10px] transition-all flex items-center justify-center bg-blue-500/10 text-blue-400 border border-blue-500/20">
                      <span className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mr-1"></span> 生成中
                    </button>
                  ) : shot.status === 'success' ? (
                    <button className="w-full py-1.5 rounded-lg text-[10px] flex items-center justify-center bg-green-500/10 text-green-400 border border-green-500/20">
                      <CheckCircle className="w-3 h-3 mr-1" /> 完成
                    </button>
                  ) : shot.status === 'failed' ? (
                    <button 
                      onClick={() => onGenerateSingle(shot)}
                      disabled={isRunning}
                      className="w-full py-1.5 rounded-lg text-[10px] flex items-center justify-center bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-all"
                    >
                      <Play className="w-3 h-3 mr-1" /> 重试
                    </button>
                  ) : (
                    <button 
                      onClick={() => onGenerateSingle(shot)}
                      disabled={isRunning}
                      className={`w-full py-1.5 rounded-lg text-[10px] flex items-center justify-center transition-all
                        ${isRunning 
                          ? 'bg-white/[0.03] text-gray-600 cursor-not-allowed border border-white/[0.04]' 
                          : 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white border-none hover:shadow-lg hover:shadow-indigo-500/40 hover:opacity-90'
                        }`}
                    >
                      <Play className="w-3 h-3 mr-1" /> 生成
                    </button>
                  )}
                  <button 
                    onClick={() => onDeleteShot(shot.uuid)}
                    className="w-full py-1 rounded-lg text-[10px] text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-all flex items-center justify-center"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
