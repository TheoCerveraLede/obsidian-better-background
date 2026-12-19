# Better Live Background

Render **animated and static wallpapers** (PNG, JPG, WebP, AVIF, animated GIFs, and MP4/WebM videos) cleanly **behind** your Obsidian notes, PDFs, and embedded images — with true `z-index: 0` layering, automatic per-note & per-folder rules, schedules, and readability controls.

---

## Showcase

*(Click any screenshot or GIF to view full size.)*

### Live Animated Wallpapers & 100% Solid PDF Protection
Play looping GIFs or videos behind your workspace while keeping embedded PDFs, code blocks, and tables razor-sharp and completely opaque.

[![Live animated wallpaper behind split Markdown and solid white PDF](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/hero-live-rain-pdf.gif)](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/hero-live-rain-pdf.gif)

### Automatic Per-Note & Per-Folder Wallpapers *(Optional, v1.1.0+)*
Switch atmospheres automatically as you move between subjects or projects — and use `"none"` on dense notes to fade the background out cleanly without disabling the plugin.

[![Automatic per-folder crossfade and per-note hide mode](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/per-folder-switching.gif)](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/per-folder-switching.gif)

### 4 Readability Modes — Side by Side
Choose the exact balance of immersion and contrast for any wallpaper: **Transparent (None)**, **Subtle Text Halo**, **Soft Pane Tint**, or **Frosted Glass Card**.

[![2x2 comparison of the four readability modes](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/readability-modes-2x2.png)](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/readability-modes-2x2.png)

### Effortless Rule Management with Fuzzy Search
Enable per-note or per-folder overrides only when you want them (off by default). Pick notes, folders, and vault media with built-in fuzzy search — or add the currently open note in one click.

[![Notes & Folders settings tab](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/live-settings-fuzzy.png)](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/live-settings-fuzzy.png)

### Designed for Light Mode Too
Frame both the translucent sidebar and right margin with airy artwork while keeping primary typography crisp over a warm paper canvas.

[![Botanical editorial light mode](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/light-mode-editorial.png)](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/light-mode-editorial.png)

---

## Recommended Presets

- **Cyberpunk Study (Live)** *(Dark)* — **Behind content**, `58%` opacity, `0px` blur, **Subtle text halo**, Solid PDFs (`ON`), Translucent sidebars (`ON`, `36%` / `6px`).
- **Cosmic Glass** *(Dark)* — **Behind content**, `64%` opacity, `0px` blur, **Frosted glass card** (`64%` / `10px`), Solid PDFs (`ON`), Translucent sidebars (`ON`, `36%` / `6px`).
- **Botanical Editorial** *(Light)* — **Behind content**, `82%` opacity, `0px` blur, **None** readability mode, Solid PDFs (`ON`), Translucent sidebars (`ON`, `36%` / `4px`).

---

## Key Features

1. **True Background Layering (`z-index: 0`)**: Renders the wallpaper behind `.app-container` (`z-index: 1`) instead of washing out text or breaking menus, popovers, and modals.
2. **PDF & Embedded Media Protection**: Keep PDFs, images, tables, and code blocks 100% solid, or switch to translucent embeds with a dedicated opacity slider.
3. **Full Style & Readability Control**: `0%–100%` opacity, blur, brightness, contrast, saturation, blend modes (`lighten`, `screen`, `soft-light`), translucent sidebars, and live translucent settings modal.
4. **Per-Note & Per-Folder Rules *(Opt-in, disabled by default)***:
   - Fuzzy search pickers for notes, folders, and vault media (`Pick from vault`), plus one-click **Use current note** / **Use current folder**.
   - Deepest-folder specificity, optional per-rule opacity, `"none"` distraction-free hide mode, automatic path updates on rename, and optional YAML frontmatter (`background` / `background-opacity`).
5. **Flexible Scheduling & Reliability**:
   - **Auto-rotate** (sequential or shuffled, timed interval and/or on note open), **Day & Night**, **Weekly**, or **Static**.
   - Smart hidden-window deferral and automatic visibility/focus recovery so backgrounds never vanish after long idle sessions.
6. **Direct Vault Folder Support & RGBA Preservation**: Point rotation directly at any vault folder without duplicating files or crushing transparent PNGs into JPEGs.

---

## Installation

### From Obsidian Community Plugins
1. Open **Settings → Community plugins → Browse**.
2. Search for **Better Live Background**.
3. Install and enable the plugin.

### Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/TheoCerveraLede/obsidian-better-background/releases/latest).
2. Place them inside `<YourVault>/.obsidian/plugins/better-live-background/`.
3. Reload Obsidian and enable **Better Live Background** in **Settings → Community plugins**.

## Building from Source

```bash
npm install
npm test
npm run build
```

## License

MIT © [TheoCerveraLede](https://github.com/TheoCerveraLede)
