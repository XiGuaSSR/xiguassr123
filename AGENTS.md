# AGENTS.md

本文档用于指导后续参与本项目的开发人员（包括 AI 助手）快速了解项目的技术栈全貌、底层设计理念及目录架构。

## 1. 核心技术栈

本项目采用了当前最高效、最安全的现代桌面应用架构：

*   **前端（UI 渲染）**: React 19 + TypeScript + Vite + Tailwind CSS v4。强调极致的高响应和现代化暗黑模式（Dark Mode）设计。
*   **后端（系统底层管控）**: Tauri v2 (基于 Rust)。提供极小的应用体积与系统级操作的安全性。
*   **自动化引擎（Sidecar）**: Playwright (运行于纯 Node.js 环境)。被配置为独立的 Worker，由 Tauri 进程唤起并管理生命周期。
*   **核心 Tauri 扩展插件**:
    *   `plugin-fs` & `plugin-dialog`：处理配置加载和图片识别。
    *   `plugin-shell`：在安全的沙盒外通过进程调用 Playwright 脚本（`run-worker`）。
    *   `plugin-store`：保障凭证数据（如 Seedance Account Pool）的本地化持久性。
    *   `plugin-single-instance`：锁定单一进程，防止并发引起 `userDataDir` 数据锁竞争。
    *   `plugin-os`, `plugin-log`, `plugin-global-shortcut`：增强环境适配、排错能力及紧急退出（Kill Switch）机制。

## 2. 核心架构说明

**"零后端"隔离模式**：
所有业务数据及 AI 分镜上下文（可能高达几万字的长文本）仅在用户本地流转，无任何云端服务器介入。

**数据流转路线**：
`用户界面(React)` -> 序列化参数 -> `Tauri Command (Shell)` -> `Node.js Process (Worker)` -> `Playwright (Chrome)` -> 实时日志流 -> `用户界面控制台`。

**自动化执行链路（6 + 1 步）**：

身份认证阶段（LoginSkill 与 RegisterSkill 互斥，由 UI `registerMode` 开关控制）：

| 模式 | Skill | 路径 |
|------|-------|------|
| 登录模式（默认） | `LoginSkill` | Sign in → Continue with email → 填邮箱密码 → Continue → 校验登录态 → 处理新用户引导弹窗 |
| 注册模式 | `RegisterSkill` | Sign in → Continue with email → **Sign up** → Create an account 表单 → 填邮箱密码 → Continue → 等待验证码页面 |

视频生成阶段：

1. 弹窗清理 (`AntiPopupSkill`) → 模式切换 AI Video (`_fastPhysicalJump`)
2. 设置视频比例（全局配置）+ 设置视频时长（分镜级别 `shot.duration`）
3. 参考图上传 (`setInputFiles` 注入隐藏 `input[type="file"]`)
4. @mention 角色引用（`editor.focus()` → `pressSequentially('@')` → 等 2 秒 → `ArrowDown` + `Enter` 选择 → 输入角色名）
5. 提示词注入（`focus()` → `Ctrl+End` 移光标 → `pressSequentially` 逐字输入）
6. 回车提交生成

## 3. 目录树结构与架构

当前开发服务器已配置为运行于 **`http://localhost:5180`**。

```plaintext
jimengAuto/
├── src/                  # React 前端视图与交互 (组件化架构)
│   ├── components/       # UI 模块化组件
│   │   ├── Sidebar.tsx      # 左侧执行控制中枢与运行参数配置（比例、模型等）
│   │   ├── AccountTable.tsx # 中间达标账号池展示与管理
│   │   └── ShotList.tsx     # 右侧自动化分镜流 (带状态、时长徽章与删除交互)
│   ├── types/            
│   │   └── index.ts      # 全局 TypeScript 接口 (IShot, IAccount 等)
│   ├── App.tsx           # 主容器、核心 State 托管与事件编排（含 JSON 容错解析）
│   ├── App.css           # Tailwind v4 全局指令注入
│   └── main.tsx          # React 应用入口
├── src-tauri/            # Tauri 核心应用与进程管理器 (Rust)
│   ├── src/              
│   │   └── lib.rs        # Rust 初始化入口，插件的注册与系统挂载点
│   ├── capabilities/     # Tauri v2 权限白名单中心
│   │   └── default.json  # 包含 shell 执行 worker 等核心权限
│   ├── worker/           # Playwright 执行引擎容器
│   │   ├── index.js      # 核心任务编排入口 (技能调度器)
│   │   ├── core/         # 技能基类与框架
│   │   │   └── Skill.js  # 所有技能的抽象基类
│   │   ├── skills/       # 技能模块 (可插拔架构)
│   │   │   ├── system/              # 系统级技能
│   │   │   │   ├── LoginSkill.js    # 登录态巡检 (45s 超时, 仅判定 Sign in / Upgrade)
│   │   │   │   ├── RegisterSkill.js # 注册新账号 (Sign up → Create account → 验证码等待)
│   │   │   │   └── AntiPopupSkill.js# 弹窗/蒙版自动清理
│   │   │   └── dreamina/           # Dreamina 平台专属技能
│   │   │       ├── AIDomSkill.js   # 核心 AI DOM 自动化 (物理注入 + @mention + LLM 兜底)
│   │   │       └── AIVisionSkill.js# 视觉 Agent V2 (截图驱动 + 多轮记忆)
│   │   └── package.json  # 引擎特有依赖配置 (需独立 npm install & npx playwright install)
│   ├── Cargo.toml        # Rust 包依赖配置
│   └── tauri.conf.json   # 桌面端全局配置 (端口 5180, 窗口信息等)
├── package.json          # 全局/前端依赖管理 (包含 lucide-react 等 UI 库)
└── vite.config.ts        # Vite (端口 5180) 与 Tailwind CSS 绑定配置
```

