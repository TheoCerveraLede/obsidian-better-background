# Better Live Background

Render dynamic wallpapers (PNG, JPG, WebP, AVIF, animated GIFs, and MP4/WebM videos) cleanly **behind** your Obsidian notes, PDFs, and embedded images — with auto-rotation, schedules, blend modes, and readability controls.

## Why Better Live Background?

Traditional background plugins often render the wallpaper *on top* of your workspace (`z-index > 0`) or override `--background-primary` globally, which washes out text, bleeds over embedded PDF pages, and breaks menus/popovers.

**Better Live Background** solves this cleanly:
1. **True Background Layering (`z-index: 0`)**: Places the wallpaper behind `.app-container` (`z-index: 1`) and scopes transparency strictly to note viewports — leaving menus, popovers, tables, and modals intact.
2. **PDF & Embedded Media Protection**: Keep PDF pages, embedded images, and code blocks 100% solid and crisp on top of your wallpaper, or optionally make them translucent with a dedicated opacity slider.
3. **Unlocked Opacity & Readability Modes**: Full `0% – 100%` opacity control in all modes, plus **Subtle text halo**, **Frosted glass card**, **Soft pane tint**, **Translucent sidebars**, and **Blend modes** (`lighten`, `screen`, `soft-light`).
4. **Direct Vault Folder Support & RGBA Preservation**: Point auto-rotation directly at a folder in your Vault (e.g. `Assets/Backgrounds`) without duplicating files or crushing transparent PNGs into JPEGs.
5. **Flexible Scheduling**:
   - **Auto-rotate** (sequential or shuffled, timed interval and/or on note open)
   - **Day & Night** schedule
   - **Weekly** (Monday–Sunday) schedule
   - **Static** single wallpaper

## Installation

### From Obsidian Community Plugins
1. Open **Settings → Community plugins → Browse**.
2. Search for **Better Live Background**.
3. Install and enable the plugin.

### Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](../../releases/latest).
2. Place them inside `<YourVault>/.obsidian/plugins/better-live-background/`.
3. Reload Obsidian and enable **Better Live Background** in **Settings → Community plugins**.

## Building from Source

Using Python 3 (zero external dependencies):
```bash
python3 build.py
```

Or using Node.js + esbuild:
```bash
npm install
npm run build
```

## License

MIT © [TheoCerveraLede](https://github.com/TheoCerveraLede)
