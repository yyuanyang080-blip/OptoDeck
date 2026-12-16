[English](README.md) | [简体中文](README_ZH.md)

# OptoDeck

> **Open-source characterization & analysis workbench for optoelectronics & photovoltaics (PL/EL Defect Mapping, 2D Spectral/TA Heatmaps, J-V, XRD, GIWAXS, PL, TRPL, SEM/AFM) — built for perovskite, OPV, QLED & thin-film labs.**

![OptoDeck](assets/hero.jpg)

**MIT License** · **Zero-Backend Local-First Architecture** · **Browser (Zero-Build) & Electron Desktop (Windows Portable)**

OptoDeck unifies raw characterization curves, microscopy images, 2D defect maps, 2D spectral matrices, batch comparison tables, and publication-ready figure/report exports into one offline-capable workspace. Every calculation runs locally in browser/Electron memory with zero cloud upload, making it safe for unpublished lab data and directly adaptable for optical inspection OEMs.

---

## Core Capabilities (v1.0.0)

### 1. PL / EL Defect Mapping & Quantitative Inspection (`#mapping` · Defect Mode)
- **Multi-Format Input**: Drop in monochrome or color PL/EL images (`PNG`, `JPG`, `WebP`, `BMP`), **8 / 16 / 32-bit TIFF** (built-in pure JS TIFF decoder), or **2D numeric CSV/TXT intensity matrices**. Built-in synthetic defect-film and high-uniformity demo presets are included for instant evaluation.
- **Perceptual Colormaps & Contrast Scaling**: Switch between `Inferno`, `Viridis`, `Plasma`, `Magma`, `Turbo`, and `Gray` 256-entry LUTs with interactive `P_min` / `P_max` percentile clipping and synchronized intensity histograms.
- **Automated Defect Segmentation**: Supports `Mean ± kσ`, `Otsu` automatic thresholding, and `Manual` normalized thresholding for both dark defects (pinholes, cracks, dead zones) and bright anomalies, plus minimum-pixel noise filtering (`minPixels`).
- **Quantitative Metrics & Top-10 Table**: Computes defect area fraction (`%` & `mm²`), **Uniformity Score (0–100)**, intensity CV (`%`), defect count, and largest single defect area based on configurable physical sample dimensions (`mm`), with a Top-10 connected-component table and bounding-box overlay.
- **Auto Dark-Bar Crop & Interactive Drag ROI**: Automatically detects and trims dark instrument/SEM info bars (`detectBlackBarRoi`), supports left-click drag ROI selection on any canvas (double-click to reset), and keeps physical pixel scale invariant.
- **One-Click A4 PDF Inspection Report & Exports**: Generates an A4 inspection report with customizable organization/vendor header, sample ID, device model, and physical dimensions (via Electron `printToPDF` or browser print view), alongside `PNG` (pseudocolor / defect overlay) and `CSV` defect exports.

### 2. 2D Spectral Heatmap & Dynamics Slicing (`#mapping` · Spectral Mode)
- **Flexible 2D Matrix Parsing**: Parses time–wavelength in-situ PL, transient absorption (`TA`, `ΔA`), headered CSV/TXT matrices, monotonic unlabeled matrices, and 3-column `XYZ` grids (built-in in-situ PL and TA pump-probe demos included).
- **Nonlinear Axis Scaling & Zero-Locked Diverging Norm**: Supports `Linear`, `Lin-Log` (configurable threshold `T`), and `Log10` X/Y axis mapping to resolve early-time ultrafast dynamics across wide delay spans (e.g. `0–6000 ps`), paired with `RdBu (±)` zero-locked `TwoSlopeNorm` scaling, optional symmetric `±Z`, and manual `Z_min / Z_max` bounds.
- **Interactive Crosshair Slicing & Peak Trajectory**: Tracks peak wavelength shift (`ΔY`), pins crosshairs anywhere on the heatmap to render synchronized 1D X/Y SVG profile slices with FWHM readout, and supports non-destructive display-range zoom (`X/Y` bounds or drag-box zoom), matrix transpose (`X ↔ Y`), and Y-axis flip.
- **Publication Export**: Includes a one-click **TA Publication Preset**, white-background preview, clean publication `1800×1100` PNG export (without crosshairs or footer), slice `CSV`, and A4 PDF report.

