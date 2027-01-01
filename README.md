# Codex Project Tree · 嵌套项目树

让 Codex 侧栏按目录整理本地项目。即使只添加了 `Workspace/Website` 和 `Workspace/Mobile`，也可以直接折叠整个 `Workspace`。

**[下载最新版 ZIP](https://github.com/dyxiguajun/codex-tweaks-project-tree/releases/latest/download/ct-project-tree.zip)** · [版本与校验文件](https://github.com/dyxiguajun/codex-tweaks-project-tree/releases) · [English](docs/README.en.md)

<img src="docs/preview.png" alt="Workspace 下有六个项目，Apps 分组包含 Website 和 Mobile，蓝色文件夹指示当前会话所属项目。" width="318">

上图是用插件实际渲染的示例侧栏，项目和会话均为虚构。

## 安装

需要 [Codex Tweaks](https://github.com/codex-tweaks/codex-tweaks) API v3，以及带有 `node:sqlite`、npm、npx 的 Node.js 22.13 或更高版本。这是第三方功能包，不依赖额外的启动器或后台服务。

1. 在 Codex Tweaks 的「功能包」中选择「本地安装」，选中下载的 `ct-project-tree.zip`。希望以后从 Git 更新，可以改用「从 Git 安装」，填写以下地址并选择最新稳定版本标签。

   ```text
   https://github.com/dyxiguajun/codex-tweaks-project-tree.git
   ```

2. 找到 `ct-project-tree`，按提示编译。检查源码与权限，信任后为本次构建授权 Node 并启用。不要同时启用另一套项目树。
3. 通过 Tweaks 连接 Codex，侧栏选择按项目分组。展开「显示更多」，找到两个有共同父目录的本地项目。默认启用自动分组，无需配置路径。

**在父目录新建对话**　Mac 上点击分组右侧的 **＋**，Codex 会打开对应文件夹的新建会话页。首次使用时可能需要确认添加文件夹。点击文件夹图标或名称只展开和折叠，折叠时仍可使用 ＋。已有原生项目行时沿用 Codex 的新建聊天按钮。其他平台请先把父目录添加为本地项目。插件不发送消息、不导入或删除对话、不在磁盘上移动项目。

## 使用

| 操作 | 效果 |
| --- | --- |
| 点击分组，或聚焦后按 Enter、空格、←、→ | 折叠或展开，数字表示该分组下侧栏已加载的项目数 |
| 拖动真实项目标题 | 在同级调整顺序，子项目随父项目移动，靠近边缘可滚动 |
| 按 Esc 或在列表外松开 | 取消拖动，慢松手也不会误点项目 |
| 聚焦项目后按 Alt / Option + Shift + ↑ 或 ↓ | 上移或下移同级项目 |
| Alt / Option + Shift + Home | 恢复当前同级的默认顺序 |

打开 **设置 → Project Tree** 可关闭自动分组，仅保留真实项目层级，也能看到索引项目数和侧栏匹配情况。宿主未提供设置扩展时，默认分组仍可使用。停用插件会清理标记、样式和监听器，恢复原生侧栏，保留本机排序偏好。

## 为什么还是平铺的？

- **没有匹配项目**　确认 Tweaks 已连接正确的 Codex 实例，当前构建已获 Node 授权，双方使用相同的 `CODEX_HOME`。切回项目视图并展开更多项目。窗口可见时约每四秒刷新一次，索引忙时会重试。
- **只有一个目录分支**　自动分组从至少两个不同子分支推断共同目录，省略冗长的单分支路径。盘符根、共享根、主目录及其上级、主目录下的 Desktop、Documents、Downloads 和隐藏路径不会自动生成分组。已登记的真实父项目仍可嵌套。
- **看不到某个项目或对话**　只处理 Codex 已加载的本地项目。远程项目保持原样。同路径不同 ID 的项目各自保留，多根项目只按共同路径归组。客户端过滤、分页或隐藏的对话需在 Codex 中查找。缩进最多显示五级。

## 升级与回退

Git 安装可在 Tweaks 中更新到最新稳定标签，回退时选之前的标签。手动安装先保留旧 ZIP 和本地修改。若 Tweaks 提示同名包已存在，先停用并备份该功能包，再从功能包管理页移除旧副本、安装需要的 ZIP。每次换版本后按提示重新编译和授权。也可以仅关闭自动分组。

## 权限与隐私

**Node 授权允许以当前用户身份执行本地代码。** 下列只读范围是本包的实现约定，宿主授予的权限本身更广。建议先检查 [Node 入口](src/node.js)、[目录计算](src/workspace.js) 和 [渲染入口](src/index.js)。

- 在绝对路径 `CODEX_HOME` 或默认的 `~/.codex` 中，只读查询 `.codex-global-state.sqlite` 的项目、顺序、ID 映射，以及 `state_5.sqlite` 的 `projects`、`project_roots` 项目字段。支持只有一种索引的客户端。macOS 和 Linux 上还检查主目录内已登记根路径最后一段的单层符号链接，仅使用仍在主目录内的目标。
- Mac 上点 ＋ 时，Node 按当前索引重新核对分组 ID，用系统 `/usr/bin/open` 将对应目录交给 `com.openai.codex`。不接受页面提供的路径或命令。Codex 可能据此登记新的本地项目。可选的包私有 `folders.json` 支持以绝对路径数组设置 `keepFolders`（保留单分支分组）和 `auxiliaryRoots`（分组时忽略多根项目中的附加目录）。
- 向侧栏返回项目 ID、别名、层级、分组短名称和新建按钮可用状态。渲染端使用项目标题、开合和选中标记。排序、折叠和分组开关保存在当前客户端 `localStorage` 的 `ct-project-tree:` 键下。
- 可在包私有的 `folders.json` 中设置 `"registeredOnly": true`。此时仅按已登记的真实项目建立层级，没有特殊目录，也不创建临时分组。Mac 上另可放置本机的 `library.json` 归类清单，格式见[文件夹视图](docs/folder-view.md)。仅启用清单时查询指定会话的名称、ID、归档状态和项目归属，将本地入口的标题和 ID 传给侧栏。点会话标题通过系统打开原会话，工作目录和权限保持不变。关闭自动分组可恢复原生入口。
- 运行时不联网，不请求模型，不遍历目录，不读取聊天正文或 API 密钥。无第三方 npm 运行依赖。宿主下载安装和编译工具时可能需要网络。

## 兼容性与开发

面向 Codex Tweaks API v3。在 macOS 上用独立 Chrome 侧栏验证交互，测试覆盖 Windows 盘符、大小写和 UNC 路径。模拟侧栏及跨平台自动测试不能替代各版本桌面客户端验收。旧版渲染器可能按原生顺序移动 Tab 焦点。

源码测试和打包步骤见 [回归检查](https://github.com/dyxiguajun/codex-tweaks-project-tree/tree/main/checks)。采用 [MIT 许可证](LICENSE)。
