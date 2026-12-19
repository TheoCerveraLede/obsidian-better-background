# Better Live Background

Render dynamic wallpapers (PNG, JPG, WebP, AVIF, animated GIFs, and MP4/WebM videos) cleanly **behind** your Obsidian notes, PDFs, and embedded images — with auto-rotation, schedules, blend modes, and readability controls.

## Showcase

### 1. Midnight Study — Crisp Text & 100% Solid White PDF Protection
Embedded PDFs and code blocks stay completely opaque and readable while the wallpaper renders cleanly behind your notes.

![Midnight Study with Solid PDF Protection](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/midnight-study-pdf.png)

### 2. Aurora Glass — Frosted Glass Card & Translucent Sidebars
Bring vivid wallpapers across the entire workspace (including the file explorer sidebar) while keeping tables, callouts, and code effortless to read inside a frosted glass card.

![Aurora Glass Card and Translucent Sidebars](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/aurora-glass.png)

### 3. Botanical Light — Clean Paper Light Mode
Works seamlessly with Light themes too — subtle edge artwork frames your writing without sacrificing contrast.

![Botanical Light Mode](https://raw.githubusercontent.com/TheoCerveraLede/obsidian-better-background/main/docs/screenshots/botanical-light.png)

## Recommended Presets

| Preset | Theme | Render Mode | Opacity / Blur | Readability Mode | Sidebars & Media |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Midnight Study** | Dark | Behind content | `38%` / `0px` | Subtle text halo | Solid PDFs & embeds (`ON`), Translucent sidebars (`OFF`) |
| **Aurora Glass** | Dark | Behind content | `54%` / `2px` | Frosted glass card (`64%` opacity, `10px` blur) | Translucent sidebars (`ON`, `34%` opacity, `8px` blur) |
| **Botanical Light** | Light | Behind content | `65%` / `0px` | None | Solid PDFs & embeds (`ON`), Translucent sidebars (`ON`, `42%` opacity, `6px` blur) |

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
6. **Per-Note & Per-Folder Wallpapers** *(Optional, disabled by default)*:
   - Assign dedicated wallpapers (or `"none"` to hide) to specific notes or folders using built-in fuzzy search pickers for notes, folders, and vault media.
   - Optional per-rule opacity override, automatic path updates when renaming files or folders, and optional YAML frontmatter overrides (`background` / `background-opacity`).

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

```bash
npm install
npm run build
```

## License

MIT © [TheoCerveraLede](https://github.com/TheoCerveraLede)
