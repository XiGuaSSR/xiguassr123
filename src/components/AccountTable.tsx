import React, { useState } from 'react';
import { IAccount } from '../types';
import { X, Plus, Save, Users, RefreshCw, FileText } from 'lucide-react';

interface AccountTableProps {
  accounts: IAccount[];
  onAddAccount: (account: Omit<IAccount, 'id'>) => Promise<void>;
  onDeleteAccount: (id: number) => Promise<void>;
  onImportAccounts: () => Promise<void>;
  onImportTxt: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const AccountTable: React.FC<AccountTableProps> = ({ accounts, onAddAccount, onDeleteAccount, onImportAccounts, onImportTxt, onRefresh }) => {
  const [isAdding, setIsAdding] = useState(false);
  const [newAcc, setNewAcc] = useState({ email: '', password: '' });

  const handleSave = async () => {
    if (!newAcc.email) return;
    await onAddAccount({
      ...newAcc,
      status: 'unused',
      note: ''
    });
    setIsAdding(false);
    setNewAcc({ email: '', password: '' });
  };

  return (
    <div className="flex flex-col h-full min-w-0 bg-[#0c0c16]">
      {/* 头部 */}
      <div className="px-4 py-3 border-b border-white/[0.06] flex justify-between items-center bg-gradient-to-r from-[#0e0e1a] to-[#0c0c18]">
        <div className="flex items-center space-x-2.5">
          <Users className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm font-bold text-white tracking-tight">账号池</h2>
          <span className="bg-indigo-500/15 text-indigo-400 text-[10px] px-2 py-0.5 rounded-full font-bold border border-indigo-500/20">{accounts.length}</span>
          <button 
            onClick={() => setIsAdding(!isAdding)}
            className="ml-1 bg-white/[0.05] hover:bg-indigo-500/15 hover:text-indigo-400 text-gray-400 p-1.5 rounded-lg transition-all border border-white/[0.04] hover:border-indigo-500/25 active:scale-95"
            title="手动添加账号"
          >
            <Plus className="w-3 h-3" />
          </button>
          <button 
            onClick={onImportAccounts}
            className="bg-white/[0.05] border border-white/[0.06] hover:border-indigo-500/30 hover:bg-indigo-500/10 text-gray-400 hover:text-indigo-400 px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all active:scale-95"
            title="批量导入 JSON"
          >
            导入 JSON
          </button>
          <button 
            onClick={onImportTxt}
            className="bg-white/[0.05] border border-white/[0.06] hover:border-amber-500/30 hover:bg-amber-500/10 text-gray-400 hover:text-amber-400 px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all active:scale-95 flex items-center"
            title="导入 TXT（邮箱----密码----client_id----refresh_token）"
          >
            <FileText className="w-3 h-3 mr-1" /> 导入 TXT
          </button>
          <button 
            onClick={onRefresh}
            className="bg-white/[0.05] hover:bg-indigo-500/15 hover:text-indigo-400 text-gray-400 p-1.5 rounded-lg transition-all border border-white/[0.04] hover:border-indigo-500/25 active:scale-95"
            title="刷新账号池"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 表格 */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-white/[0.02] text-gray-500 text-[10px] uppercase tracking-wider border-b border-white/[0.06]">
              <th className="py-2.5 px-4 font-semibold w-10">#</th>
              <th className="py-2.5 px-4 font-semibold">邮箱</th>
              <th className="py-2.5 px-4 font-semibold">密码</th>
              <th className="py-2.5 px-4 font-semibold w-12">Token</th>
              <th className="py-2.5 px-4 font-semibold w-16">状态</th>
              <th className="py-2.5 px-4 font-semibold text-right w-10"></th>
            </tr>
          </thead>
          <tbody>
            {isAdding && (
              <tr className="border-b border-white/[0.06] bg-indigo-500/[0.03] animate-float-in">
                <td className="py-3 px-4 text-indigo-400 font-bold">+</td>
                <td className="py-3 px-2">
                  <input autoFocus type="text" placeholder="输入邮箱" className="input-field w-full text-xs" value={newAcc.email} onChange={e => setNewAcc({...newAcc, email: e.target.value})} />
                </td>
                <td className="py-3 px-2">
                  <input type="text" placeholder="密码" className="input-field w-full text-xs font-mono" value={newAcc.password} onChange={e => setNewAcc({...newAcc, password: e.target.value})} />
                </td>
                <td className="py-3 px-2 text-gray-600 text-[10px]">手动</td>
                <td className="py-3 px-4 text-gray-600">--</td>
                <td className="py-3 px-4 text-right">
                  <div className="flex justify-end space-x-1">
                    <button onClick={handleSave} className="text-indigo-400 hover:text-indigo-300 p-1 hover:bg-indigo-500/10 rounded transition-all active:scale-95">
                      <Save className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => setIsAdding(false)} className="text-gray-500 hover:text-gray-300 p-1 hover:bg-white/[0.05] rounded transition-all active:scale-95">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            )}
            
            {accounts.length === 0 && !isAdding ? (
              <tr>
                <td colSpan={6} className="text-center py-8 text-gray-600">
                  <p className="text-xs">暂无账号，点击 + 添加或导入 JSON / TXT</p>
                </td>
              </tr>
            ) : (
              accounts.map((acc, index) => (
                <tr key={acc.id} className="border-b border-white/[0.04] hover:bg-white/[0.02] transition-colors group">
                  <td className="py-2.5 px-4 text-gray-500 font-mono">{index + 1}</td>
                  <td className="py-2.5 px-4 text-gray-300 font-medium truncate max-w-[160px]" title={acc.email}>
                    {acc.email.slice(0, 3) + '***@***.com'}
                  </td>
                  <td className="py-2.5 px-4 text-gray-500 font-mono truncate max-w-[100px]">••••••</td>
                  <td className="py-2.5 px-4 text-center">
                    {acc.refreshToken ? (
                      <span className="text-[10px] text-emerald-400" title="已配置 OAuth Token">✅</span>
                    ) : (
                      <span className="text-[10px] text-gray-600">❌</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap
                      ${acc.status === 'unused' 
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/15' 
                        : 'bg-gray-500/10 text-gray-400 border border-gray-500/15'
                      }`}
                    >
                      {acc.status === 'unused' ? '待用' : acc.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button 
                      onClick={() => onDeleteAccount(acc.id)} 
                      className="text-gray-600 hover:text-red-400 p-1 rounded transition-all opacity-0 group-hover:opacity-100 hover:bg-red-500/10"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
