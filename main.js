"use strict";
// Auto-generated bundle from src/*.js — run `python3 build.py` or `npm run build` to rebuild.
const { Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, TFolder, debounce, normalizePath } = require("obsidian");

// ============================================================================
// Module: src/constants.js
// ============================================================================
// src/constants.js

const ALLOWED_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "avif", "bmp", "svg"];
const ALLOWED_GIF_EXTENSIONS = ["gif"];
const ALLOWED_VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "ogg"];
const ALL_ALLOWED_EXTENSIONS = [
  ...ALLOWED_IMAGE_EXTENSIONS,
  ...ALLOWED_GIF_EXTENSIONS,
  ...ALLOWED_VIDEO_EXTENSIONS,
];

const FILE_ACCEPT_STRING = ALL_ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(",");

const WALLPAPER_INTERVALS = {
  "00:01": "Every 1 minute",
  "00:05": "Every 5 minutes",
  "00:10": "Every 10 minutes",
  "00:30": "Every 30 minutes",
  "01:00": "Every 1 hour",
  "02:00": "Every 2 hours",
  custom: "Custom interval (HH:MM)",
};

const DAYS_OF_WEEK = [
  { key: "monday", label: "Monday", slotIndex: 3 },
  { key: "tuesday", label: "Tuesday", slotIndex: 4 },
  { key: "wednesday", label: "Wednesday", slotIndex: 5 },
  { key: "thursday", label: "Thursday", slotIndex: 6 },
  { key: "friday", label: "Friday", slotIndex: 7 },
  { key: "saturday", label: "Saturday", slotIndex: 8 },
  { key: "sunday", label: "Sunday", slotIndex: 9 },
];

const SCHEDULE_PREVIEW_OPTIONS = {
  off: "Preview off (Automatic)",
  "0": "Static / Main",
  "1": "Day Mode",
  "2": "Night Mode",
  "3": "Monday",
  "4": "Tuesday",
  "5": "Wednesday",
  "6": "Thursday",
  "7": "Friday",
  "8": "Saturday",
  "9": "Sunday",
};

const DEFAULT_WALLPAPER_STYLE = {
  opacity: 18,            // 0..100 — unlocked in ALL render modes!
  blurRadius: 0,          // 0..30 px
  brightness: 100,        // 20..150 %
  contrast: 100,          // 0..200 %
  saturation: 100,        // 0..200 %
  blendMode: "normal",    // normal | lighten | screen | soft-light
  objectFit: "cover",     // cover | contain | fill | none
  reposition: false,
  positionPreset: "50",   // "0" (Left) | "50" (Center) | "100" (Right)
  positionX: 50,          // 0..100 %
  positionY: 50,          // 0..100 %
  scale: 1,               // 0.5..2.5
  playbackSpeed: 1,       // 0.25..2.0
  overlayZIndex: 5,       // Only used if renderMode === 'overlay'
};

function createWallpaperSlot(index, overrides = {}) {
  return {
    index,
    path: "",
    sourceType: "vault",  // 'vault' (path relative to vault root) | 'config' (path relative to .obsidian)
    mediaType: "image",   // 'image' | 'gif' | 'video'
    ...DEFAULT_WALLPAPER_STYLE,
    ...overrides,
  };
}

const DEFAULT_SETTINGS = {
  version: "1.0.0",
  enabled: true,

  // Core fix: 'behind-content' renders at z-index: 0 behind .app-container (z-index: 1)
  // while making only note editor containers transparent, keeping PDFs, images, code blocks,
  // menus, and modals 100% solid and crisp on top.
  renderMode: "behind-content", // 'behind-content' | 'overlay'

  // Readability & UI integration options (active in 'behind-content' mode)
  readabilityMode: "text-halo", // 'none' | 'text-halo' | 'glass-card' | 'soft-tint'
  glassCardOpacity: 65,         // 10..95 % opacity for glass-card / soft-tint
  glassCardBlur: 6,             // 0..24 px backdrop blur for glass-card / soft-tint
  solidEmbeddedMedia: true,     // true = PDFs/images/code 100% opaque; false = translucent with embedOpacity
  embedOpacity: 68,             // 15..95 % opacity for PDFs, images, code & tables when solidEmbeddedMedia is false
  translucentSidebars: false,   // Translucent left/right sidebars, ribbon, tab bar & status bar
  sidebarOpacity: 35,           // 0..95 % opacity for sidebars when translucentSidebars is enabled
  sidebarBlur: 6,               // 0..24 px blur on sidebars
  translucentSettingsModal: true, // Lets user see live changes behind Settings dialog!
  customBaseColor: "",          // Optional hex color override for html/body base behind wallpaper

  // Modal styling
  modalStyle: {
    effect: "blur+dim",         // 'none' | 'blur' | 'dim' | 'blur+dim'
    blurRadius: 6,
    dimOpacity: 0.45,
    dimColor: "black",          // 'black' | 'white'
    disableModalBg: false,
  },

  // Advanced custom CSS variables (optional compatibility with live-wallpaper)
  customTransparentVars: [],

  // Quality & file import behavior
  keepOriginalQuality: true,    // True by default so RGBA PNGs are NEVER crushed to JPEG!
  maxImportWidth: 1920,
  sizeLimitMb: 0,               // 0 = unlimited
  transitionDurationMs: 700,
  pauseVideoWhenHidden: true,

  // Mobile dimensions
  mobileBackgroundWidth: "100vw",
  mobileBackgroundHeight: "100vh",

  // Global vs per-slot style
  useGlobalStyle: true,
  globalStyle: { ...DEFAULT_WALLPAPER_STYLE },

  // Schedule & rotation modes: 'static' | 'auto-rotate' | 'day-night' | 'weekly'
  scheduleMode: "auto-rotate",
  previewSlot: "off",

  // Auto-rotate options (supports direct Vault folder without copying files!)
  autoRotate: {
    sourceMode: "vault-folder", // 'vault-folder' | 'imported-list'
    vaultFolderPath: "Assets/Backgrounds",
    includeSubfolders: false,
    shuffle: true,
    changeOnNoteOpen: false,
    intervalCheckTime: "00:30",
    isCustomInterval: false,
    currentIndex: 0,
  },

  // Day / Night options
  dayNight: {
    dayStartTime: "08:00",
    nightStartTime: "20:00",
    intervalCheckTime: "00:10",
  },

  // Slots 0..9: 0=Static, 1=Day, 2=Night, 3..9=Mon..Sun, 10+=Imported auto-rotate items
  slots: Array.from({ length: 10 }, (_, i) => createWallpaperSlot(i)),

  // Current active resolved state
  currentWallpaper: createWallpaperSlot(0),

  // Recent history (up to 10 entries)
  history: [],
};

// ============================================================================
// Module: src/mediaUtils.js
// ============================================================================
// src/mediaUtils.js


function getExtension(filename) {
  if (!filename) return "";
  const idx = filename.lastIndexOf(".");
  return idx !== -1 ? filename.slice(idx + 1).toLowerCase() : "";
}

function getBasename(filepath) {
  if (!filepath) return "";
  const normalized = filepath.replace(/\\/g, "/");
  return normalized.slice(normalized.lastIndexOf("/") + 1);
}

function detectMediaType(filename) {
  const ext = getExtension(filename);
  if (ALLOWED_VIDEO_EXTENSIONS.includes(ext)) return "video";
  if (ALLOWED_GIF_EXTENSIONS.includes(ext)) return "gif";
  return "image";
}

function isSupportedMediaPath(filepath) {
  const ext = getExtension(filepath);
  return ALL_ALLOWED_EXTENSIONS.includes(ext);
}

function validateExternalFile(file, sizeLimitMb = 0) {
  const ext = getExtension(file.name);
  if (!ext || !ALL_ALLOWED_EXTENSIONS.includes(ext)) {
    new Notice(`Unsupported file format: ${file.name}`);
    return false;
  }
  if (sizeLimitMb > 0 && file.size > sizeLimitMb * 1024 * 1024) {
    new Notice(`File is too large (${file.name}). Max size: ${sizeLimitMb} MB.`);
    return false;
  }
  return true;
}

/**
 * Lists all supported wallpaper files inside a vault folder (or adapter folder like .obsidian/...),
 * sorted naturally (e.g. wallpapper2.png before wallpapper10.png).
 */
async function listVaultFolderMedia(app, rawFolderPath, includeSubfolders = false) {
  const trimmed = (rawFolderPath || "").trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return [];

  const folderPath = normalizePath(trimmed);
  const results = [];

  // 1. Try fast Obsidian Vault index first (for normal vault folders like Assets/Backgrounds)
  const abstract = app.vault.getAbstractFileByPath(folderPath);
  if (abstract && abstract instanceof TFolder) {
    const collectFromTFolder = (tfolder) => {
      for (const child of tfolder.children) {
        if (child instanceof TFile && isSupportedMediaPath(child.path)) {
          results.push({
            path: child.path,
            sourceType: "vault",
            mediaType: detectMediaType(child.name),
            name: child.name,
          });
        } else if (includeSubfolders && child instanceof TFolder) {
          collectFromTFolder(child);
        }
      }
    };
    collectFromTFolder(abstract);
  } else {
    // 2. Fallback to adapter.list (supports hidden paths like .obsidian/Assets/Backgrounds)
    const exists = await app.vault.adapter.exists(folderPath).catch(() => false);
    if (!exists) return [];

    const collectFromAdapter = async (dir) => {
      const listed = await app.vault.adapter.list(dir).catch(() => null);
      if (!listed) return;
      for (const filePath of listed.files || []) {
        if (isSupportedMediaPath(filePath)) {
          results.push({
            path: filePath,
            sourceType: "vault",
            mediaType: detectMediaType(filePath),
            name: getBasename(filePath),
          });
        }
      }
      if (includeSubfolders && Array.isArray(listed.folders)) {
        for (const sub of listed.folders) {
          await collectFromAdapter(sub);
        }
      }
    };
    await collectFromAdapter(folderPath);
  }

  results.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
  return results;
}

/**
 * Resolves a slot ({ path, sourceType }) into an accessible browser resource URL,
 * returning null if the file does not exist.
 */
