## Getting started

### Installation

Download the installer from the
[latest release](https://github.com/larszu/cable-planner/releases/latest):

- **macOS**: `.dmg` for Apple Silicon and Intel
- **Windows**: `.exe` as installer or portable edition
- **Linux**: `.AppImage` or `.deb`, each for x64 and arm64

The app runs fully offline. An internet connection is only needed for the
device library, the cloud copy and live sessions across networks.

Without installing anything, the web edition runs at
**https://larszu.github.io/cable-planner/** (see chapter 21 for what it cannot
do).

### System requirements

| | |
|---|---|
| macOS | 12 Monterey or later, Apple Silicon and Intel (one universal app) |
| Windows | 10 or later, 64-bit (x64) |
| Linux | x64 or arm64. Built on Ubuntu 22.04; according to Electron the binaries run on Ubuntu 18.04, Debian 10 and Fedora 32 or later. The `.deb` needs `libsecret-1-0`. |
| CPU, memory, graphics | no defined minimum, not tested. On Windows the app turns off hardware acceleration and renders in software. The 3D views use WebGL. |
| Additional hardware | none. Switchers, routers, cameras and intercom are reached over the network, only for control. |
| Web edition | a current browser; which browsers and versions is not tested |

The minimum macOS and Windows versions follow from the bundled Electron version (42).

### Licence and edition

The published builds are free to use, including for commercial work. **For now every function is free to use until sales start**; the app already knows the line between Free and Pro and marks Pro functions with a quiet “Pro” label.

- **Free:** drawing, the built-in catalogue, cable list and **one project**. It is counted on creation: once “New project” (File menu, Ctrl+N, start dialog) or “New from template”, and a plan designed in it. Opening, importing, the example project, Save, Save as and exporting never count.
- **Pro:** every further “New project”, the shared device library (devices.zumpelars.de), building your own racks, the Rentman link, circuit suggestions and conductor colours, ATEM and Videohub configuration, controlling devices from the plan, the AI assistant, the local MCP server and cable bundling. The watermark in Free PDFs does not exist yet.
- **Existing data always stays:** projects – including several from older versions – open, edit and export in every edition. Existing racks stay editable, Rentman data, ATEM and Videohub configurations, circuits and bundled routes in the project are kept.

The licence is a file (`.lzlizenz`). Under **Help → Licence…** (Settings → Licence) you load or remove it; the edition is shown there too. The “Buy Pro” link appears only when sales start. It is checked offline by its signature, without an account or connection. The device library's Pro package “Cloud” is separate (chapter Export, section “Cloud & share link”). The licence terms are in `LICENSE`; the Windows installer shows a licence page with a text marked as a draft. The licences of the bundled third-party packages are in `THIRD_PARTY_NOTICES.md` in the program folder (`resources/`, on the Mac `LZ Cable Planner.app/Contents/Resources/`).

### If the app crashes

If the user interface crashes, a window says *The user interface stopped unexpectedly.* with *Reload* and *Quit*. *Reload* brings back the last autosaved state of the plan. If the interface catches an error itself, it shows an error page with recovery. Both write to `renderer-error.log` in the app’s user data folder.

### First project

- **File → New** starts an empty plan. **Open**, **Save** and **Save As** work
  as usual; the recent projects list fills itself.
- A project is a single JSON file (`.cableplan`). It can be versioned with git
  and diffed like text.
- While you work, the plan is auto-saved into a recovery copy every few hundred
  milliseconds. If the project grows beyond what that store holds (about
  5 MB), the status bar shows **"No recovery copy"** with the project size —
  then save to a file. The plan itself is unaffected.
- Undo and redo cover the last 100 steps.

![The canvas](../../screenshots/hero.png)
