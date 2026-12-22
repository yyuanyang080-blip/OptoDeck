# OptoDeck 双端更新

在项目根目录维护一份 `index.html`、`js/`、`css/` 和 `assets/`。桌面窗口、附件读写和 PDF 导出由 `electron/` 处理。不要直接修改构建目录或旧的便携版。

## 修改和验证

首次安装使用 Node.js 22.12 及以上版本和 `npm ci`。本地安装脚本需要 Windows x64 与 PowerShell 7（`pwsh.exe`）。

- `npm test` 生成网页并用隔离的 Electron 配置和虚拟样品测试桌面、网页两种环境。`scripts/exports.cjs` 另外校验桌面版范围筛选、Mapping 样品归属和导出反馈。它用临时路径代替原生另存为对话框，拦截打开文件夹请求，实际写入合成示例文件。打包后可用 `node_modules\.bin\electron.cmd scripts/exports.cjs --built` 单独复测。
- `scripts/condition-axis.cjs` 随导出测试运行。使用 3、6、10、18、32 组虚拟条件检查对比页、导出页及放大窗口。测试会重新解析 SVG、解码 PNG，检查各组文字的边界、样本数及完整画布。自定义简称和显示角度只在当前窗口保留。
- `npm run build:web` 仅生成 `dist/web/`。可通过 `python -m http.server 8080 --bind 127.0.0.1 --directory dist/web` 本地预览。
- `npm run dist` 生成网页和 Windows x64 便携版，复用 Electron 的本地缓存并校验官方归档 SHA-256。打包时禁用发布，包含项目许可证，核对应用清单、版本和共享前端文件，输出 EXE 及同名 `.sha256` 文件。
- `npm test` 和 `npm run test:built` 分别验证源码及打包代码，均包括 `scripts/records.cjs`。测试在临时目录中生成两种历史资料库、多个目录和同一目录下的双来源记录，核对重号、失败回滚、附件引用、损坏记录保护以及多标签页并发。
- 保存工作并退出 OptoDeck 后运行 `npm run sync`。它完成双端构建、校验和打包后的隔离测试，再将便携版安装到 `%LOCALAPPDATA%\Programs\OptoDeck\OptoDeck-Portable.exe`，并更新桌面快捷方式。再次安装时上一版保留为 `OptoDeck-Portable.exe.previous`。

## 发布范围

本地构建和测试不上传 GitHub。网页构建目录只包含共用前端文件。新增脚本和资源时，请同步核对 `.gitignore`、`package.json` 的 `build.files` 和桌面静态资源清单。新增文件类型时同时检查 `scripts/web.cjs`。

仓库中的 Pages 工作流只支持从 main 手动触发，仅部署 `dist/web/`。将来启用时需要在仓库设置中选择 GitHub Actions 作为 Pages 来源。若仓库仍从分支根目录发布，推送到发布分支仍可能更新站点。Windows 分发使用版本化的 EXE、同名校验文件和 LICENSE。构建日志、调试配置及整个 dist 目录不应打包上传。

锁文件固定测试过的依赖。overrides 用于处理构建工具的间接依赖公告。更新打包工具后复查 overrides 是否仍需保留，运行 npm audit、全新构建和打包后测试。仅验证过 Windows x64 交付流程。

## 实验数据

- 桌面版按用户目录和存储来源识别资料库。首次启动使用 `app://optodeck`。历史来源与其配套键名继续原位读取。存在多套记录时，启动时由用户选择，不做合并或搬迁。两套来源共用同一附件目录时保留被移除的文件，保护另一个来源可能引用的内容。
- 有效的本地参数映射可以放在 Electron 的 appData 目录中。Windows 路径为 `%APPDATA%\OptoDeck-local.json`。文件可选，只读，不参与打包。格式示例为 `{"fields":[{"key":"customA","name":"参数 A","unit":"K"}],"aliases":{"Example":"E"}}`。键名应对应历史记录中的自定义数字字段。编辑并保存样品时会把已识别字段转为制备参数，未配置的字段原样保留。
- 网页版保留浏览器本地的 `optodeck.user.v1` 与 `optodeck-media-v1`。两端之间没有数据同步或上传流程。
- 测试用 `npm test`。`npm start` 会按照桌面版逻辑寻找已有用户数据。
- 数据备份应在退出应用后保存到项目以外的本地目录。备份整套资料库及可选的本机映射。不要将数据、备份、用户配置或实验导出放入源码、示例、构建产物或版本库。回退程序时先关闭应用，优先切换快捷方式到旧版，不要用旧备份覆盖新增实验记录。