## 4. UI 设计哲学
项目严格遵循深色模式（Dark Mode）与专业生产力工具（Pro Tool）的设计规范。
前端组件化切分彻底，主业务逻辑（解析、通信）收敛于 `App.tsx`，UI 展示与交互剥离至细分的业务组件中，极大提升后期维护性。

## 5. 分镜 JSON 数据格式

导入的 JSON 文件支持数组或 `{ shots: [] }` 包裹格式。支持尾部逗号和注释容错。

```json
[
  {
    "sequence": 1,              // 必填：分镜序号
    "prompt": "3D国漫渲染风格...", // 必填：生成提示词
    "duration": "10s",           // 可选：该分镜视频时长 (优先于全局默认 5s)
    "imagePaths": [              // 可选：参考图本地绝对路径
      "C:\\path\\to\\角色A.png",
      "C:\\path\\to\\角色B.png"
    ],
    "characters": [              // 可选：与 imagePaths 一一对应的角色名 (用于 @mention)
      "林飞",
      "齐贵人"
    ]
  }
]
```

**字段说明**：
| 字段 | 必填 | 说明 |
|------|------|------|
| `sequence` | ✅ | 分镜序号，也用于自动生成内部 UUID (`shot_001`) |
| `prompt` | ✅ | 视频生成提示词（自动去除换行和 `@图片N` 标记） |
| `duration` | ❌ | 视频时长如 `"5s"` `"10s"`，未指定则默认 `5s` |
| `imagePaths` | ❌ | 参考图路径数组，支持 `imagePath`（单路径兼容） |
| `characters` | ❌ | 角色名数组，与 `imagePaths` 一一对应，驱动 @mention |

## 7. 应用配置 (IAppConfig)

Sidebar 配置项传递至 Worker 的 `config` 对象：

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `threads` | `number` | `1` | 并发线程数，最多不超过账号数 |
| `ratio` | `string` | `"16:9"` | 视频比例 |
| `duration` | `string` | `"5s"` | 全局默认视频时长 |
| `showBrowser` | `boolean` | `true` | 是否显示浏览器窗口 |
| `unattended` | `boolean` | `true` | 无人值守模式 |
| `registerMode` | `boolean` | `false` | **注册模式开关**：`true` 时走 RegisterSkill 注册新账号，`false` 时走 LoginSkill 登录 |
| `driverMode` | `"dom"` \| `"vision"` | `"dom"` | 驱动模式 |
| `aiConfig` | `IAiConfig` | - | 大模型配置 |

**注意**：`registerMode` 与 LoginSkill **互斥**。开启后 Worker 跳过登录巡检，直接走注册流程（Sign up → 填表 → 验证码）。关闭则走原有登录流程。

## 8. 关键技术决策

*   **`focus()` 而非 `click()`**：TipTap 编辑器中使用 `focus()` 获取焦点，`click({ force: true })` 会导致焦点跳转和页面滚动。
*   **`pressSequentially('@')` 而非 `keyboard.type('@')`**：在编辑器元素上直接调用，确保 React 输入事件正确触发。
*   **纯键盘 @mention 选择**：`ArrowDown` + `Enter`，避免 CSS 选择器猜测。Dreamina 的 @mention 弹层无法用 `[data-tippy-root]` 等标准选择器定位。
*   **正则安全**：清理 `@图片N为角色名` 时使用 `[\u4e00-\u9fff]{0,6}` 限定中文字符数量，防止 `\S*` 在无空格的中文文本中吞噬整行。
*   **数组越界防护**：`Math.min(characters.length, imagePaths.length)` 确保一一对应不越界。
*   **JSON 容错**：导入时自动去除尾部逗号、单行注释 `//`、多行注释 `/* */`。
