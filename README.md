[English](README.md) | [简体中文](README_ZH.md)

# OptoDeck

> **Open-source characterization & analysis workbench for optoelectronics & photovoltaics (PL/EL Defect Mapping, 2D Spectral/TA Heatmaps, J-V, XRD, GIWAXS, PL, TRPL, SEM/AFM) — built for perovskite, OPV, QLED & thin-film labs.**

![OptoDeck](assets/hero.jpg)

**MIT License** · **Zero-Backend Local-First Architecture** · **Browser (Zero-Build) & Electron Desktop (Windows Portable)**

OptoDeck unifies raw characterization curves, microscopy images, 2D defect maps, 2D spectral matrices, batch comparison tables, and publication-ready figure/report exports into one offline-capable workspace. The app processes measurements locally. The browser and desktop editions have independent storage. Keep a separate backup of your records and attachments.

---

## Core Capabilities (v1.3.0)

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
- **Local-First Persistence**: Stores experiment metadata in `localStorage` and binary images/curves in Electron local app-data (under the selected local profile) or browser `IndexedDB` fallback, bundled with a built-in synthetic demo dataset (`Demo` / `My Data` switch).

---

## Upgrading and saving records

**Windows updates** — Starting in 1.3.0, the packaged desktop app checks [GitHub Releases](https://github.com/yyuanyang080-blip/OptoDeck/releases) at startup. Use 检查更新 in the sidebar or compact More menu for manual checks or to disable startup checks. GitHub receives a request for public release metadata. Experimental data and paths stay on the device. Offline work remains available.

Read the release notes, save your work and choose 备份并更新. The Windows x64 portable edition downloads the package and checksum, verifies size and SHA-256, and makes a verified backup before exiting. A local helper replaces the executable in place. If replacement or the initial launch check fails, it attempts to restore and relaunch the previous binary. The new version must load the workspace and match the pre-update records, media and field settings. Keep enough free space and write access to the program directory. Checksums detect corruption. Trust in the publisher depends on the official repository.

Versions through 1.2.0 require a manual upgrade first. Use manual updates for unpacked builds or executables renamed outside the standard OptoDeck naming scheme.

**Desktop** — Save your work and exit the previous version. Starting with 1.2.0, the first launch of a new version backs up each existing library as you open it. The snapshot includes the original local storage files, media and optional local field mapping. The app checks SHA-256 for every file. If the copy or verification fails, check permissions and free disk space before retrying.

**Backup and restore** — Choose 备份与恢复 in the sidebar or the compact More menu to make a manual backup, verify a snapshot, open the folder or restore saved records. Restore verifies the snapshot again, asks for confirmation and makes a recovery copy of your current data before switching the selected origin's records and reloading. Save drafts and temporary analyses first. Conflicting attachments get fresh names. Shared field settings stay unchanged. Find any previous mapping in `data/OptoDeck-local.json` in the snapshot.

Windows saves snapshots in separate library folders under `%APPDATA%\OptoDeck-Backups\`. They contain unencrypted, private experimental data. Keep a second copy on a trusted separate device. Snapshots are retained until you remove them. A copy with damaged records or missing attachments is flagged and blocked from restoration.

**Web** — Select 检查更新 in the sidebar or More menu to check the current site's published version. Save drafts and temporary analyses before confirming a reload. Use the original site and browser profile to keep web records and attachments. For files opened directly from disk, replace the complete web bundle manually. Desktop backups exclude browser data.

Sample IDs must be unique within a batch. Edit an existing sample to add measurements. If another tab has saved changes, copy your draft and reload. A failed save leaves the form open. Clearing site data can erase web records and attachments. Exports may contain names, notes and results, so review them before sharing.

## Quick Start

### Option 1: Browser Mode (Zero Build Step)
Serve the repository directory with any static HTTP server:

```bash
# Python 3
python -m http.server 8080 --bind 127.0.0.1

# or Node.js
npx serve -l tcp://127.0.0.1:8080 .
```

Then open `http://localhost:8080` in your browser. *(Use an HTTP server rather than `file://` so browser module behaviors and downloads work cleanly.)*

### Option 2: Desktop Mode (Electron & Windows Portable `.exe`)
Requires [Node.js](https://nodejs.org/) (v22.12+).

```bash
npm ci
npm start
```

To build a standalone Windows x64 portable executable (`dist/OptoDeck-Portable-<version>.exe`):

```bash
npm run dist
```

---

On Windows, `npm run sync` builds both targets, tests them with synthetic data and updates the desktop shortcut. Requires PowerShell 7. No files are published. See [the maintenance guide](DEVELOPMENT.md).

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
│   ├── profile.js      # Local library selection and optional field labels
│   ├── backups.js      # Pre-upgrade snapshots, verification and attachment recovery
│   ├── updates.js      # Release checks, verified downloads and startup validation
│   ├── Update.cs       # Windows portable replacement and rollback helper
│   └── preload.js      # Context-isolated desktop bridge (window.optodeckDesktop)
└── js/
    ├── media.js        # Unified asset storage (Electron disk + IndexedDB) & 8/16/32-bit TIFF decoder
    ├── parsers.js      # XY text & .xrdml parser + J-V / XRD / GIWAXS / PL / Stability metric extractors
    ├── data.js         # Characterization schema, synthetic demo generator & local state store
    ├── charts.js       # SVG condition/trend/curve/scatter chart renderer & SVG/PNG exporters
    ├── ui.js           # Shared UI primitives (menus, sheets, dialogs, toasts, lightbox)
    ├── results.js      # Batch characterization analysis tabs, Scherrer/GIWAXS tables & image strip
    ├── mapping.js      # PL/EL Defect Mapping, auto dark-bar ROI, 2D Spectral/TA Heatmap & PDF reports
    ├── maintenance.js  # Desktop backup manager and web version checks
    └── app.js          # Hash router, views (#overview..#export), sample/batch CRUD & method editor
```

---

## Roadmap

- [ ] **SEM Semi-Automatic Grain Size Statistics**: Automatic TIFF pixel-size metadata parsing + 2-point scale-bar calibration, dark-bar cropping, watershed segmentation with sensitivity/area sliders, click-to-remove/manual correction, grain-size distribution histogram, and one-click fill into `grain (nm)`.
- [ ] **Batch J–V Folder Import**: Drag-and-drop folder ingestion with automatic forward/reverse pairing, Hysteresis Index (`HI`) computation, and champion device boxplots.
- [ ] **Automated Tauc & TRPL Fitting**: Interactive UV-Vis Tauc plot (`E_g`) linear edge fitting and bi-exponential TRPL (`τ₁ / τ₂ / τ_avg`) nonlinear decay fitting.
- [ ] **BYOK AI Physical Diagnostic Cards**: Optional bring-your-own-key assistant combining rule-based checks with multi-modal parameter diagnostics.

---

## Custom Lab & Instrument OEM Integration

OptoDeck's core workbench is open-source under the [MIT License](LICENSE).

For **university research groups** needing custom instrument data-format parsers or tailored Origin/report workflows, or **optical/characterization equipment manufacturers** looking for white-label bundled analysis software (`OptoDeck OEM` portable desktop edition with custom branding, format adapters, and automated PDF inspection reports), feel free to open a GitHub Issue. Please use synthetic examples in public reports.
