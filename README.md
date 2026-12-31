# Codex Project Tree · 嵌套项目树

让 Codex 侧栏按本机文件夹层级显示已有项目。折叠父项目时，一起收起它下面的子项目和聊天。

[English](docs/README.en.md) · [下载 ZIP](https://github.com/dyxiguajun/codex-tweaks-project-tree/releases/latest/download/ct-project-tree.zip) · [版本记录](https://github.com/dyxiguajun/codex-tweaks-project-tree/releases)

<img src="docs/preview.png" alt="示例侧栏中，Studio 包含 Design Kit、Website 和 Mobile。拖动 Mobile 时，蓝线标出它将放在 Design Kit 之前。" width="300">

截图来自用虚构项目搭建的测试侧栏，使用发布包的渲染代码。

## 使用效果

- **自动嵌套**　例如已添加 `Studio` 和 `Studio/App/Icons`，`Icons` 会显示在 `Studio` 下。以后再添加 `Studio/App`，`Icons` 会自动归到 `App` 下。
- **简约文件夹**　白色图标区分开合，当前会话所属的展开项目显示蓝色。每级缩进 18 像素，最多显示五级缩进。
- **同级排序**　拖动项目名时，蓝线和浮动文字标出落点。父项目带着下级一起移动。按 Esc 或移出列表后松开可取消。
- **保留原有操作**　点击项目名可折叠或展开。聊天拖动、菜单和新建聊天仍由客户端处理。

## 安装

这是非官方的 [Codex Tweaks](https://github.com/codex-tweaks/codex-tweaks) API v3 功能包。需要 Node.js 22.13 或更高版本，带有 `node:sqlite`、npm 和 npx。不需要 Cockpit Tools、管理员启动器或单独的后台服务。

1. 在 Codex Tweaks 的「功能包」页选择「从 Git 安装」，填写下方仓库地址，选择最新语义版本标签。也可以下载上面的 ZIP，在「本地安装」中直接选择压缩包。

   ```text
   https://github.com/dyxiguajun/codex-tweaks-project-tree.git
   ```

2. 找到 `ct-project-tree`，按提示编译。查看源码和权限说明，确认信任后，再授权当前版本的 Node 部分并启用。
3. 通过 Codex Tweaks 连接 Codex，将侧栏设为按项目分组。若部分项目尚未显示，点击「显示更多」。不要同时启用另一套项目树。

停用时，插件会移除样式、排序标记和事件监听，恢复原侧栏。升级或重新启用后，宿主可能再次要求授权。

## 交互

| 操作 | 效果 |
| --- | --- |
| 拖动项目标题 | 按可见位置调整同级顺序，靠近边缘可自动滚动 |
| Esc | 取消本次拖动 |
| Alt + Shift + ↑ / ↓ | 上移或下移已聚焦的项目 |
| Alt + Shift + Home | 恢复当前同级的默认顺序 |

排序仅影响当前客户端的显示，不移动磁盘文件、不修改项目或聊天归属。显示顺序按父项目保存，停用后保留。

## 权限与隐私

**Node 授权具有当前用户的完整本地执行权限。** 宿主没有把这项权限限制为只读。建议在授权前检查 [Node 入口](src/node.js) 和 [目录匹配代码](src/hierarchy.js)。

- Node 部分通过只读 SQLite 连接，查询 `$CODEX_HOME/.codex-global-state.sqlite` 的三项设置，分别为本地项目、项目顺序和项目 ID 映射。未设置绝对路径 `CODEX_HOME` 时使用 `~/.codex`。只向侧栏返回项目 ID、别名和父子关系。
- 渲染部分读取项目标题、开合状态和会话选中标记。拖动后的 ID 顺序保存在本机 `localStorage` 的 `ct-project-tree:order:1` 中。
- 运行时不联网，不请求模型，不读取 API 密钥、聊天正文或项目目录中的文件。没有第三方 npm 运行依赖。宿主下载安装和编译工具时可能需要网络。

## 兼容性与限制

在 Windows 上用 Codex Tweaks 3.5.13、Node.js 26 验证了编译、数据库读取和独立测试侧栏。macOS 尚未实机验证。不同版本的客户端可能改变侧栏结构和项目数据库格式。

- 只组织已经注册的本地项目。不会扫描硬盘导入目录。多根项目保持独立，远程项目不参与嵌套。同名或同路径项目不会自动合并。
- 只比较规范化后的路径，不解析符号链接。当父项目被过滤掉时，子项目暂时挂到最近的可见上级。
- 侧栏可见时约每四秒重新读取一次索引。暂时读不到索引时保留上一次结果。若一直没有层级，请检查 Node 版本、宿主授权以及 Codex Tweaks 与 Codex 是否使用同一个配置目录。

## 开发与许可

运行 `node --test` 验证路径匹配和 SQLite 读取。用 Codex Tweaks 的本地安装功能选择仓库根目录即可编译。详见 [MIT 许可证](LICENSE)。