## 升级与恢复

### Windows 桌面更新

从 v1.3.0 开始，Windows x64 构建还需系统 .NET Framework 4.x 的 64 位 C# 编译器。`scripts/updater-build.cjs` 编译 `electron/Update.cs`，由 electron-builder 将助手放入 `resources/OptoDeck.Update.exe`。无需用户安装 Node.js、PowerShell 7 或开发工具即可在便携版中更新。开发模式不自动联网。

应用只请求 [GitHub 的最新正式版接口](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)，固定仓库为 `yyuanyang080-blip/OptoDeck`。未来发布时应使用 `vX.Y.Z` 或 `X.Y.Z` 格式的稳定版标签，在 Release 正文填写更新日志，同时提供 `OptoDeck-Portable-X.Y.Z.exe` 和构建生成的同名 `.exe.sha256`。保留校验文件中的准确文件名。没有匹配的资产时仍会显示日志，安装按钮不可用。不要手动替换发布中的单个文件。构建脚本始终禁用发布。

客户端只接受该仓库对应标签的下载地址，后续跳转限定到 GitHub 的 HTTPS 资产域名。除文件大小和校验清单外，还会核对 GitHub 提供的资产摘要（如有）。当前没有独立的代码签名或发布签名，请保护仓库发布权限。更新检查不需要账号、令牌、实验元数据或用户目录路径。

下载通过后，主进程锁定写入，保存当前资料库的记录、附件和配置。程序正常退出并释放便携版启动器后，独立助手才在同一卷替换 EXE。新版隐藏启动，在写入版本标记前核对所选资料库、来源、全部记录原文、附件及本机字段摘要和首页就绪信号。超时或启动异常时只退出该次试运行，再回退并启动旧程序。不会自动恢复旧实验记录覆盖当前资料库。

更新会保留更新前备份和新版本首次打开时的原始库备份。请预留两套资料库和程序副本的空间。上一版程序在原程序旁的 `.optodeck-update-<编号>/previous.exe`。若文件权限、外部锁定等问题阻止自动回退，请退出程序，核对旧程序，再从该目录取回旧版 EXE。不要把实验库复制到程序目录。

运行 `node scripts/updates.cjs` 或加 `--built`，使用合成记录、内存中的发布接口和临时 Windows 启动器验证更新和回退。该测试不访问公开仓库。打包时应保留握手协议的兼容性，变更记录格式前需考虑旧版回退的可读性。

### 网页与资料库

发布前同步更新 `package.json`、锁文件根版本、`index.html` 中的 `optodeck-version` 和脚本及样式的版本查询参数。`scripts/web.cjs` 会检查版本是否一致。网页按需获取同目录的 `index.html`，仅允许同源响应，省略凭据和来源网址。检查使用独立查询参数，更新确认后才重新打开同站点的入口并保留页面路由。发布时应一次性部署整个 `dist/web/`。

桌面在选择目录、获得单实例锁后，先将原始 `Local Storage` 和 `media` 复制到独立目录并校验，再由无 preload 的只读页面读取两个历史来源。升级快照会保留原始库和可恢复的记录。快照写入临时目录，清单和文件校验完成后才发布，并在资料库中更新 `.optodeck-version`。没有版本标记的历史库同样受保护。不要删除失败后的临时副本，直到确认资料安全。

手动备份和恢复前备份使用当前来源的记录原文、完整媒体目录和可选字段配置。恢复按清单摘要、文件大小与 SHA-256、记录结构、附件引用和曲线数据点逐项检查。目录名含清单摘要，请勿重命名。校验用于发现损坏，不能证明来源可信。仅使用自己保管的快照。恢复只新增缺少的附件，保留已有文件，并在最后对比当前记录后一次写入、回读和重载。请勿用备份直接覆盖运行中的 Chromium 数据库。

`node scripts/maintenance.cjs` 使用临时目录和回环站点模拟升级、损坏、取消、恢复和网页更新。加 `--built` 验证打包版本。原生恢复确认框和文件浏览器在自动化测试中由测试代码代理。

## 记录写入

界面写入使用 `P.store.change((user, edit, media) => { ... })`。向 user 的集合追加或移除记录，修改已有对象时先调用 edit 取得副本。写入附件用回调传入的 media。存储层负责比对记录快照、提交后清理未引用附件及失败时回收新增附件。回调失败时保留表单，不显示保存成功。网页版在支持 Web Locks 的环境中串行提交，保存前复查快照。出现冲突时提示用户复制草稿并刷新页面。