async function resolveSlotResourceUrl(app, slot) {
  if (!slot || !slot.path || !slot.path.trim()) return null;

  const cleanPath = normalizePath(slot.path.trim());

  if (slot.sourceType === "config") {
    const fullConfigPath = normalizePath(`${app.vault.configDir}/${cleanPath}`);
    const exists = await app.vault.adapter.exists(fullConfigPath).catch(() => false);
    if (!exists) return null;
    return app.vault.adapter.getResourcePath(fullConfigPath);
  }

  // Default: 'vault' path (also handles hidden paths via adapter fallback)
  const abstract = app.vault.getAbstractFileByPath(cleanPath);
  if (abstract && abstract instanceof TFile) {
    return app.vault.getResourcePath(abstract);
  }

  const existsOnAdapter = await app.vault.adapter.exists(cleanPath).catch(() => false);
  if (existsOnAdapter) {
    return app.vault.adapter.getResourcePath(cleanPath);
  }

  // Secondary check in case path was saved relative to .obsidian
  const altConfigPath = normalizePath(`${app.vault.configDir}/${cleanPath}`);
  if (await app.vault.adapter.exists(altConfigPath).catch(() => false)) {
    return app.vault.adapter.getResourcePath(altConfigPath);
  }

  return null;
}

async function checkSlotExists(app, slot) {
  const url = await resolveSlotResourceUrl(app, slot);
  return url !== null;
}

/**
 * Resizes an image ONLY when keepOriginalQuality is false AND image exceeds maxWidth.
 * Preserves RGBA alpha transparency by exporting WebP/PNG instead of forcing opaque JPEG!
 */
async function processImageArrayBuffer(file, { keepOriginalQuality, maxWidth = 1920 }) {
  if (keepOriginalQuality || !file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") {
    return { buffer: await file.arrayBuffer(), extOverride: null };
  }

  try {
    const bitmap = await createImageBitmap(file);
    if (bitmap.width <= maxWidth) {
      bitmap.close?.();
      return { buffer: await file.arrayBuffer(), extOverride: null };
    }

    const targetWidth = maxWidth;
    const targetHeight = Math.round((bitmap.height / bitmap.width) * targetWidth);
    const canvas = new OffscreenCanvas(targetWidth, targetHeight);
    const ctx = canvas.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close?.();

    const hasAlphaCandidate = file.type === "image/png" || file.type === "image/webp";
    const outputMime = hasAlphaCandidate ? "image/webp" : "image/jpeg";
    const outputExt = hasAlphaCandidate ? "webp" : null;
    const blob = await canvas.convertToBlob({ type: outputMime, quality: 0.9 });
    return { buffer: await blob.arrayBuffer(), extOverride: outputExt };
  } catch (err) {
    console.warn("BetterLiveBackground: Falling back to original image bytes:", err);
    return { buffer: await file.arrayBuffer(), extOverride: null };
  }
}

async function ensureDirRecursive(adapter, dirPath) {
  const parts = normalizePath(dirPath).split("/");
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    const exists = await adapter.exists(current).catch(() => false);
    if (!exists) {
      await adapter.mkdir(current).catch(() => {});
    }
  }
}

async function importExternalFileToPlugin(plugin, file, subfolder = "imported") {
  const { keepOriginalQuality, maxImportWidth, sizeLimitMb } = plugin.settings;
  if (!validateExternalFile(file, sizeLimitMb)) return null;

  const { buffer, extOverride } = await processImageArrayBuffer(file, {
    keepOriginalQuality,
    maxWidth: maxImportWidth || 1920,
  });

  let safeName = file.name.replace(/[^\w.\-() ]+/g, "_");
  if (extOverride) {
    const dot = safeName.lastIndexOf(".");
    safeName = dot !== -1 ? `${safeName.slice(0, dot)}.${extOverride}` : `${safeName}.${extOverride}`;
  }

  const pluginRelDir = `plugins/${plugin.manifest.id}/wallpapers/${subfolder}`;
  const fullDir = normalizePath(`${plugin.app.vault.configDir}/${pluginRelDir}`);
  await ensureDirRecursive(plugin.app.vault.adapter, fullDir);

  const fullFilePath = normalizePath(`${fullDir}/${safeName}`);
  await plugin.app.vault.adapter.writeBinary(fullFilePath, buffer);

  const configRelPath = normalizePath(`${pluginRelDir}/${safeName}`);
  return {
    path: configRelPath,
    sourceType: "config",
    mediaType: detectMediaType(safeName),
    fileName: safeName,
  };
}

