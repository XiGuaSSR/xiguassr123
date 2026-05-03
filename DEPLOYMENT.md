# Jimeng Auto 自动化部署与打包策略 (Deployment Strategy)

针对阶段 3 中关于 Windows/Mac 多平台打包发布的工程优化，以下是专为当前 Tauri + Playwright 架构设计的部署策略方案。

## 1. 核心矛盾与挑战
Playwright 的运行严重依赖庞大的底层浏览器（Chromium 等），这就导致如果我们强行将 Node.js 和浏览器沙盒打包进一个单体 EXE 文件中，最终的安装包体积将超过 1GB，不仅极易触发系统杀毒软件拦截，还会带来严重的版本维护困难。

## 2. “轻量级外壳 + 动态环境装载” 策略
为了保证分发给创作者的包体轻盈（20MB 左右），本工程推荐采用“轻量级包”的策略。

### 打包前置准备：
在 `src-tauri/tauri.conf.json` 中，我已经为您注入了资源包含命令：
```json
"resources": [
  "worker/**/*"
]
```
这意味着 `src-tauri/worker/index.js` 等脚本会被一并封装到二进制应用的数据目录下。

### 执行命令进行打包：
在项目根目录下运行原生构建：
```bash
npm run tauri build
```
这会在 `src-tauri/target/release/bundle/` 中为您生成 `.msi` 或 `.exe` 的安装包。

## 3. Playwright 运行时的无感初始化 (推荐后续开发)
针对无 Node 环境的纯小白用户，建议在接下来的迭代中，在前端 `App.tsx` 内置一个“环境检测器”：

1. **环境探针**：应用启动时，使用 `Command.create('node', ['-v'])` 探测是否安装了 Node.js。
2. **静默下载器**：如果没有，则弹窗引导下载；或者使用 Tauri 自带的网络请求下载预编译好的便携版 Node (Portable Node) 到本地 `appData` 目录。
3. **依赖唤醒**：在启动 Playwright 之前，执行一次隐形的 `npm install playwright`（通过便携版 Node 驱动），自动拉取最新的浏览器内核。

通过这种 **"轻客户端 + 动态运行库下发"** 的模式，您可以将 `Jimeng Auto` 以最高效的方式推向任意创作者的桌面。
