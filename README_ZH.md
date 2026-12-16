[English](README.md) | [简体中文](README_ZH.md)

# OptoDeck · 光电表征工作台

> **面向光电器件与半导体薄膜实验室的开源表征分析工作台（PL/EL 缺陷 Mapping、2D 光谱/瞬态吸收热图、J–V、XRD、GIWAXS、PL、TRPL、SEM/AFM）——适用于钙钛矿、有机光伏 OPV、QLED 及通用薄膜器件研发。**

![OptoDeck](assets/hero.jpg)

**MIT 开源协议** · **零后端纯本地架构** · **浏览器免构建 & Electron 桌面便携版**

OptoDeck 将分散的原始表征曲线、电镜/光学显微图像、二维发光缺陷 Mapping、2D 光谱热图矩阵、实验批次对比与论文/检测报告导出整合到一个离线可用的本地工作台中。所有解析、图像处理与统计均在本地内存完成，原始实验数据零上传，兼顾课题组未发表数据安全与光电检测仪器厂商 OEM 配套需求。

---

## 核心功能（v1.0.0）

### 1. PL / EL 伪彩 Mapping 与定量缺陷检测（`#mapping` · 缺陷模式）
- **多格式图像与矩阵导入**：支持拖入黑白/彩色 PL、EL 原图（`PNG`、`JPG`、`WebP`、`BMP`）、**8 / 16 / 32-bit TIFF**（内置纯 JS TIFF 解码器）及 **二维 CSV/TXT 数值矩阵**；内置「缺陷薄膜」与「高均匀薄膜」合成示例，开箱即测。
- **科研级伪彩配色与对比度映射**：支持 `Inferno`、`Viridis`、`Plasma`、`Magma`、`Turbo`、`Gray` 6 种 256 级感知均匀色表，配合 `P_min / P_max` 分位数拉伸与实时灰度直方图。
- **自动缺陷分割与面积统计**：支持 `Mean ± kσ`、`Otsu` 自动阈值与 `手动归一化阈值`，兼容暗缺陷（针孔、裂纹、死区）与亮斑异常检测；配备最小像素噪点过滤（`minPixels`），自动计算**缺陷面积占比（`%` / `mm²`）**、**发光均匀性评分（0–100）**、强度 CV（`%`）、检出缺陷数与最大单缺陷面积，并生成 Top-10 缺陷统计表与轮廓标定框。
- **自动去黑栏与鼠标拉框 ROI**：内置自适应边缘扫描算法（`detectBlackBarRoi`），可自动识别并裁除含文字/刻度线/分割线的 SEM 及仪器黑栏信息条；支持在任意画布左键拖拽直接框选 ROI（双击还原），局部选区下像素物理面积换算保持严格不变。
- **一键 A4 PDF 检测报告与多格式导出**：支持自定义机构/仪器商抬头、样品编号、设备型号与物理尺寸（`mm`），一键导出专业 **A4 PDF 检测报告**（Electron `printToPDF` 或浏览器打印视图），并支持伪彩/缺陷叠加 `PNG` 与缺陷明细 `CSV` 导出。

### 2. 2D 光谱热图与动力学切片分析（`#mapping` · 光谱模式）
- **灵活的二维矩阵解析**：支持含首行首列坐标轴 CSV/TXT、无表头单调首行首列矩阵与 3 列 `XYZ` 网格；内置原位 PL（时间–波长）与瞬态吸收 TA（`ΔA`）合成示例。
- **非线性坐标轴与零点锁白缩放**：X/Y 轴支持 `线性`、`Lin-Log`（可调阈值 `T`）与 `Log10` 映射，解决 `0–6000 ps` 等大跨度延迟时间轴早期信号压缩问题；支持 `RdBu (±)` 零点锁白（`TwoSlopeNorm` 非对称缩放）、零点对称 `±Z` 与手动 `Z_min / Z_max` 边界。
- **峰位轨迹追踪与双轴 1D 剖面联动**：自动追踪峰位漂移 `ΔY`，单击热图锁定十字准星即可同步渲染 X/Y 两条 1D SVG 剖面曲线并计算半高宽（FWHM）；支持非破坏性显示范围裁剪（输入范围或鼠标拉框放大）、`X ↔ Y` 转置与 Y 轴翻转。
- **论文级出版导出**：提供一键 **TA 论文预设**、白底预览切换、无准星与页脚的 `1800×1100` 纯净论文 PNG 导出、切片 `CSV` 及 A4 PDF 报告导出。