function pickSingleExternalFile(doc) {
  return new Promise((resolve) => {
    const input = doc.createElement("input");
    input.type = "file";
    input.accept = FILE_ACCEPT_STRING;
    input.multiple = false;
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

function pickExternalFolderFiles(doc) {
  return new Promise((resolve) => {
    const input = doc.createElement("input");
    input.type = "file";
    input.accept = FILE_ACCEPT_STRING;
    input.multiple = true;
    input.webkitdirectory = true;
    input.addEventListener("change", () => resolve(Array.from(input.files ?? [])), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

function recordHistory(historyList, entry, maxEntries = 10) {
  if (!entry || !entry.path) return historyList || [];
  const filtered = (historyList || []).filter(
    (item) => !(item.path === entry.path && item.sourceType === entry.sourceType)
  );
  return [
    {
      path: entry.path,
      sourceType: entry.sourceType || "vault",
      mediaType: entry.mediaType || detectMediaType(entry.path),
      fileName: entry.fileName || getBasename(entry.path),
    },
    ...filtered,
  ].slice(0, maxEntries);
}

// ============================================================================
// Module: src/scheduler.js
// ============================================================================
// src/scheduler.js


const TIME_PATTERN = /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

function isValidTimeFormat(value) {
  return typeof value === "string" && TIME_PATTERN.test(value.trim());
}

function intervalToMs(timeStr, fallbackMinutes = 30) {
  if (!isValidTimeFormat(timeStr)) {
    return fallbackMinutes * 60 * 1000;
  }
  const parts = timeStr.trim().split(":").map(Number);
  const hours = parts[0] || 0;
  const minutes = parts[1] || 0;
  const seconds = parts[2] || 0;
  const totalMs = ((hours * 60 + minutes) * 60 + seconds) * 1000;
  return Math.max(15_000, totalMs);
}

function isDaytimeNow(dayStartStr = "08:00", nightStartStr = "20:00", now = new Date()) {
  const [dH, dM] = (isValidTimeFormat(dayStartStr) ? dayStartStr : "08:00").split(":").map(Number);
  const [nH, nM] = (isValidTimeFormat(nightStartStr) ? nightStartStr : "20:00").split(":").map(Number);

  const curMinutes = now.getHours() * 60 + now.getMinutes();
  const dayMinutes = dH * 60 + dM;
  const nightMinutes = nH * 60 + nM;

  if (dayMinutes < nightMinutes) {
    return curMinutes >= dayMinutes && curMinutes < nightMinutes;
  }
  return curMinutes >= dayMinutes || curMinutes < nightMinutes;
}

function getWeeklySlotIndex(now = new Date()) {
  // JS getDay(): 0=Sunday, 1=Monday..6=Saturday -> map Monday=3..Sunday=9
  const jsDay = now.getDay();
  const mondayZero = (jsDay + 6) % 7;
  return 3 + mondayZero;
}

/**
 * Returns the playlist of candidate items for auto-rotate mode.
 */
async function getAutoRotatePlaylist(plugin) {
  const { autoRotate, slots } = plugin.settings;

  if (autoRotate.sourceMode === "vault-folder") {
    const mediaFiles = await listVaultFolderMedia(
      plugin.app,
      autoRotate.vaultFolderPath,
      autoRotate.includeSubfolders
    );
    return mediaFiles.map((item, idx) =>
      createWallpaperSlot(10 + idx, {
        path: item.path,
        sourceType: item.sourceType,
        mediaType: item.mediaType,
      })
    );
  }

  // Imported list mode (slots 10+)
  return (slots || []).slice(10).filter((s) => s && s.path && s.path.trim() !== "");
}

/**
 * Resolves which wallpaper slot should be active right now.
 * @param {object} plugin
 * @param {'current' | 'next' | 'prev' | 'random'} stepMode
 */
async function resolveActiveWallpaperSlot(plugin, stepMode = "current") {
  const { settings } = plugin;

  // 1. Preview override
  if (settings.previewSlot && settings.previewSlot !== "off") {
    const previewIdx = Number.parseInt(settings.previewSlot, 10);
    if (!Number.isNaN(previewIdx) && settings.slots[previewIdx]) {
      return settings.slots[previewIdx];
    }
  }

  // 2. Day & Night schedule
  if (settings.scheduleMode === "day-night") {
    const dayActive = isDaytimeNow(
      settings.dayNight.dayStartTime,
      settings.dayNight.nightStartTime
    );
    const primaryIdx = dayActive ? 1 : 2;
    const fallbackIdx = dayActive ? 2 : 1;
    if (settings.slots[primaryIdx]?.path) return settings.slots[primaryIdx];
    if (settings.slots[fallbackIdx]?.path) return settings.slots[fallbackIdx];
    return settings.slots[0];
  }

  // 3. Weekly schedule
  if (settings.scheduleMode === "weekly") {
    const slotIdx = getWeeklySlotIndex();
    if (settings.slots[slotIdx]?.path) return settings.slots[slotIdx];
    return settings.slots[0];
  }

  // 4. Auto-rotate mode (Vault folder or Imported playlist)
  if (settings.scheduleMode === "auto-rotate") {
    const playlist = await getAutoRotatePlaylist(plugin);
    if (playlist.length === 0) {
      return settings.slots[0];
    }

    let idx = settings.autoRotate.currentIndex ?? 0;
    if (idx < 0 || idx >= playlist.length) {
      idx = 0;
    }

    // Try to match currentWallpaper path if already on playlist
    const currentMatchIdx = playlist.findIndex(
      (item) =>
        item.path === settings.currentWallpaper?.path &&
        item.sourceType === settings.currentWallpaper?.sourceType
    );
    if (currentMatchIdx !== -1) {
      idx = currentMatchIdx;
    }

    if (stepMode === "random" || (stepMode === "next" && settings.autoRotate.shuffle)) {
      if (playlist.length > 1) {
        let nextIdx = idx;
        for (let tries = 0; tries < 6 && nextIdx === idx; tries++) {
          nextIdx = Math.floor(Math.random() * playlist.length);
        }
        if (nextIdx === idx) {
          nextIdx = (idx + 1) % playlist.length;
        }
        idx = nextIdx;
      }
    } else if (stepMode === "next") {
      idx = (idx + 1) % playlist.length;
    } else if (stepMode === "prev") {
      idx = (idx - 1 + playlist.length) % playlist.length;
    } else if (stepMode === "current" && currentMatchIdx === -1 && settings.autoRotate.shuffle) {
      idx = Math.floor(Math.random() * playlist.length);
    }

    settings.autoRotate.currentIndex = idx;
    const chosen = playlist[idx];

    // If per-slot style exists for imported list, preserve its custom visual tweaks
    if (settings.autoRotate.sourceMode === "imported-list") {
      return chosen;
    }
    return {
      ...settings.globalStyle,
      ...chosen,
    };
  }

  // 5. Static mode (default slot 0)
  return settings.slots[0] || settings.currentWallpaper;
}

// ============================================================================
// Module: src/wallpaperDom.js
// ============================================================================
// src/wallpaperDom.js

const CONTAINER_ID = "better-bg-container";
const DYNAMIC_STYLE_ID = "better-bg-dynamic-styles";

function waitForMediaReady(element, timeoutMs = 2500) {
  if (element instanceof HTMLImageElement) {
    if (element.complete && element.naturalWidth > 0) {
      return Promise.resolve();
    }
  } else if (element instanceof HTMLVideoElement) {
    if (element.videoWidth > 0) {
      return Promise.resolve();
    }
  }

  return Promise.race([
    new Promise((resolve) => {
      const eventName = element instanceof HTMLImageElement ? "load" : "loadedmetadata";
      element.addEventListener(eventName, () => resolve(), { once: true });
      element.addEventListener("error", () => resolve(), { once: true });
    }),
    new Promise((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}

function computeEffectiveStyle(slot, settings) {
  const base = settings.useGlobalStyle ? settings.globalStyle : slot;
  return {
    opacity: base.opacity ?? 18,
    blurRadius: base.blurRadius ?? 0,
    brightness: base.brightness ?? 100,
    contrast: base.contrast ?? 100,
    saturation: base.saturation ?? 100,
    blendMode: base.blendMode ?? "normal",
    objectFit: base.objectFit ?? "cover",
    reposition: base.reposition ?? false,
    positionPreset: base.positionPreset ?? "50",
    positionX: base.positionX ?? 50,
    positionY: base.positionY ?? 50,
    scale: base.scale ?? 1,
    playbackSpeed: base.playbackSpeed ?? 1,
    overlayZIndex: base.overlayZIndex ?? 5,
  };
}

function applyBodyClassesAndDynamicCss(doc, settings) {
  const body = doc.body;
  if (!body) return;

  body.classList.remove(
    "better-bg-active",
    "better-bg-behind",
    "better-bg-overlay",
    "better-bg-solid-embeds",
    "better-bg-translucent-embeds",
    "better-bg-readability-halo",
    "better-bg-readability-glass",
    "better-bg-readability-tint",
    "better-bg-translucent-sidebars",
    "better-bg-live-settings"
  );

  let styleEl = doc.getElementById(DYNAMIC_STYLE_ID);
  if (!settings.enabled) {
    styleEl?.remove();
    clearCustomVars(doc, settings.customTransparentVars);
    doc.documentElement?.style.removeProperty("background-color");
    body.style.removeProperty("background-color");
    return;
  }

  body.classList.add("better-bg-active");
  const isBehind = settings.renderMode === "behind-content";
  body.classList.add(isBehind ? "better-bg-behind" : "better-bg-overlay");

  if (isBehind) {
    body.classList.add(
      settings.solidEmbeddedMedia ? "better-bg-solid-embeds" : "better-bg-translucent-embeds"
    );
    if (settings.readabilityMode === "text-halo") {
      body.classList.add("better-bg-readability-halo");
    } else if (settings.readabilityMode === "glass-card") {
      body.classList.add("better-bg-readability-glass");
    } else if (settings.readabilityMode === "soft-tint") {
      body.classList.add("better-bg-readability-tint");
    }
    if (settings.translucentSidebars) {
      body.classList.add("better-bg-translucent-sidebars");
    }
    if (settings.translucentSettingsModal ?? true) {
      body.classList.add("better-bg-live-settings");
    }
  }

  // Optional custom base color behind wallpaper (set on both html and body)
  if (isBehind && settings.customBaseColor && settings.customBaseColor.trim() !== "") {
    const customCol = settings.customBaseColor.trim();
    doc.documentElement?.style.setProperty("background-color", customCol, "important");
    body.style.setProperty("background-color", customCol, "important");
  } else {
    doc.documentElement?.style.removeProperty("background-color");
    body.style.removeProperty("background-color");
  }

  // Dynamic CSS variables for glass card, sidebars, embeds, and modal styles
  if (!styleEl) {
    styleEl = doc.createElement("style");
    styleEl.id = DYNAMIC_STYLE_ID;
    doc.head.appendChild(styleEl);
  }

  const isLight = body.classList.contains("theme-light");
  const baseRgb = isLight ? "255, 255, 255" : "20, 20, 22";
  const sidebarRgb = isLight ? "244, 244, 246" : "24, 24, 26";
  const cardAlpha = Math.max(0.05, Math.min(0.95, (settings.glassCardOpacity ?? 65) / 100));
  const sidebarAlpha = Math.max(0, Math.min(0.95, (settings.sidebarOpacity ?? 35) / 100));
  const embedAlpha = Math.max(0.15, Math.min(0.98, (settings.embedOpacity ?? 68) / 100));
  const cardBlur = settings.glassCardBlur ?? 6;
  const sidebarBlur = settings.sidebarBlur ?? 6;

  // Modal styling — targets Obsidian's actual .modal-bg element!
  const { effect, blurRadius, dimOpacity, dimColor, disableModalBg } = settings.modalStyle;
  let modalCss = "";
  if (isBehind) {
    if (disableModalBg || effect === "none") {
      modalCss = `.modal-container .modal-bg { background: transparent !important; backdrop-filter: none !important; opacity: 0 !important; }`;
    } else if (effect) {
      const dimRgb = dimColor === "white" ? "255, 255, 255" : "0, 0, 0";
      const effectiveDim = (settings.translucentSettingsModal ?? true)
        ? Math.min(dimOpacity ?? 0.45, 0.3)
        : (dimOpacity ?? 0.45);
      const modalBg = effect.includes("dim") ? `rgba(${dimRgb}, ${effectiveDim})` : "transparent";
      const modalBackdrop = effect.includes("blur") ? `blur(${blurRadius ?? 6}px)` : "none";
      modalCss = `
        .modal-container .modal-bg {
          background-color: ${modalBg} !important;
          backdrop-filter: ${modalBackdrop} !important;
          -webkit-backdrop-filter: ${modalBackdrop} !important;
          opacity: 1 !important;
        }
      `;
    }
  }

  let customVarsCss = "";
  if (isBehind && Array.isArray(settings.customTransparentVars)) {
    const varLines = settings.customTransparentVars
      .map((item) => item?.attribute?.trim())
      .filter((attr) => attr && attr.startsWith("--") && /^--[a-zA-Z0-9_-]+$/.test(attr))
      .map((attr) => `${attr}: transparent !important;`);
    if (varLines.length > 0) {
      customVarsCss = `body.better-bg-active.better-bg-behind { ${varLines.join(" ")} }`;
    }
  }

  styleEl.textContent = `
    body.better-bg-active {
      --better-bg-card-bg: rgba(${baseRgb}, ${cardAlpha});
      --better-bg-card-blur: ${cardBlur}px;
      --better-bg-sidebar-bg: rgba(${sidebarRgb}, ${sidebarAlpha});
      --better-bg-sidebar-blur: ${sidebarBlur}px;
      --better-bg-embed-alpha: ${embedAlpha};
      --better-bg-embed-surface-bg: rgba(${baseRgb}, ${Math.max(0.15, embedAlpha * 0.8)});
    }
    ${customVarsCss}
    ${modalCss}
  `;
}

function clearCustomVars(doc, varsList) {
  const el = doc.body;
  if (!el || !Array.isArray(varsList)) return;
  for (const item of varsList) {
    const attr = item?.attribute?.trim();
    if (attr && attr.startsWith("--")) {
      el.style.removeProperty(attr);
    }
  }
}

function ensureContainer(doc, settings, effectiveStyle) {
  let container = doc.getElementById(CONTAINER_ID);
  if (!container) {
    container = doc.createElement("div");
    container.id = CONTAINER_ID;
    const appContainer = doc.querySelector(".app-container");
    if (appContainer) {
      appContainer.insertAdjacentElement("beforebegin", container);
    } else {
      doc.body.prepend(container);
    }
  }
  updateContainerStyles(container, settings, effectiveStyle);
  return container;
}

function updateContainerStyles(container, settings, effectiveStyle) {
  if (!container) return;

  const isBehind = settings.renderMode === "behind-content";
  // Key fix: opacity is NEVER locked to 100% — user has full 0..100% control in behind-content mode!
  const opacityFraction = Math.max(0, Math.min(1, (effectiveStyle.opacity ?? 18) / 100));
  const zIndex = isBehind ? "0" : `${effectiveStyle.overlayZIndex ?? 5}`;

  const width = Platform.isMobileApp
    ? settings.mobileBackgroundWidth || "100vw"
    : "100vw";
  const height = Platform.isMobileApp
    ? settings.mobileBackgroundHeight || "100vh"
    : "100vh";

  Object.assign(container.style, {
    width,
    height,
    opacity: settings.enabled ? `${opacityFraction}` : "0",
    zIndex,
    mixBlendMode: effectiveStyle.blendMode || "normal",
    filter: `blur(${effectiveStyle.blurRadius ?? 0}px) brightness(${effectiveStyle.brightness ?? 100}%) contrast(${effectiveStyle.contrast ?? 100}%) saturate(${effectiveStyle.saturation ?? 100}%)`,
  });
}

function applyMediaGeometry(mediaEl, container, effectiveStyle) {
  if (!mediaEl || !container) return;

  if (!effectiveStyle.reposition) {
    Object.assign(mediaEl.style, {
      position: "absolute",
      left: "0",
      top: "0",
      width: "100%",
      height: "100%",
      objectFit: effectiveStyle.objectFit || "cover",
      objectPosition: "center center",
      imageRendering: "auto",
    });
    return;
  }

  const containerWidth = container.clientWidth || window.innerWidth || 1920;
  const containerHeight = container.clientHeight || window.innerHeight || 1080;
  const isImage = mediaEl.tagName === "IMG";
  const naturalWidth = (isImage ? mediaEl.naturalWidth : mediaEl.videoWidth) || containerWidth;
  const naturalHeight = (isImage ? mediaEl.naturalHeight : mediaEl.videoHeight) || containerHeight;

  const minScale = Math.max(containerWidth / naturalWidth, containerHeight / naturalHeight);
  const scaleFactor = effectiveStyle.scale ?? 1;
  const scale = Math.max(minScale * 0.5, minScale * scaleFactor);

  const scaledWidth = naturalWidth * scale;
  const scaledHeight = naturalHeight * scale;
  const maxOffsetX = (scaledWidth - containerWidth) / 2;
  const maxOffsetY = (scaledHeight - containerHeight) / 2;

  const posX = effectiveStyle.positionX ?? 50;
  const posY = effectiveStyle.positionY ?? 50;
  const offsetX = ((posX - 50) / 50) * maxOffsetX;
  const offsetY = ((posY - 50) / 50) * maxOffsetY;

  Object.assign(mediaEl.style, {
    position: "absolute",
    width: `${scaledWidth}px`,
    height: `${scaledHeight}px`,
    objectFit: "cover",
    left: `${containerWidth / 2 - scaledWidth / 2 + offsetX}px`,
    top: `${containerHeight / 2 - scaledHeight / 2 + offsetY}px`,
  });
}

function createMediaDomElement(doc, resourceUrl, mediaType, effectiveStyle) {
  const isVideo = mediaType === "video";
  const el = isVideo ? doc.createElement("video") : doc.createElement("img");
  el.className = "better-bg-media";
  el.dataset.srcUrl = resourceUrl;
  el.src = resourceUrl;

  if (isVideo) {
    el.autoplay = true;
    el.loop = true;
    el.muted = true;
    el.playsInline = true;
    el.playbackRate = effectiveStyle.playbackSpeed ?? 1;
  } else {
    el.decoding = "async";
  }

  return el;
}

async function mountOrCrossfadeMedia(doc, resourceUrl, mediaType, settings, effectiveStyle) {
  applyBodyClassesAndDynamicCss(doc, settings);

  if (!settings.enabled || !resourceUrl) {
    const existing = doc.getElementById(CONTAINER_ID);
    if (existing) existing.classList.add("better-bg-hidden");
    return;
  }

  const container = ensureContainer(doc, settings, effectiveStyle);
  container.classList.remove("better-bg-hidden");
  const currentMedia = container.querySelector(".better-bg-media:last-of-type");

  // If same resource is already mounted, just update styles/geometry in place!
  if (currentMedia && currentMedia.dataset.srcUrl === resourceUrl) {
    if (currentMedia.tagName === "VIDEO") {
      currentMedia.playbackRate = effectiveStyle.playbackSpeed ?? 1;
    }
    applyMediaGeometry(currentMedia, container, effectiveStyle);
    return;
  }

  const newMedia = createMediaDomElement(doc, resourceUrl, mediaType, effectiveStyle);
  const durationMs = Math.max(0, settings.transitionDurationMs ?? 700);

  newMedia.classList.add("better-bg-media-hidden");
  newMedia.style.transition = durationMs > 0 ? `opacity ${durationMs}ms ease-in-out` : "none";
  container.appendChild(newMedia);

  await waitForMediaReady(newMedia);
  applyMediaGeometry(newMedia, container, effectiveStyle);

  if (newMedia.tagName === "VIDEO") {
    newMedia.play().catch(() => {});
  }

  // Trigger smooth crossfade
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  newMedia.classList.remove("better-bg-media-hidden");
  newMedia.classList.add("better-bg-media-visible");

  const allMedias = Array.from(container.querySelectorAll(".better-bg-media"));
  for (const oldEl of allMedias) {
    if (oldEl === newMedia) continue;
    oldEl.style.transition = durationMs > 0 ? `opacity ${durationMs}ms ease-in-out` : "none";
    oldEl.classList.remove("better-bg-media-visible");
    oldEl.classList.add("better-bg-media-hidden");
    window.setTimeout(() => {
      if (oldEl.tagName === "VIDEO") {
        oldEl.pause();
        oldEl.removeAttribute("src");
      }
      oldEl.remove();
    }, durationMs + 150);
  }
}

function cleanupWindowDom(doc, settings) {
  doc.getElementById(CONTAINER_ID)?.remove();
  doc.getElementById(DYNAMIC_STYLE_ID)?.remove();
  doc.documentElement?.style.removeProperty("background-color");
  if (doc.body) {
    doc.body.classList.remove(
      "better-bg-active",
      "better-bg-behind",
      "better-bg-overlay",
      "better-bg-solid-embeds",
      "better-bg-translucent-embeds",
      "better-bg-readability-halo",
      "better-bg-readability-glass",
      "better-bg-readability-tint",
      "better-bg-translucent-sidebars",
      "better-bg-live-settings"
    );
    doc.body.style.removeProperty("background-color");
  }
  if (settings?.customTransparentVars) {
    clearCustomVars(doc, settings.customTransparentVars);
  }
}

// ============================================================================
// Module: src/settingsTab.js
// ============================================================================
// src/settingsTab.js




class BetterBackgroundSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
    this.activeTab = "general"; // 'general' | 'schedule' | 'readability' | 'history'
  }

  getEditableStyleTarget() {
    if (this.plugin.settings.useGlobalStyle) {
      return this.plugin.settings.globalStyle;
    }
    return this.plugin.settings.currentWallpaper;
  }

  addSliderWithReset(containerEl, {
    name,
    desc,
    min,
    max,
    step,
    unit = "",
    getValue,
    defaultValue,
    onChange,
  }) {
    const currentVal = getValue();
    const setting = new Setting(containerEl).setName(name).setDesc(desc);
    const badge = setting.controlEl.createSpan({
      cls: "better-bg-value-badge",
      text: `${currentVal}${unit}`,
    });

    setting.addExtraButton((btn) =>
      btn
        .setIcon("rotate-ccw")
        .setTooltip(`Reset (${defaultValue}${unit})`)
        .onClick(async () => {
          await onChange(defaultValue);
          badge.setText(`${defaultValue}${unit}`);
          this.display();
        })
    );

    setting.addSlider((slider) => {
      slider
        .setLimits(min, max, step)
        .setValue(currentVal)
        .setDynamicTooltip()
        .onChange(async (val) => {
          badge.setText(`${val}${unit}`);
          await onChange(val);
        });
      slider.sliderEl.addEventListener("input", () => {
        const val = Number(slider.sliderEl.value);
        if (!Number.isNaN(val)) {
          badge.setText(`${val}${unit}`);
          onChange(val);
        }
      });
    });
    return setting;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    // Status Banner + Quick Test Controls (safe DOM element creation)
    const banner = containerEl.createDiv({ cls: "better-bg-status-banner" });
    const statusInfo = banner.createDiv();
    const activeName = getBasename(this.plugin.settings.currentWallpaper?.path) || "None";
    const modeLabel =
      this.plugin.settings.renderMode === "behind-content"
        ? "Behind content (z-index: 0)"
        : "Classic overlay";

    statusInfo.createEl("strong", { text: "Current wallpaper: " });
    statusInfo.createEl("code", { text: activeName });
    statusInfo.createEl("br");
    statusInfo.createEl("span", { cls: "better-bg-muted-note", text: `Layer: ${modeLabel}` });

    const quickBtns = banner.createDiv({ cls: "better-bg-quick-btns" });
    const nextBtn = quickBtns.createEl("button", { text: "Next" });
    nextBtn.onclick = async () => {
      await this.plugin.stepWallpaper("next");
      this.display();
    };

    const randBtn = quickBtns.createEl("button", { text: "Random" });
    randBtn.onclick = async () => {
      await this.plugin.stepWallpaper("random");
      this.display();
    };

    const toggleBtn = quickBtns.createEl("button", {
      text: this.plugin.settings.enabled ? "Hide" : "Show",
    });
    if (!this.plugin.settings.enabled) {
      toggleBtn.classList.add("mod-cta");
    }
    toggleBtn.onclick = async () => {
      this.plugin.settings.enabled = !this.plugin.settings.enabled;
      await this.plugin.saveSettings();
      await this.plugin.refreshAllWindows("current");
      this.display();
    };

    // Navigation Tabs
    const nav = containerEl.createDiv({ cls: "better-bg-settings-nav" });
    const tabs = [
      { id: "general", label: "Appearance & Media" },
      { id: "schedule", label: "Rotation & Schedules" },
      { id: "readability", label: "Readability & Layers" },
      { id: "history", label: "History" },
    ];

    for (const tab of tabs) {
      const btn = nav.createEl("button", { text: tab.label });
      if (this.activeTab === tab.id) {
        btn.classList.add("mod-cta");
      }
      btn.onclick = () => {
        this.activeTab = tab.id;
        this.display();
      };
    }

    const bodyContainer = containerEl.createDiv();
    if (this.activeTab === "general") {
      this.renderGeneralTab(bodyContainer);
    } else if (this.activeTab === "schedule") {
      this.renderScheduleTab(bodyContainer);
    } else if (this.activeTab === "readability") {
      this.renderReadabilityTab(bodyContainer);
    } else {
      this.renderHistoryTab(bodyContainer);
    }
  }

  renderGeneralTab(containerEl) {
    const { settings } = this.plugin;
    const styleTarget = this.getEditableStyleTarget();

    new Setting(containerEl)
      .setName("Layer render mode")
      .setDesc(
        "\"Behind content\" renders the wallpaper behind your notes, PDFs, and images without washing out text or covering pages."
      )
      .addDropdown((dd) =>
        dd
          .addOption("behind-content", "Behind content (Recommended)")
          .addOption("overlay", "Overlay (Classic z-index)")
          .setValue(settings.renderMode)
          .onChange(async (val) => {
            settings.renderMode = val;
            await this.plugin.saveSettings();
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
      );

    const pickerSetting = new Setting(containerEl)
      .setName("Select a single image, GIF, or video")
      .setDesc(
        settings.scheduleMode === "static"
          ? `Current static file: ${settings.slots[0]?.path || "Not set"}`
          : "Imports a single file and switches schedule mode to Static."
      );

    pickerSetting.addButton((btn) =>
      btn
        .setButtonText("Browse file")
        .setIcon("folder-open")
        .setCta()
        .onClick(async (evt) => {
          const doc = evt.currentTarget.ownerDocument;
          const file = await pickSingleExternalFile(doc);
          if (!file) return;
          const imported = await importExternalFileToPlugin(this.plugin, file, "static");
          if (!imported) return;

          settings.slots[0] = {
            ...settings.slots[0],
            path: imported.path,
            sourceType: imported.sourceType,
            mediaType: imported.mediaType,
          };
          settings.history = recordHistory(settings.history, imported);
          if (settings.scheduleMode !== "static") {
            settings.scheduleMode = "static";
            this.plugin.restartScheduleTimer();
          }
          await this.plugin.saveSettings();
          await this.plugin.refreshAllWindows("current");
          this.display();
        })
    );

    new Setting(containerEl)
      .setName("Use global visual settings")
      .setDesc("Apply the same opacity, blur, brightness, and position across all wallpapers.")
      .addToggle((toggle) =>
        toggle.setValue(settings.useGlobalStyle).onChange(async (val) => {
          settings.useGlobalStyle = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    this.addSliderWithReset(containerEl, {
      name: "Wallpaper opacity",
      desc: "Controls wallpaper visibility (unlocked in all render modes).",
      min: 0,
      max: 100,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.opacity ?? 18,
      defaultValue: DEFAULT_WALLPAPER_STYLE.opacity,
      onChange: async (val) => {
        styleTarget.opacity = val;
        this.plugin.debouncedSave();
        await this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Blur radius",
      desc: "Applies Gaussian blur to the wallpaper in pixels (0px = full sharpness).",
      min: 0,
      max: 30,
      step: 1,
      unit: "px",
      getValue: () => styleTarget.blurRadius ?? 0,
      defaultValue: DEFAULT_WALLPAPER_STYLE.blurRadius,
      onChange: async (val) => {
        styleTarget.blurRadius = val;
        this.plugin.debouncedSave();
        await this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Brightness",
      desc: "Adjusts wallpaper brightness (100% = original).",
      min: 20,
      max: 150,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.brightness ?? 100,
      defaultValue: DEFAULT_WALLPAPER_STYLE.brightness,
      onChange: async (val) => {
        styleTarget.brightness = val;
        this.plugin.debouncedSave();
        await this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Contrast",
      desc: "Adjusts wallpaper contrast (100% = original).",
      min: 0,
      max: 200,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.contrast ?? 100,
      defaultValue: DEFAULT_WALLPAPER_STYLE.contrast,
      onChange: async (val) => {
        styleTarget.contrast = val;
        this.plugin.debouncedSave();
        await this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Saturation",
      desc: "Adjusts wallpaper color intensity (100% = original).",
      min: 0,
      max: 200,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.saturation ?? 100,
      defaultValue: DEFAULT_WALLPAPER_STYLE.saturation,
      onChange: async (val) => {
        styleTarget.saturation = val;
        this.plugin.debouncedSave();
        await this.plugin.refreshStylesOnly();
      },
    });

    new Setting(containerEl)
      .setName("Blend mode")
      .setDesc(
        "\"Lighten\" or \"Screen\" seamlessly blends pure black backgrounds with Obsidian's dark theme."
      )
      .addDropdown((dd) =>
        dd
          .addOption("normal", "Normal")
          .addOption("lighten", "Lighten (Blends black backgrounds)")
          .addOption("screen", "Screen (Soft on dark themes)")
          .addOption("soft-light", "Soft Light")
          .setValue(styleTarget.blendMode || "normal")
          .onChange(async (val) => {
            styleTarget.blendMode = val;
            await this.plugin.saveSettings();
            await this.plugin.refreshStylesOnly();
          })
      );

    new Setting(containerEl)
      .setName("Enable manual reposition & scale")
      .setDesc("Adjust horizontal/vertical alignment and zoom manually.")
      .addToggle((toggle) =>
        toggle.setValue(styleTarget.reposition ?? false).onChange(async (val) => {
          styleTarget.reposition = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    if (styleTarget.reposition) {
      new Setting(containerEl)
        .setName("Quick alignment")
        .setDesc("Snap horizontally when the subject is off-center.")
        .addDropdown((dd) =>
          dd
            .addOption("0", "Left")
            .addOption("50", "Center")
            .addOption("100", "Right")
            .setValue(String(styleTarget.positionPreset || "50"))
            .onChange(async (val) => {
              styleTarget.positionPreset = val;
              styleTarget.positionX = Number.parseInt(val, 10);
              await this.plugin.saveSettings();
              await this.plugin.refreshStylesOnly();
              this.display();
            })
        );

      this.addSliderWithReset(containerEl, {
        name: "Horizontal position (X)",
        desc: "Horizontal pan offset.",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        getValue: () => styleTarget.positionX ?? 50,
        defaultValue: 50,
        onChange: async (val) => {
          styleTarget.positionX = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Vertical position (Y)",
        desc: "Vertical pan offset.",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        getValue: () => styleTarget.positionY ?? 50,
        defaultValue: 50,
        onChange: async (val) => {
          styleTarget.positionY = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Image scale (Zoom)",
        desc: "Zoom in or out relative to viewport coverage (1x = standard fit).",
        min: 0.5,
        max: 2.5,
        step: 0.05,
        unit: "x",
        getValue: () => styleTarget.scale ?? 1,
        defaultValue: 1,
        onChange: async (val) => {
          styleTarget.scale = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });
    } else {
      new Setting(containerEl)
        .setName("Object fit mode")
        .setDesc("How the wallpaper scales to fill the window.")
        .addDropdown((dd) =>
          dd
            .addOption("cover", "Cover viewport (cover)")
            .addOption("contain", "Fit inside viewport (contain)")
            .addOption("fill", "Stretch (fill)")
            .addOption("none", "Original size (none)")
            .setValue(styleTarget.objectFit || "cover")
            .onChange(async (val) => {
              styleTarget.objectFit = val;
              await this.plugin.saveSettings();
              await this.plugin.refreshStylesOnly();
            })
        );
    }

    if (settings.renderMode === "overlay") {
      this.addSliderWithReset(containerEl, {
        name: "Overlay layer order (z-index)",
        desc: "Only applies in Overlay mode.",
        min: -10,
        max: 100,
        step: 1,
        unit: "",
        getValue: () => styleTarget.overlayZIndex ?? 5,
        defaultValue: 5,
        onChange: async (val) => {
          styleTarget.overlayZIndex = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });
    }

    this.addSliderWithReset(containerEl, {
      name: "Video playback speed",
      desc: "Applies to .mp4 / .webm video wallpapers (0.25x – 2.0x).",
      min: 0.25,
      max: 2,
      step: 0.25,
      unit: "x",
      getValue: () => styleTarget.playbackSpeed ?? 1,
      defaultValue: 1,
      onChange: async (val) => {
        styleTarget.playbackSpeed = val;
        this.plugin.debouncedSave();
        await this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Smooth transition (Crossfade)",
      desc: "Fade duration in milliseconds when switching wallpapers.",
      min: 0,
      max: 2000,
      step: 100,
      unit: "ms",
      getValue: () => settings.transitionDurationMs ?? 700,
      defaultValue: DEFAULT_SETTINGS.transitionDurationMs,
      onChange: async (val) => {
        settings.transitionDurationMs = val;
        this.plugin.debouncedSave();
      },
    });

    new Setting(containerEl)
      .setName("Preserve original resolution & alpha channel (RGBA)")
      .setDesc(
        "Keeps transparent PNGs intact at full resolution when importing external files instead of compressing to JPEG."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.keepOriginalQuality).onChange(async (val) => {
          settings.keepOriginalQuality = val;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Show quick switch button in left ribbon")
      .setDesc("Adds a ribbon icon to cycle to the next wallpaper with one click.")
      .addToggle((toggle) =>
        toggle.setValue(settings.showRibbonIcon ?? true).onChange(async (val) => {
          settings.showRibbonIcon = val;
          await this.plugin.saveSettings();
          this.plugin.syncRibbonIcon();
        })
      );

    if (Platform.isMobileApp) {
      new Setting(containerEl)
        .setName("Mobile dimensions")
        .setDesc("Custom CSS width and height on mobile devices (e.g. 100vw / 100vh).")
        .addText((txt) =>
          txt
            .setPlaceholder("100vw")
            .setValue(settings.mobileBackgroundWidth)
            .onChange(async (val) => {
              settings.mobileBackgroundWidth = val.trim() || "100vw";
              await this.plugin.saveSettings();
              await this.plugin.refreshStylesOnly();
            })
        )
        .addText((txt) =>
          txt
            .setPlaceholder("100vh")
            .setValue(settings.mobileBackgroundHeight)
            .onChange(async (val) => {
              settings.mobileBackgroundHeight = val.trim() || "100vh";
              await this.plugin.saveSettings();
              await this.plugin.refreshStylesOnly();
            })
        );
    }
  }

  renderScheduleTab(containerEl) {
    const { settings } = this.plugin;

    new Setting(containerEl)
      .setName("Schedule & rotation mode")
      .setDesc("Choose how wallpapers switch or rotate automatically.")
      .addDropdown((dd) =>
        dd
          .addOption("auto-rotate", "Auto-rotate (Folder or Playlist)")
          .addOption("static", "Static (Single wallpaper)")
          .addOption("day-night", "Day & Night")
          .addOption("weekly", "Weekly (Monday to Sunday)")
          .setValue(settings.scheduleMode)
          .onChange(async (val) => {
            settings.scheduleMode = val;
            settings.previewSlot = "off";
            await this.plugin.saveSettings();
            this.plugin.restartScheduleTimer();
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
      );

    if (settings.scheduleMode === "auto-rotate") {
      new Setting(containerEl)
        .setName("Wallpaper collection source")
        .setDesc(
          "Reading directly from a Vault folder avoids duplicating files and preserves 100% PNG sharpness."
        )
        .addDropdown((dd) =>
          dd
            .addOption("vault-folder", "Vault folder (Direct)")
            .addOption("imported-list", "Imported external folder")
            .setValue(settings.autoRotate.sourceMode)
            .onChange(async (val) => {
              settings.autoRotate.sourceMode = val;
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
              this.display();
            })
        );

      if (settings.autoRotate.sourceMode === "vault-folder") {
        const folderSetting = new Setting(containerEl)
          .setName("Vault folder path")
          .setDesc("Example: Assets/Backgrounds");

        const countSpan = folderSetting.descEl.createDiv({
          cls: "better-bg-folder-count",
          text: "Checking folder...",
        });

        const updateCount = async (pathStr) => {
          const found = await listVaultFolderMedia(
            this.app,
            pathStr,
            settings.autoRotate.includeSubfolders
          );
          countSpan.setText(
            found.length > 0
              ? `${found.length} wallpapers found and ready to rotate.`
              : "No supported images or videos found at this path."
          );
        };
        updateCount(settings.autoRotate.vaultFolderPath);

        folderSetting.addText((txt) =>
          txt
            .setPlaceholder("Assets/Backgrounds")
            .setValue(settings.autoRotate.vaultFolderPath)
            .onChange(async (val) => {
              settings.autoRotate.vaultFolderPath = val.trim();
              await this.plugin.saveSettings();
              await updateCount(settings.autoRotate.vaultFolderPath);
            })
        );

        folderSetting.addButton((btn) =>
          btn.setButtonText("Apply").onClick(async () => {
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
        );

        new Setting(containerEl)
          .setName("Include subfolders")
          .setDesc("Recursively scan subdirectories inside the selected folder.")
          .addToggle((toggle) =>
            toggle.setValue(settings.autoRotate.includeSubfolders).onChange(async (val) => {
              settings.autoRotate.includeSubfolders = val;
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
              this.display();
            })
          );
      } else {
        new Setting(containerEl)
          .setName("Import external folder")
          .setDesc("Select any folder on your computer to import its images/videos.")
          .addButton((btn) =>
            btn
              .setIcon("folder")
              .setButtonText("Select folder")
              .setCta()
              .onClick(async (evt) => {
                const doc = evt.currentTarget.ownerDocument;
                const files = await pickExternalFolderFiles(doc);
                if (!files || files.length === 0) return;
                settings.slots = settings.slots.slice(0, 10);
                let added = 0;
                for (const file of files) {
                  const imported = await importExternalFileToPlugin(
                    this.plugin,
                    file,
                    "autoRotate"
                  );
                  if (imported) {
                    settings.slots.push(
                      createWallpaperSlot(settings.slots.length, {
                        path: imported.path,
                        sourceType: imported.sourceType,
                        mediaType: imported.mediaType,
                      })
                    );
                    added++;
                  }
                }
                new Notice(`Imported ${added} wallpapers.`);
                await this.plugin.saveSettings();
                await this.plugin.refreshAllWindows("current");
                this.display();
              })
          )
          .addButton((btn) =>
            btn.setButtonText("Add file").onClick(async (evt) => {
              const doc = evt.currentTarget.ownerDocument;
              const file = await pickSingleExternalFile(doc);
              if (!file) return;
              const imported = await importExternalFileToPlugin(this.plugin, file, "autoRotate");
              if (!imported) return;
              settings.slots.push(
                createWallpaperSlot(settings.slots.length, {
                  path: imported.path,
                  sourceType: imported.sourceType,
                  mediaType: imported.mediaType,
                })
              );
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
              this.display();
            })
          );

        const importedItems = settings.slots.slice(10);
        importedItems.forEach((slot, offset) => {
          const realIdx = 10 + offset;
          new Setting(containerEl)
            .setName(getBasename(slot.path) || `Wallpaper #${offset + 1}`)
            .setDesc(slot.path)
            .addExtraButton((btn) =>
              btn
                .setIcon("trash")
                .setTooltip("Remove from rotation")
                .onClick(async () => {
                  settings.slots.splice(realIdx, 1);
                  settings.slots = settings.slots.map((s, idx) => ({ ...s, index: idx }));
                  await this.plugin.saveSettings();
                  this.display();
                })
            );
        });
      }

      new Setting(containerEl)
        .setName("Shuffle order")
        .setDesc("Pick a random wallpaper on each rotation instead of sequential order.")
        .addToggle((toggle) =>
          toggle.setValue(settings.autoRotate.shuffle).onChange(async (val) => {
            settings.autoRotate.shuffle = val;
            await this.plugin.saveSettings();
          })
        );

      new Setting(containerEl)
        .setName("Switch wallpaper on note open")
        .setDesc("Automatically switch to a new wallpaper whenever you open another file.")
        .addToggle((toggle) =>
          toggle.setValue(settings.autoRotate.changeOnNoteOpen).onChange(async (val) => {
            settings.autoRotate.changeOnNoteOpen = val;
            await this.plugin.saveSettings();
          })
        );

      new Setting(containerEl)
        .setName("Rotation interval")
        .setDesc("How often the wallpaper switches automatically.")
        .addDropdown((dd) =>
          dd
            .addOptions(WALLPAPER_INTERVALS)
            .setValue(
              settings.autoRotate.isCustomInterval
                ? "custom"
                : settings.autoRotate.intervalCheckTime
            )
            .onChange(async (val) => {
              if (val === "custom") {
                settings.autoRotate.isCustomInterval = true;
              } else {
                settings.autoRotate.isCustomInterval = false;
                settings.autoRotate.intervalCheckTime = val;
                this.plugin.restartScheduleTimer();
              }
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (settings.autoRotate.isCustomInterval) {
        let draftTime = settings.autoRotate.intervalCheckTime || "00:30";
        new Setting(containerEl)
          .setName("Custom interval (HH:MM)")
          .setDesc("Example: 00:15 for 15 minutes, or 01:30 for 1 hour 30 minutes.")
          .addText((txt) =>
            txt
              .setPlaceholder("00:30")
              .setValue(draftTime)
              .onChange((val) => {
                draftTime = val.trim();
              })
          )
          .addButton((btn) =>
            btn
              .setButtonText("Save interval")
              .setCta()
              .onClick(async () => {
                if (!isValidTimeFormat(draftTime)) {
                  new Notice("Invalid format. Use HH:MM (e.g. 00:25).");
                  return;
                }
                settings.autoRotate.intervalCheckTime = draftTime;
                await this.plugin.saveSettings();
                this.plugin.restartScheduleTimer();
                new Notice(`Interval updated to ${draftTime}.`);
              })
          );
      }
    } else if (settings.scheduleMode === "day-night") {
      this.renderSlotAssigner(containerEl, 1, "Day Wallpaper", "dayNight");
      this.renderSlotAssigner(containerEl, 2, "Night Wallpaper", "dayNight");

      let dayDraft = settings.dayNight.dayStartTime;
      let nightDraft = settings.dayNight.nightStartTime;
      new Setting(containerEl)
        .setName("Day & Night start times (HH:MM)")
        .setDesc("First input: Day start · Second input: Night start.")
        .addText((t) =>
          t
            .setPlaceholder("08:00")
            .setValue(dayDraft)
            .onChange((v) => (dayDraft = v.trim()))
        )
        .addText((t) =>
          t
            .setPlaceholder("20:00")
            .setValue(nightDraft)
            .onChange((v) => (nightDraft = v.trim()))
        )
        .addButton((btn) =>
          btn
            .setButtonText("Apply")
            .setCta()
            .onClick(async () => {
              if (!isValidTimeFormat(dayDraft) || !isValidTimeFormat(nightDraft)) {
                new Notice("Use HH:MM format (e.g. 08:00 and 20:00).");
                return;
              }
              settings.dayNight.dayStartTime = dayDraft;
              settings.dayNight.nightStartTime = nightDraft;
              await this.plugin.saveSettings();
              this.plugin.restartScheduleTimer();
              await this.plugin.refreshAllWindows("current");
              new Notice("Day/Night schedule applied.");
            })
        );
    } else if (settings.scheduleMode === "weekly") {
      for (const day of DAYS_OF_WEEK) {
        this.renderSlotAssigner(containerEl, day.slotIndex, `${day.label} Wallpaper`, "weekly");
      }
    }

    if (settings.scheduleMode === "day-night" || settings.scheduleMode === "weekly") {
      new Setting(containerEl)
        .setName("Schedule preview")
        .setDesc("Temporarily preview a specific scheduled slot.")
        .addDropdown((dd) =>
          dd
            .addOptions(SCHEDULE_PREVIEW_OPTIONS)
            .setValue(settings.previewSlot || "off")
            .onChange(async (val) => {
              settings.previewSlot = val;
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
            })
        );
    }
  }

  renderSlotAssigner(containerEl, slotIndex, title, subfolder) {
    const slot = this.plugin.settings.slots[slotIndex];
    const currentDesc = slot?.path ? getBasename(slot.path) : "Not assigned";

    new Setting(containerEl)
      .setName(title)
      .setDesc(`Current: ${currentDesc}`)
      .addText((txt) =>
        txt
          .setPlaceholder("Vault path (e.g. Assets/Backgrounds/wall.png)")
          .setValue(slot?.sourceType === "vault" ? slot.path : "")
          .onChange(async (val) => {
            const clean = val.trim();
            this.plugin.settings.slots[slotIndex] = {
              ...slot,
              path: clean,
              sourceType: "vault",
              mediaType: detectMediaType(clean),
            };
            await this.plugin.saveSettings();
            await this.plugin.refreshAllWindows("current");
          })
      )
      .addButton((btn) =>
        btn
          .setIcon("folder-open")
          .setTooltip("Import external file")
          .onClick(async (evt) => {
            const doc = evt.currentTarget.ownerDocument;
            const file = await pickSingleExternalFile(doc);
            if (!file) return;
            const imported = await importExternalFileToPlugin(this.plugin, file, subfolder);
            if (!imported) return;
            this.plugin.settings.slots[slotIndex] = {
              ...slot,
              path: imported.path,
              sourceType: imported.sourceType,
              mediaType: imported.mediaType,
            };
            this.plugin.settings.history = recordHistory(
              this.plugin.settings.history,
              imported
            );
            await this.plugin.saveSettings();
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
      )
      .addExtraButton((btn) =>
        btn
          .setIcon("check-circle")
          .setTooltip("Verify file")
          .onClick(async () => {
            const ok = await checkSlotExists(this.app, this.plugin.settings.slots[slotIndex]);
            new Notice(ok ? `${title}: File verified.` : `${title}: File not found.`);
          })
      );
  }

  renderReadabilityTab(containerEl) {
    const { settings } = this.plugin;

    new Setting(containerEl)
      .setName("Translucent Settings modal (live preview)")
      .setDesc(
        "Makes this Settings window semi-transparent so you can preview changes to notes, PDFs, and sidebars behind it in real time."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.translucentSettingsModal ?? true).onChange(async (val) => {
          settings.translucentSettingsModal = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshStylesOnly();
        })
      );

    new Setting(containerEl)
      .setName("Safe mode: Keep PDFs, images, tables & code blocks 100% opaque")
      .setDesc(
        "Enabled: PDF pages, embedded images, and code blocks stay solid on top of the background. Disabled: they become translucent so the wallpaper shows through."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.solidEmbeddedMedia).onChange(async (val) => {
          settings.solidEmbeddedMedia = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    if (!settings.solidEmbeddedMedia) {
      this.addSliderWithReset(containerEl, {
        name: "Opacity of PDFs, images & code blocks",
        desc: "Lower values let more of the wallpaper show through PDF pages and embedded images.",
        min: 15,
        max: 95,
        step: 1,
        unit: "%",
        getValue: () => settings.embedOpacity ?? 68,
        defaultValue: 68,
        onChange: async (val) => {
          settings.embedOpacity = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });
    }

    new Setting(containerEl)
      .setName("Text readability mode")
      .setDesc("Improves contrast when reading or typing over bright or detailed areas.")
      .addDropdown((dd) =>
        dd
          .addOption("text-halo", "Subtle text halo (Recommended)")
          .addOption("glass-card", "Frosted glass card around note column")
          .addOption("soft-tint", "Soft tint across note pane")
          .addOption("none", "None (100% transparent)")
          .setValue(settings.readabilityMode)
          .onChange(async (val) => {
            settings.readabilityMode = val;
            await this.plugin.saveSettings();
            await this.plugin.refreshStylesOnly();
            this.display();
          })
      );

    if (settings.readabilityMode === "glass-card" || settings.readabilityMode === "soft-tint") {
      this.addSliderWithReset(containerEl, {
        name: "Reading surface opacity",
        desc: "How solid the card or pane tint is behind your text (lower = more transparent).",
        min: 10,
        max: 95,
        step: 1,
        unit: "%",
        getValue: () => settings.glassCardOpacity ?? 65,
        defaultValue: 65,
        onChange: async (val) => {
          settings.glassCardOpacity = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Reading surface backdrop blur",
        desc: "Frosted glass blur behind the note text.",
        min: 0,
        max: 24,
        step: 1,
        unit: "px",
        getValue: () => settings.glassCardBlur ?? 6,
        defaultValue: 6,
        onChange: async (val) => {
          settings.glassCardBlur = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });
    }

    new Setting(containerEl)
      .setName("Translucent sidebars, tab bar & status bar")
      .setDesc(
        "Applies a single-layer frosted glass effect to left/right sidebars, ribbon, tab header, and status bar."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.translucentSidebars).onChange(async (val) => {
          settings.translucentSidebars = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    if (settings.translucentSidebars) {
      this.addSliderWithReset(containerEl, {
        name: "Sidebar opacity",
        desc: "0% = fully transparent · 35% = subtle glass · 85% = nearly solid.",
        min: 0,
        max: 95,
        step: 1,
        unit: "%",
        getValue: () => settings.sidebarOpacity ?? 35,
        defaultValue: 35,
        onChange: async (val) => {
          settings.sidebarOpacity = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Sidebar backdrop blur",
        desc: "Frosted glass blur applied behind sidebars.",
        min: 0,
        max: 24,
        step: 1,
        unit: "px",
        getValue: () => settings.sidebarBlur ?? 6,
        defaultValue: 6,
        onChange: async (val) => {
          settings.sidebarBlur = val;
          this.plugin.debouncedSave();
          await this.plugin.refreshStylesOnly();
        },
      });
    }

    let pickerRef = null;
    new Setting(containerEl)
      .setName("Custom base color behind wallpaper")
      .setDesc(
        "Optional: set #000000 to match pure black images, or reset to use your theme's native background."
      )
      .addColorPicker((picker) => {
        pickerRef = picker;
        picker
          .setValue(settings.customBaseColor || "#1e1e1e")
          .onChange(async (val) => {
            settings.customBaseColor = val;
            await this.plugin.saveSettings();
            await this.plugin.refreshStylesOnly();
          });
      })
      .addExtraButton((btn) =>
        btn
          .setIcon("rotate-ccw")
          .setTooltip("Use native theme color")
          .onClick(async () => {
            settings.customBaseColor = "";
            if (pickerRef) pickerRef.setValue("#1e1e1e");
            await this.plugin.saveSettings();
            await this.plugin.refreshStylesOnly();
          })
      );

    new Setting(containerEl).setName("Modal windows").setHeading();

    new Setting(containerEl)
      .setName("Modal backdrop effect")
      .setDesc("Backdrop style behind command palette and modal dialogs.")
      .addDropdown((dd) =>
        dd
          .addOption("blur+dim", "Blur + Dim")
          .addOption("blur", "Blur only")
          .addOption("dim", "Dim only")
          .addOption("none", "None (transparent)")
          .setValue(settings.modalStyle.effect)
          .onChange(async (val) => {
            settings.modalStyle.effect = val;
            await this.plugin.saveSettings();
            await this.plugin.refreshStylesOnly();
            this.display();
          })
      );

    if (settings.modalStyle.effect !== "none") {
      if (settings.modalStyle.effect.includes("blur")) {
        this.addSliderWithReset(containerEl, {
          name: "Modal backdrop blur",
          desc: "Blur intensity behind modal dialogs.",
          min: 0,
          max: 24,
          step: 1,
          unit: "px",
          getValue: () => settings.modalStyle.blurRadius ?? 6,
          defaultValue: 6,
          onChange: async (val) => {
            settings.modalStyle.blurRadius = val;
            this.plugin.debouncedSave();
            await this.plugin.refreshStylesOnly();
          },
        });
      }
      if (settings.modalStyle.effect.includes("dim")) {
        this.addSliderWithReset(containerEl, {
          name: "Modal backdrop dim",
          desc: "How dark the backdrop becomes behind modal dialogs.",
          min: 0,
          max: 95,
          step: 5,
          unit: "%",
          getValue: () => Math.round((settings.modalStyle.dimOpacity ?? 0.45) * 100),
          defaultValue: 45,
          onChange: async (val) => {
            settings.modalStyle.dimOpacity = val / 100;
            this.plugin.debouncedSave();
            await this.plugin.refreshStylesOnly();
          },
        });
      }
    }

    new Setting(containerEl)
      .setName("Extra CSS variables (Advanced)")
      .setDesc("Optional: force specific theme CSS variables (e.g. --col-pr-background) to transparent.")
      .addButton((btn) =>
        btn.setButtonText("Add variable").onClick(async () => {
          settings.customTransparentVars.push({ attribute: "" });
          await this.plugin.saveSettings();
          this.display();
        })
      );

    if (settings.customTransparentVars.length > 0) {
      const table = containerEl.createEl("table", { cls: "better-bg-var-table" });
      settings.customTransparentVars.forEach((entry, idx) => {
        const row = table.createEl("tr");
        const cellInput = row.createEl("td");
        new Setting(cellInput).addText((txt) =>
          txt
            .setPlaceholder("--my-css-var")
            .setValue(entry.attribute)
            .onChange(async (val) => {
              const trimmed = val.trim();
              settings.customTransparentVars[idx].attribute = trimmed;
              await this.plugin.saveSettings();
              await this.plugin.refreshStylesOnly();
            })
        );
        const cellDel = row.createEl("td", { cls: "better-bg-var-del-cell" });
        new Setting(cellDel).addExtraButton((btn) =>
          btn.setIcon("trash").onClick(async () => {
            for (const win of this.plugin.windows) {
              const attr = settings.customTransparentVars[idx]?.attribute?.trim();
              if (attr) win.document.body?.style.removeProperty(attr);
            }
            settings.customTransparentVars.splice(idx, 1);
            await this.plugin.saveSettings();
            await this.plugin.refreshStylesOnly();
            this.display();
          })
        );
      });
    }
  }

  renderHistoryTab(containerEl) {
    const { settings } = this.plugin;
    if (!settings.history || settings.history.length === 0) {
      containerEl.createEl("p", {
        cls: "better-bg-muted-note",
        text: "No recent wallpapers yet. As you rotate or select wallpapers, they will appear here for quick one-click switching.",
      });
      return;
    }

    for (const item of settings.history) {
      new Setting(containerEl)
        .setName(item.fileName || getBasename(item.path))
        .setDesc(`${item.sourceType === "vault" ? "Vault" : "Imported"}: ${item.path}`)
        .addButton((btn) =>
          btn.setButtonText("Use now").onClick(async () => {
            settings.slots[0] = {
              ...settings.slots[0],
              path: item.path,
              sourceType: item.sourceType,
              mediaType: item.mediaType,
            };
            settings.currentWallpaper = { ...settings.slots[0] };
            await this.plugin.saveSettings();
            await this.plugin.applySpecificSlot(settings.currentWallpaper);
            this.display();
          })
        );
    }
  }
}

// ============================================================================
// Module: src/main.js
// ============================================================================
// src/main.js






class BetterLiveBackgroundPlugin extends Plugin {
  constructor(app, manifest) {
    super(app, manifest);
    this.settings = structuredClone(DEFAULT_SETTINGS);
    this.windows = new Set();
    this.scheduleTimerId = null;
    this.ribbonIconEl = null;
    this.windowListeners = new Map();

    this.debouncedSave = debounce(async () => {
      await this.saveSettings();
    }, 300);
  }

  async onload() {
    await this.loadSettings();

    this.addSettingTab(new BetterBackgroundSettingTab(this.app, this));
    this.syncRibbonIcon();
    this.registerCommands();

    // Wait until layout is ready so .app-container and vault files are indexed
    this.app.workspace.onLayoutReady(async () => {
      this.collectOpenWindows();
      for (const win of this.windows) {
        this.attachWindowListeners(win);
      }
      await this.refreshAllWindows("current");
      this.restartScheduleTimer();
    });

    this.registerEvent(
      this.app.workspace.on("window-open", (_workspaceWindow, win) => {
        if (!win) return;
        this.windows.add(win);
        this.attachWindowListeners(win);
        this.refreshWindow(win, this.settings.currentWallpaper);
      })
    );

    this.registerEvent(
      this.app.workspace.on("window-close", (_workspaceWindow, win) => {
        if (!win) return;
        this.detachWindowListeners(win);
        this.windows.delete(win);
      })
    );

    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        this.refreshStylesOnly();
      })
    );

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (!file) return;
        if (
          this.settings.enabled &&
          this.settings.scheduleMode === "auto-rotate" &&
          this.settings.autoRotate.changeOnNoteOpen
        ) {
          this.stepWallpaper("next");
        }
      })
    );
  }

  onunload() {
    this.stopScheduleTimer();
    for (const win of this.windows) {
      this.detachWindowListeners(win);
      cleanupWindowDom(win.document, this.settings);
    }
    this.windows.clear();
    if (this.ribbonIconEl) {
      this.ribbonIconEl.remove();
      this.ribbonIconEl = null;
    }
  }

  collectOpenWindows() {
    this.windows.add(window);
    this.app.workspace.iterateAllLeaves((leaf) => {
      const win = leaf.view?.containerEl?.ownerDocument?.defaultView;
      if (win) this.windows.add(win);
    });
  }

  attachWindowListeners(win) {
    if (this.windowListeners.has(win)) return;

    const onResize = () => {
      const container = win.document.getElementById("better-bg-container");
      const media = container?.querySelector(".better-bg-media:last-of-type");
      if (container && media) {
        const style = computeEffectiveStyle(this.settings.currentWallpaper, this.settings);
        applyMediaGeometry(media, container, style);
      }
    };

    const onVisibilityChange = () => {
      if (!this.settings.pauseVideoWhenHidden) return;
      const container = win.document.getElementById("better-bg-container");
      const video = container?.querySelector("video.better-bg-media");
      if (!video) return;
      if (win.document.hidden) {
        video.pause();
      } else if (this.settings.enabled) {
        video.play().catch(() => {});
      }
    };

    win.addEventListener("resize", onResize);
    win.document.addEventListener("visibilitychange", onVisibilityChange);
    this.windowListeners.set(win, { onResize, onVisibilityChange });
  }

  detachWindowListeners(win) {
    const handlers = this.windowListeners.get(win);
    if (!handlers) return;
    win.removeEventListener("resize", handlers.onResize);
    win.document.removeEventListener("visibilitychange", handlers.onVisibilityChange);
    this.windowListeners.delete(win);
  }

  syncRibbonIcon() {
    const shouldShow = this.settings.showRibbonIcon ?? true;
    if (shouldShow && !this.ribbonIconEl) {
      this.ribbonIconEl = this.addRibbonIcon(
        "image",
        "Better Live Background: Next wallpaper",
        async () => {
          await this.stepWallpaper("next");
          const name = getBasename(this.settings.currentWallpaper?.path);
          if (name) new Notice(`Wallpaper: ${name}`);
        }
      );
    } else if (!shouldShow && this.ribbonIconEl) {
      this.ribbonIconEl.remove();
      this.ribbonIconEl = null;
    }
  }

  registerCommands() {
    this.addCommand({
      id: "next-wallpaper",
      name: "Next wallpaper",
      callback: async () => {
        await this.stepWallpaper("next");
      },
    });

    this.addCommand({
      id: "previous-wallpaper",
      name: "Previous wallpaper",
      callback: async () => {
        await this.stepWallpaper("prev");
      },
    });

    this.addCommand({
      id: "random-wallpaper",
      name: "Random wallpaper now",
      callback: async () => {
        await this.stepWallpaper("random");
      },
    });

    this.addCommand({
      id: "toggle-wallpaper",
      name: "Toggle wallpaper visibility",
      callback: async () => {
        this.settings.enabled = !this.settings.enabled;
        await this.saveSettings();
        await this.refreshAllWindows("current");
        new Notice(this.settings.enabled ? "Wallpaper enabled" : "Wallpaper hidden");
      },
    });

    this.addCommand({
      id: "cycle-readability-mode",
      name: "Cycle readability mode (Text halo / Glass card / Soft tint / Transparent)",
      callback: async () => {
        const order = ["text-halo", "glass-card", "soft-tint", "none"];
        const idx = order.indexOf(this.settings.readabilityMode);
        this.settings.readabilityMode = order[(idx + 1) % order.length];
        await this.saveSettings();
        await this.refreshStylesOnly();
        new Notice(`Readability mode: ${this.settings.readabilityMode}`);
      },
    });
  }

  async stepWallpaper(stepMode = "next") {
    await this.refreshAllWindows(stepMode);
    await this.saveSettings();
  }

  async applySpecificSlot(slot) {
    this.settings.currentWallpaper = { ...slot };
    this.settings.history = recordHistory(this.settings.history, slot);
    for (const win of this.windows) {
      await this.refreshWindow(win, this.settings.currentWallpaper);
    }
  }

  async refreshAllWindows(stepMode = "current") {
    this.collectOpenWindows();
    const activeSlot = await resolveActiveWallpaperSlot(this, stepMode);
    if (activeSlot) {
      this.settings.currentWallpaper = { ...activeSlot };
      if (activeSlot.path) {
        this.settings.history = recordHistory(this.settings.history, activeSlot);
      }
    }

    await Promise.all(
      Array.from(this.windows).map((win) =>
        this.refreshWindow(win, this.settings.currentWallpaper)
      )
    );
  }

  async refreshWindow(win, slot) {
    const doc = win.document;
    const effectiveStyle = computeEffectiveStyle(slot || {}, this.settings);

    if (!this.settings.enabled || !slot || !slot.path) {
      await mountOrCrossfadeMedia(doc, null, "image", this.settings, effectiveStyle);
      return;
    }

    const resourceUrl = await resolveSlotResourceUrl(this.app, slot);
    await mountOrCrossfadeMedia(
      doc,
      resourceUrl,
      slot.mediaType || "image",
      this.settings,
      effectiveStyle
    );
  }

  async refreshStylesOnly() {
    this.collectOpenWindows();
    const effectiveStyle = computeEffectiveStyle(
      this.settings.currentWallpaper || {},
      this.settings
    );

    for (const win of this.windows) {
      const doc = win.document;
      applyBodyClassesAndDynamicCss(doc, this.settings);
      const container = doc.getElementById("better-bg-container");
      if (container) {
        updateContainerStyles(container, this.settings, effectiveStyle);
        const media = container.querySelector(".better-bg-media:last-of-type");
        if (media) {
          if (media.tagName === "VIDEO") {
            media.playbackRate = effectiveStyle.playbackSpeed ?? 1;
          }
          applyMediaGeometry(media, container, effectiveStyle);
        }
      }
    }
  }

  restartScheduleTimer() {
    this.stopScheduleTimer();
    const mode = this.settings.scheduleMode;
    if (mode === "static") return;

    const intervalStr =
      mode === "auto-rotate"
        ? this.settings.autoRotate.intervalCheckTime
        : this.settings.dayNight.intervalCheckTime || "00:10";

    const ms = intervalToMs(intervalStr, 30);
    this.scheduleTimerId = window.setInterval(async () => {
      if (!this.settings.enabled || this.settings.previewSlot !== "off") return;
      const step = mode === "auto-rotate" ? "next" : "current";
      await this.refreshAllWindows(step);
      this.debouncedSave();
    }, ms);
  }

  stopScheduleTimer() {
    if (this.scheduleTimerId !== null) {
      window.clearInterval(this.scheduleTimerId);
      this.scheduleTimerId = null;
    }
  }

  async loadSettings() {
    const raw = (await this.loadData()) || {};
    const merged = structuredClone(DEFAULT_SETTINGS);

    Object.assign(merged, raw);
    merged.globalStyle = { ...DEFAULT_WALLPAPER_STYLE, ...(raw.globalStyle || {}) };
    merged.modalStyle = { ...DEFAULT_SETTINGS.modalStyle, ...(raw.modalStyle || {}) };
    merged.autoRotate = { ...DEFAULT_SETTINGS.autoRotate, ...(raw.autoRotate || {}) };
    merged.dayNight = { ...DEFAULT_SETTINGS.dayNight, ...(raw.dayNight || {}) };
    merged.currentWallpaper = {
      ...createWallpaperSlot(0),
      ...(raw.currentWallpaper || {}),
    };

    if (!Array.isArray(merged.slots) || merged.slots.length < 10) {
      const existing = Array.isArray(merged.slots) ? merged.slots : [];
      merged.slots = Array.from({ length: Math.max(10, existing.length) }, (_, i) => ({
        ...createWallpaperSlot(i),
        ...(existing[i] || {}),
        index: i,
      }));
    }

    if (!Array.isArray(merged.customTransparentVars)) {
      merged.customTransparentVars = [];
    }
    if (!Array.isArray(merged.history)) {
      merged.history = [];
    }
    if (merged.showRibbonIcon === undefined) {
      merged.showRibbonIcon = true;
    }

    this.settings = merged;
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

BetterLiveBackgroundPlugin.default = BetterLiveBackgroundPlugin;
module.exports = BetterLiveBackgroundPlugin;
