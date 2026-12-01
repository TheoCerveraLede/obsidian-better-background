// src/constants.js

export const ALLOWED_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "avif", "bmp", "svg"];
export const ALLOWED_GIF_EXTENSIONS = ["gif"];
export const ALLOWED_VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "ogg"];
export const ALL_ALLOWED_EXTENSIONS = [
  ...ALLOWED_IMAGE_EXTENSIONS,
  ...ALLOWED_GIF_EXTENSIONS,
  ...ALLOWED_VIDEO_EXTENSIONS,
];

export const FILE_ACCEPT_STRING = ALL_ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(",");

export const WALLPAPER_INTERVALS = {
  "00:01": "Every 1 minute",
  "00:05": "Every 5 minutes",
  "00:10": "Every 10 minutes",
  "00:30": "Every 30 minutes",
  "01:00": "Every 1 hour",
  "02:00": "Every 2 hours",
  custom: "Custom interval (HH:MM)",
};

export const DAYS_OF_WEEK = [
  { key: "monday", label: "Monday", slotIndex: 3 },
  { key: "tuesday", label: "Tuesday", slotIndex: 4 },
  { key: "wednesday", label: "Wednesday", slotIndex: 5 },
  { key: "thursday", label: "Thursday", slotIndex: 6 },
  { key: "friday", label: "Friday", slotIndex: 7 },
  { key: "saturday", label: "Saturday", slotIndex: 8 },
  { key: "sunday", label: "Sunday", slotIndex: 9 },
];

export const SCHEDULE_PREVIEW_OPTIONS = {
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

export const DEFAULT_WALLPAPER_STYLE = {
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

export function createWallpaperSlot(index, overrides = {}) {
  return {
    index,
    path: "",
    sourceType: "vault",  // 'vault' (path relative to vault root) | 'config' (path relative to .obsidian)
    mediaType: "image",   // 'image' | 'gif' | 'video'
    ...DEFAULT_WALLPAPER_STYLE,
    ...overrides,
  };
}

export const DEFAULT_SETTINGS = {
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
