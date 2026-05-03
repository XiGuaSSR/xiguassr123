import React, { useState } from 'react';
import { IAccount } from '../types';
import { X, Plus, Save } from 'lucide-react';

interface AccountTableProps {
  accounts: IAccount[];
  onAddAccount: (account: Omit<IAccount, 'id'>) => Promise<void>;
  onDeleteAccount: (id: number) => Promise<void>;
  onImportAccounts: () => Promise<void>;
}

export const AccountTable: React.FC<AccountTableProps> = ({ accounts, onAddAccount, onDeleteAccount, onImportAccounts }) => {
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
    <div className="flex-1 flex flex-col min-w-0 bg-[#16161f] border-r border-[#2a2a35]">
      <div className="p-4 border-b border-[#2a2a35] flex justify-between items-center bg-[#1a1a24]">
        <div className="flex items-center space-x-2">
          <h2 className="text-sm font-semibold text-gray-200">达标账号</h2>
          <span className="bg-[#2a2a35] text-blue-400 text-[10px] px-2 py-0.5 rounded-full font-bold">{accounts.length}</span>
          <button 
            onClick={() => setIsAdding(!isAdding)}
            className="ml-2 bg-[#2a2a35] hover:bg-blue-600 hover:text-white text-gray-400 p-1 rounded transition-colors"
            title="手动添加账号"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button 
            onClick={onImportAccounts}
            className="ml-2 bg-[#2a2a35] border border-blue-500/50 hover:bg-[#323240] text-blue-400 px-2 py-1 rounded text-[10px] font-medium transition-colors"
            title="批量导入 JSON"
          >
            导入 JSON
          </button>
        </div>
        <div className="flex items-center space-x-3 text-xs">
          <span className="text-gray-400">指定下载目录</span>
          <div className="flex space-x-1">
            <button className="bg-[#2a2a35] text-gray-300 px-2 py-1 rounded hover:bg-[#323240] transition-colors">默认</button>
            <input 
              type="text" 
              value="C:\WorkSpace\019 Seedance..." 
              readOnly 
              className="bg-[#23232f] border border-[#333340] rounded px-2 py-1 text-gray-400 w-64 outline-none"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-[#1a1a24] text-gray-500 text-xs border-b border-[#2a2a35]">
              <th className="py-2 px-4 font-normal w-12">ID</th>
              <th className="py-2 px-4 font-normal w-1/3">邮箱</th>
              <th className="py-2 px-4 font-normal w-1/4">密码</th>
              <th className="py-2 px-4 font-normal w-24">状态</th>
              <th className="py-2 px-4 font-normal">备注</th>
              <th className="py-2 px-4 font-normal text-right w-32">操作</th>
            </tr>
          </thead>
          <tbody>
            {isAdding && (
              <tr className="border-b border-[#2a2a35] bg-[#1a1a24] shadow-inner">
                <td className="py-3 px-4 text-blue-400 text-xs font-bold">New</td>
                <td className="py-3 px-2">
                  <input autoFocus type="text" placeholder="输入邮箱" className="w-full bg-[#23232f] border border-[#333340] rounded px-2 py-1 outline-none text-gray-200 text-xs" value={newAcc.email} onChange={e => setNewAcc({...newAcc, email: e.target.value})} />
                </td>
                <td className="py-3 px-2">
                  <input type="text" placeholder="密码" className="w-full bg-[#23232f] border border-[#333340] rounded px-2 py-1 outline-none text-gray-200 text-xs font-mono" value={newAcc.password} onChange={e => setNewAcc({...newAcc, password: e.target.value})} />
                </td>
                <td className="py-3 px-4 text-xs text-gray-500">未使用</td>
                <td className="py-3 px-4 text-xs text-gray-500">--</td>
                <td className="py-3 px-4 text-right flex justify-end space-x-2">
                  <button onClick={handleSave} className="text-blue-400 hover:text-blue-300 p-1">
                    <Save className="w-4 h-4" />
                  </button>
                  <button onClick={() => setIsAdding(false)} className="text-gray-500 hover:text-gray-300 p-1">
                    <X className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            )}
            
            {accounts.length === 0 && !isAdding ? (
              <tr>
                <td colSpan={6} className="text-center py-10 text-gray-500">
                  暂无达标账号，请先检测或导入
                </td>
              </tr>
            ) : (
              accounts.map((acc, index) => (
                <tr key={acc.id} className="border-b border-[#2a2a35] hover:bg-[#1a1a24]/50 transition-colors">
                  <td className="py-3 px-4 text-gray-400">{index + 1}</td>
                  <td className="py-3 px-4 text-gray-300 font-medium truncate max-w-[200px]" title={acc.email}>{acc.email}</td>
                  <td className="py-3 px-4 text-gray-500 font-mono text-xs truncate max-w-[150px]" title={acc.password}>{acc.password}</td>
                  <td className="py-3 px-4">
                    <span className="text-green-500 text-xs font-medium bg-green-500/10 px-2 py-0.5 rounded whitespace-nowrap">
                      {acc.status === 'unused' ? '未使用' : acc.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-gray-500">--</td>
                  <td className="py-3 px-4 text-right flex justify-end items-center space-x-2">
                    <button className="text-green-500 border border-green-500/30 hover:bg-green-500/10 px-3 py-1 rounded text-xs transition-colors flex items-center whitespace-nowrap">
                      登录
                    </button>
                    <button onClick={() => onDeleteAccount(acc.id)} className="text-gray-500 hover:text-red-400 px-1 py-1 transition-colors">
                      <X className="w-4 h-4" />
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
