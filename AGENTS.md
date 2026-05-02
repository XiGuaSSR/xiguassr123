# AGENTS.md

本文档用于指导后续参与本项目的开发人员（包括 AI 助手）快速了解项目的技术栈全貌、底层设计理念及目录架构。

## 1. 核心技术栈

本项目采用了当前最高效、最安全的现代桌面应用架构：

*   **前端（UI 渲染）**: React 18 + TypeScript + Vite + Tailwind CSS v4。强调极致的高响应和现代化暗黑模式（Dark Mode）设计。
*   **后端（系统底层管控）**: Tauri v2 (基于 Rust)。提供极小的应用体积与系统级操作的安全性。
*   **自动化引擎（Sidecar）**: Playwright (运行于纯 Node.js 环境)。被配置为独立的 Worker，由 Tauri 进程唤起并管理生命周期。
*   **核心 Tauri 扩展插件**:
    *   `plugin-fs` & `plugin-dialog`：处理配置加载和图片识别。
    *   `plugin-shell`：在安全的沙盒外通过进程调用 Playwright 脚本（`run-worker`）。
    *   `plugin-store`：保障凭证数据（如 Seedance Account Pool）的本地化持久性。
    *   `plugin-single-instance`：锁定单一进程，防止并发引起 `userDataDir` 数据锁竞争。
    *   `plugin-os`, `plugin-log`, `plugin-global-shortcut`：增强环境适配、排错能力及紧急退出（Kill Switch）机制。

## 2. 核心架构说明

**“零后端”隔离模式**：
所有业务数据及 AI 分镜上下文（可能高达几万字的长文本）仅在用户本地流转，无任何云端服务器介入。

**数据流转路线**：
`用户界面(React)` -> 序列化参数 -> `Tauri Command (Shell)` -> `Node.js Process (Worker)` -> `Playwright (Chrome)` -> 实时日志流 -> `用户界面控制台`。

## 3. 目录树结构

```plaintext
jimeng自动化/
├── src/                  # React 前端视图与交互
│   ├── App.tsx           # 主界面视图、核心状态 (Shots, Logs) 与指令派发
│   ├── App.css           # Tailwind v4 全局指令注入
│   └── main.tsx          # React 应用入口
├── src-tauri/            # Tauri 核心应用与进程管理器 (Rust)
│   ├── src/              
│   │   └── lib.rs        # Rust 初始化入口，插件的注册与系统挂载点
│   ├── capabilities/     # Tauri v2 权限白名单中心 (极为关键)
│   │   └── default.json  # 配置了各种插件能力许可（含 shell 执行 worker）
│   ├── worker/           # Playwright 执行引擎容器
│   │   ├── index.js      # 接收标准输入，调度 Chromium 操纵 DOM
│   │   └── package.json  # 引擎特有依赖配置
│   ├── Cargo.toml        # Rust 包依赖配置
│   └── tauri.conf.json   # 桌面端全局配置清单 (入口、版本、窗口大小等)
├── package.json          # 全局/前端依赖管理
└── vite.config.ts        # 打包逻辑与 Tailwind CSS 管道绑定
```
