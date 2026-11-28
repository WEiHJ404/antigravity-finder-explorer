# Antigravity Finder Explorer（访达文件树与聊天直达插件）

[English](./README.md) | **简体中文**

专为 **Google Antigravity 2.0** 打造的轻量级、零外部依赖本地插件：同时补齐 **右侧文件树右键 `Reveal in Finder`（在访达中显示）** 与 **AI 输出文件旁内嵌一键 `📍 在 Finder 中显示` 按钮** 两大高频交互。

---

## 为什么需要这个插件？

在 Antigravity 2.0 默认界面中：
1. 在顶部预览标签页点右键仅有 `Keep Open / Close Tab`，而在右侧内置 `Workspace` 目录树点右键仅显示 `Copy`，缺少像经典 IDE 一样右键直达 macOS Finder 的菜单；
2. 当 AI 生成论文 PDF、Word 文档、高清配图或数据表时，点击聊天链接只能在内置面板预览，无法一键在 Finder 中定位原文件或直接调用系统 Preview / Word 打开。

**`finder-explorer`** 通过一套轻量组合同时解决上述两个痛点：

| 功能模块 | 界面位置 | 支持的交互方式 |
| :--- | :--- | :--- |
| **1. 聊天内嵌文件直达条**<br>*(Inline MCP App + 常驻规则)* | 每次 AI 输出交付文件时，自动在回复气泡内紧挨着生成交互文件条 | • 点击 **`📍 在 Finder 中显示`**（或**双击**左侧文件名）→ 立即弹出 macOS 访达并高亮选中该文件（`open -R`）<br>• 点击 **`打开`** → 直接调用系统默认应用（Preview、Microsoft Word、Excel 等）打开<br>• **单击**左侧文件名 → 在右侧预览标签页中打开 |
| **2. 右侧 `Finder 文件树` 面板**<br>*(Sidecar 辅助面板视图)* | 右侧辅助面板顶部切换菜单（`Workspace ⌄` 下拉或 `+` 号按钮） | • **右键点击**任意文件或文件夹 → 弹出完整菜单：**Reveal in Finder（在访达中显示）**、**Open in Default App（默认应用打开）**、**Preview in Tab（右侧标签页预览）**、**Open in Terminal（终端打开目录）**、**Copy Path（复制完整路径）**<br>• **双击**任意文件/文件夹（或点击悬停 `Finder` 按钮）→ 直接在访达中定位<br>• 支持顶部关键词实时过滤与隐藏文件开关（`.*`） |

---

## 一行命令快速安装（开箱即用，免编译）

> **环境要求**：已安装 Google Antigravity 2.0 及 Node.js（`>= 18`）。仓库已预编译内置 `ui/bar.html`，**克隆后无需执行 `npm install`**。

打开终端执行以下命令，将其克隆至 Antigravity 全局插件目录即可：

```bash
git clone https://github.com/WEiHJ404/antigravity-finder-explorer.git ~/.gemini/config/plugins/finder-explorer
```

Antigravity 会**自动热加载** `~/.gemini/config/plugins/` 下的新插件，无需重启软件：
1. 可在左侧边栏 **Skills & Customizations（技能与自定义）→ Plugins** 中查看或随时开关 **Finder Explorer**；
2. 在右侧面板顶部点击 **`Workspace ⌄` 下拉菜单**（或 **`+`** 号），选择 **`Finder 文件树`** 即可使用带右键菜单的工作区目录树；
3. 从下一轮对话起，每当 AI 向您输出关键交付文件时，消息内会自动附带 **`📍 在 Finder 中显示`** 快捷操作栏。

---

## 细节特性与跨平台兼容

- **原生 macOS 深度适配**：使用系统原生 `/usr/bin/open -R` 精准高亮文件，自动解析工作区软链接（Symlink）以定位真实目标路径，并自动适配 Homebrew（Apple Silicon / Intel）、Volta 及 NVM 等多种 Node 路径。
- **跨平台兼容**：在 Windows 下自动切换为 `explorer.exe /select,`，在 Linux 下自动切换为 `xdg-open`。
- **深浅色主题自适应**：实时跟随 Antigravity 宿主界面的浅色（Light）与深色（Dark）主题变量无缝切换。
- **置顶快捷目录**：以 `00_` 开头命名的快捷目录会自动置顶并在打开面板时默认展开。

---

## 目录结构说明

```text
finder-explorer/
├── plugin.json                      # 插件清单配置
├── mcp_config.json                  # 本地 Stdio MCP 服务注册配置
├── README.md                        # 英文说明文档 (English README)
├── README.zh-CN.md                  # 简体中文说明文档
├── LICENSE                          # MIT 开源协议
├── assets/
│   └── logo.svg                     # 插件图标
├── rules/
│   └── AGENTS.md                    # 插件启用期间常驻规则（引导 AI 输出文件时附带 Finder 按钮）
├── bin/
│   ├── run-mcp.sh                   # 兼容 GUI 环境变量的 Node 启动脚本
│   └── finder-mcp.mjs               # 零依赖 Stdio MCP 服务端（实现 SEP-1865 内嵌应用协议）
├── ui/
│   └── bar.html                     # 预打包的单文件内嵌交互界面（免安装即用）
├── sidecars/
│   └── explorer/                    # 右侧面板 Finder 文件树前后端（基于官方 sidecar_sdk）
│       ├── sidecar.json
│       ├── main.mjs
│       ├── index.html
│       ├── styles.css
│       └── app.js
├── src/
│   └── bar-entry.mjs                # 内嵌交互栏前端源码
└── scripts/
    └── build-ui.mjs                 # 前端单文件重新打包脚本（`npm run build:ui`）
```

---

## 安全机制

- **纯本地运行**：仅通过本地 `127.0.0.1` 回环网关与标准输入输出（Stdio）通信，不发起任何外部网络请求。
- **严格的目录边界校验**：
  - 右侧文件树后端（`sidecars/explorer/main.mjs`）仅允许读取和操作当前会话授权的工作区目录（`workspaceUris`）；
  - 聊天内嵌工具服务端（`bin/finder-mcp.mjs`）严格限制在当前用户主目录内，并全部通过 `execFile`（禁用 `shell: true`）调用系统命令，杜绝命令注入风险。

---

## 二次开发与自定义构建（可选）

如果您修改了 `src/bar-entry.mjs` 中的按钮样式或交互逻辑，可通过以下命令重新生成单文件 `ui/bar.html`：

```bash
cd ~/.gemini/config/plugins/finder-explorer
npm install
npm run build:ui
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
