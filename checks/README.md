# 项目树回归检查

从仓库根目录执行。测试依赖单独锁定在本目录，插件运行不依赖它们。测试使用临时 SQLite 和虚构项目，无需启动 Codex 或登录账号。

```sh
node --test
npm ci --prefix checks --ignore-scripts --no-audit --no-fund
npm test --prefix checks
```

## 交互检查

| 场景 | 预期 |
| --- | --- |
| 在移动满 6 像素前按 Esc，或取消后慢松手 | 不移动、不误点，下一次真实点击可用 |
| 拖动时移除源项目、折叠上级、过滤同级，或在同一帧松手 | 取消失效的落点并清掉浮层 |
| 重命名、输入法组合、菜单间隙、触摸、聊天行、已消费的快捷键 | 交还原生操作 |
| 切换选中会话、刷新无关文字 | 保持项目结构和有效拖动 |
| 文件夹开合和右侧新建会话 | 两个入口独立，模拟打开正确目录，不提交消息，不执行外部程序 |
| 父项目暂未显示或随后加载 | 临时分组被原生项目行替换，保留已有聊天按钮 |
| 切换自动分组、清除跨窗口偏好、停用和重新挂载 | 保留真实层级，清掉过期样式和事件 |
| 两种项目索引、URI、同路径项目、跨盘和 UNC、单层链接 | 兼容可用索引，隔离无关路径，不返回完整根目录 |

## 浏览器复现

以下为 macOS / Linux 示例。用 Tweaks 对应的 esbuild 生成独立渲染包，再用本机 Chrome 和 Playwright CLI 验收。仅将生成的演示目录提供给回环地址。

```sh
node checks/browser-fixture.mjs
node checks/sidebar-fixture.mjs
npx --yes esbuild@0.25.9 src/index.js --bundle --platform=browser --format=cjs --target=chrome120 --sourcemap=inline '--define:process.env.NODE_ENV="production"' --outfile=dist/interaction-review/bundle.js
TREE_CHECK_BUNDLE="$PWD/dist/interaction-review/bundle.js" node --test checks/interaction.mjs
python3 -I -B -m http.server 48621 --bind 127.0.0.1 --directory dist/interaction-review
```

在另一个终端的同一仓库中运行。测试只重置该本机演示站点的项目树偏好。浏览器脚本作为 Playwright CLI 函数表达式读取，结尾不要加分号。

```sh
playwright-cli --session tree-review open http://127.0.0.1:48621/ --browser=chrome
playwright-cli --session tree-review snapshot
playwright-cli --session tree-review run-code --filename checks/browser.js
playwright-cli --session tree-review run-code --filename checks/browser-folders.js
playwright-cli --session tree-review run-code --filename checks/browser-library.js
playwright-cli --session tree-review run-code --filename checks/browser-sidebar.js
playwright-cli --session tree-review close
```

检查 `dist/interaction-review/preview.png` 后停止临时服务。浏览器用例覆盖 Tab 顺序、拖动、边缘滚动、折叠、持久化、设置和几何布局。它们不包含桌面端的原生菜单、真实输入法或屏幕阅读器。

## 发布包

`node checks/package.mjs HEAD` 从 Git 提交导出 `dist/release/ct-project-tree.zip` 和 `SHA256SUMS.txt`。也可传已存在的版本标签，脚本会检查标签和清单版本是否一致。只包含入口、源码、说明、预览和许可证。发布前在独立 Tweaks 配置中安装 ZIP 并检查编译、授权提示和停用清理。

在隔离示例页执行 `playwright-cli --session tree-review run-code --filename checks/browser-library.js` 可验证真实父目录、合并入口、展开更多、键盘和卸载恢复。示例只记录点击 ID，不调用本机 Codex。