### 3. 多表征批次管理与对比分析（`#overview`、`#batches`、`#compare`、`#archive`、`#literature`、`#export`）
- **覆盖 13 类光电/薄膜表征**：`J–V`、`XRD`（支持 `.xrdml` 与文本格式，自动按 Cu Kα `λ = 0.15406 nm` 估算 Scherrer 晶畴尺寸 `D` 与低角度杂相峰占比）、`GIWAXS`（自动衍算晶面间距 `d = 2π/q`、相干晶畴 `Lc = 2π/FWHM_q`、Herman 取向因子 `f_H` 与 OOP/IP 强度比）、`PL`、`原位 PL`、`光浸 PL`、`原位吸收`、`TRPL`、`TA`、`SEM`、`AFM`、`光学图像`、`稳定性`。
- **曲线自动解析与参数提取**：导入两列或多列 XY 数据后自动提取核心指标（`J–V` 支持极性自动翻转并计算 `Voc / Jsc / FF / PCE`，`XRD` / `GIWAXS` 支持分窗口自动寻峰与 FWHM 计算，`PL` / `原位 PL` / `光浸 PL` / `稳定性` 自动提取峰位、出现时间或保持率）。
- **实验对比、图件并排与数据导出**：支持按条件/批次对比统计图表、多样品原始曲线叠加、多张 `SEM / AFM / 光学` 图件并排对比、待匹配数据暂存池（`#archive`）、文献 `Eg–Voc` 基准对照（`#literature`）以及 UTF-8 `CSV`、3× 高清 `PNG` 和 `SVG` 矢量图导出（`#export`）。
- **纯本地数据持久化**：结构化实验记录存于 `localStorage`，图像与原始曲线文件在桌面端自动落盘至应用私有目录（`app://optodeck/__media__/`），浏览器端自动降级至 `IndexedDB`；内置「示例数据 / 我的数据」一键隔离切换。

---

## 快速启动

### 方式一：浏览器模式（零构建，推荐快速体验）
在仓库根目录启动任意静态 HTTP 服务即可：

```bash
# Python 3
python -m http.server 8080

# 或使用 Node.js
npx serve .
```

随后在浏览器访问 `http://localhost:8080`。*（请通过本地 HTTP 服务打开，避免直接双击 `index.html` 触发 `file://` 协议限制。）*

### 方式二：Electron 桌面版与 Windows 便携 `.exe` 打包
需预先安装 [Node.js](https://nodejs.org/)（建议 v18 及以上）。

```bash
npm install
npm start
```

如需构建 Windows x64 免安装绿色便携版（输出 `dist/OptoDeck-Portable-<version>.exe`）：

```bash
npm run dist
```

---

## 项目结构

```text
OptoDeck/
├── index.html          # 主界面骨架与侧边栏/顶栏导航
├── package.json        # Electron 与 electron-builder 便携版打包配置
├── LICENSE             # MIT 开源许可证
├── assets/
│   ├── hero.jpg        # 展示封面图
│   ├── icon.png        # 应用图标
│   └── icon.ico        # Windows 可执行文件图标
├── css/
│   └── styles.css      # 浅色/深色主题与响应式界面样式
├── electron/
│   ├── main.js         # Electron 主进程、自定义 app:// 协议、本地媒体读写 IPC 与 PDF 打印
│   └── preload.js      # 上下文隔离桌面桥接接口 (window.optodeckDesktop)
└── js/
    ├── media.js        # 统一媒体存储（Electron 本地磁盘 + IndexedDB）与 8/16/32-bit TIFF 解码器
    ├── parsers.js      # XY 文本与 .xrdml 解析器及 J-V / XRD / GIWAXS / PL / 稳定性参数提取
    ├── data.js         # 表征方法与指标定义、合成示例生成器与本地数据存储
    ├── charts.js       # SVG 条件对比、趋势、曲线叠加、文献散点图渲染与 SVG/PNG 导出
    ├── ui.js           # 通用交互组件（弹窗、菜单、提示、Lightbox 大图预览）
    ├── results.js      # 批次表征分析标签页、Scherrer/GIWAXS 定量表与图件对比条
    ├── mapping.js      # PL/EL 缺陷 Mapping、自动去黑栏 ROI、2D 光谱/TA 热图与 A4 PDF 报告
    └── app.js          # 路由控制器、各视图渲染（#overview..#export）、批次/样品管理与编辑弹窗
```

---

## 路线图（Roadmap · v1.1+）

- [ ] **SEM 晶粒尺寸半自动统计**：支持读取原厂 TIFF 像素物理尺寸元数据或两点描比例尺手动标定（`nm/px`）、自动去黑栏、分水岭晶粒分割与灵敏度/最小面积滑块微调、点击删除误检、晶粒等效圆直径直方图导出及一键回填 `grain (nm)`。
- [ ] **J–V 文件夹批量导入**：支持拖入整组正反扫原始文件目录，自动配对计算迟滞因子（HI）并生成冠军器件统计箱线图。
- [ ] **UV-Vis Tauc 与 TRPL 自动拟合**：支持交互式 Tauc 带隙 `E_g` 切线拟合与双指数 TRPL 平均寿命 `τ_avg` 拟合。
- [ ] **BYOK AI 物理异常诊断卡片**：支持用户填入自有 API Key，结合多表征提取参数生成材料/器件异常排查建议。

---

## 课题组定制与设备厂商 OEM 集成

OptoDeck 核心工作台代码遵循 [MIT License](LICENSE) 永久开源免费。

如果您的**高校/科研课题组**需要定制专属机台数据格式解析器、自动化报告模板，或您是**光电/薄膜表征仪器厂商**希望为设备配套贴牌免安装分析软件（`OptoDeck OEM`：专属 LOGO 抬头、原厂格式直读、一键出具带公司抬头的 A4 PDF 检测报告），欢迎通过 GitHub Issue 或邮件 `[256605076@qq.com]` 交流。