### 3. Multi-Modal Characterization & Batch Comparison (`#overview`, `#batches`, `#compare`, `#archive`, `#literature`, `#export`)
- **13 Characterization Types**: `J–V`, `XRD` (supports `.xrdml` & ASCII formats, Scherrer crystallite size `D` via Cu Kα `λ = 0.15406 nm`, and low-angle secondary-phase ratio), `GIWAXS` (`d = 2π/q`, coherence length `Lc = 2π/FWHM_q`, Herman `f_H`, OOP/IP ratio), `PL`, `In-situ PL`, `Light-Soaking PL`, `In-situ Abs`, `TRPL`, `TA`, `SEM`, `AFM`, `Optical`, and `Stability`.
- **Automatic 1D Curve Parsing & Extraction**: Extracts key parameters from imported XY data (`Voc`, `Jsc`, `FF`, `PCE` with auto polarity normalization on `J–V`; peak `2θ`/FWHM on `XRD`; peak `q`/FWHM on `GIWAXS`; peak/FWHM on `PL`; onset on `In-situ PL`; `t50` on `Light-Soaking PL`; duration/retention on `Stability`).
- **Batch Analysis & Visual Comparison**: Interactive condition/trend plots, multi-sample curve overlay, side-by-side `SEM / AFM / Optical` image comparison, unlinked data staging (`#archive`), literature benchmark tracker (`Eg–Voc` loss classification, `#literature`), and UTF-8 `CSV` / 3× `PNG` / vector `SVG` exports (`#export`).
- **Local-First Persistence**: Stores experiment metadata in `localStorage` and binary images/curves in Electron local app-data (`app://optodeck/__media__/`) or browser `IndexedDB` fallback, bundled with a built-in synthetic demo dataset (`Demo` / `My Data` switch).

---

## Quick Start

### Option 1: Browser Mode (Zero Build Step)
Serve the repository directory with any static HTTP server:

```bash
# Python 3
python -m http.server 8080

# or Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser. *(Use an HTTP server rather than `file://` so browser module behaviors and downloads work cleanly.)*

### Option 2: Desktop Mode (Electron & Windows Portable `.exe`)
Requires [Node.js](https://nodejs.org/) (v18+ recommended).

```bash
npm install
npm start
```

To build a standalone Windows x64 portable executable (`dist/OptoDeck-Portable-<version>.exe`):

```bash
npm run dist
```

---

## Project Architecture

```text
OptoDeck/
├── index.html          # Main application shell & Liquid Glass navigation
├── package.json        # Electron & electron-builder portable packaging config
├── LICENSE             # MIT License
├── assets/
│   ├── hero.jpg        # Showcase cover image
│   ├── icon.png        # App icon
│   └── icon.ico        # Windows icon
├── css/
│   └── styles.css      # Light/Dark theme UI & responsive layout styles
├── electron/
│   ├── main.js         # Electron main process, custom app:// protocol, disk media IPC & printToPDF
│   └── preload.js      # Context-isolated desktop bridge (window.optodeckDesktop)
└── js/
    ├── media.js        # Unified asset storage (Electron disk + IndexedDB) & 8/16/32-bit TIFF decoder
    ├── parsers.js      # XY text & .xrdml parser + J-V / XRD / GIWAXS / PL / Stability metric extractors
    ├── data.js         # Characterization schema, synthetic demo generator & local state store
    ├── charts.js       # SVG condition/trend/curve/scatter chart renderer & SVG/PNG exporters
    ├── ui.js           # Shared UI primitives (menus, sheets, dialogs, toasts, lightbox)
    ├── results.js      # Batch characterization analysis tabs, Scherrer/GIWAXS tables & image strip
    ├── mapping.js      # PL/EL Defect Mapping, auto dark-bar ROI, 2D Spectral/TA Heatmap & PDF reports
    └── app.js          # Hash router, views (#overview..#export), sample/batch CRUD & method editor
```

---

## Roadmap (v1.1+)

- [ ] **SEM Semi-Automatic Grain Size Statistics**: Automatic TIFF pixel-size metadata parsing + 2-point scale-bar calibration, dark-bar cropping, watershed segmentation with sensitivity/area sliders, click-to-remove/manual correction, grain-size distribution histogram, and one-click fill into `grain (nm)`.
- [ ] **Batch J–V Folder Import**: Drag-and-drop folder ingestion with automatic forward/reverse pairing, Hysteresis Index (`HI`) computation, and champion device boxplots.
- [ ] **Automated Tauc & TRPL Fitting**: Interactive UV-Vis Tauc plot (`E_g`) linear edge fitting and bi-exponential TRPL (`τ₁ / τ₂ / τ_avg`) nonlinear decay fitting.
- [ ] **BYOK AI Physical Diagnostic Cards**: Optional bring-your-own-key assistant combining rule-based checks with multi-modal parameter diagnostics.

---

## Custom Lab & Instrument OEM Integration

OptoDeck's core workbench is open-source under the [MIT License](LICENSE).

For **university research groups** needing custom instrument data-format parsers or tailored Origin/report workflows, or **optical/characterization equipment manufacturers** looking for white-label bundled analysis software (`OptoDeck OEM` portable desktop edition with custom branding, format adapters, and automated PDF inspection reports), feel free to open a GitHub Issue or reach out via `[256605076@qq.com]`.
