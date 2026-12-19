// src/constants.ts
import type {
  BetterBackgroundSettings,
  ContextRulesSettings,
  FolderWallpaperRule,
  NoteWallpaperRule,
  WallpaperSlot,
  WallpaperStyle,
} from "./types";

export const ALLOWED_IMAGE_EXTENSIONS: readonly string[] = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "avif",
  "bmp",
  "svg",
];
export const ALLOWED_GIF_EXTENSIONS: readonly string[] = ["gif"];
export const ALLOWED_VIDEO_EXTENSIONS: readonly string[] = ["mp4", "webm", "mov", "ogg"];
export const ALL_ALLOWED_EXTENSIONS: readonly string[] = [
  ...ALLOWED_IMAGE_EXTENSIONS,
  ...ALLOWED_GIF_EXTENSIONS,
  ...ALLOWED_VIDEO_EXTENSIONS,
];

export const FILE_ACCEPT_STRING: string = ALL_ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(",");

export const WALLPAPER_INTERVALS: Record<string, string> = {
  "00:01": "Every 1 minute",
  "00:05": "Every 5 minutes",
  "00:10": "Every 10 minutes",
  "00:30": "Every 30 minutes",
  "01:00": "Every 1 hour",
  "02:00": "Every 2 hours",
  custom: "Custom interval (HH:MM)",
};

export interface DaySlotInfo {
  key: string;
  label: string;
  slotIndex: number;
}

export const DAYS_OF_WEEK: readonly DaySlotInfo[] = [
  { key: "monday", label: "Monday", slotIndex: 3 },
  { key: "tuesday", label: "Tuesday", slotIndex: 4 },
  { key: "wednesday", label: "Wednesday", slotIndex: 5 },
  { key: "thursday", label: "Thursday", slotIndex: 6 },
  { key: "friday", label: "Friday", slotIndex: 7 },
  { key: "saturday", label: "Saturday", slotIndex: 8 },
  { key: "sunday", label: "Sunday", slotIndex: 9 },
];

export const SCHEDULE_PREVIEW_OPTIONS: Record<string, string> = {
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

export const DEFAULT_WALLPAPER_STYLE: WallpaperStyle = {
  opacity: 18,
  blurRadius: 0,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blendMode: "normal",
  objectFit: "cover",
  reposition: false,
  positionPreset: "50",
  positionX: 50,
  positionY: 50,
  scale: 1,
  playbackSpeed: 1,
  overlayZIndex: 5,
};

export function createWallpaperSlot(
  index: number,
  overrides: Partial<WallpaperSlot> = {}
): WallpaperSlot {
  return {
    index,
    path: "",
    sourceType: "vault",
    mediaType: "image",
    ...DEFAULT_WALLPAPER_STYLE,
    ...overrides,
  };
}

export const DEFAULT_CONTEXT_RULES: ContextRulesSettings = {
  enableNoteRules: false,
  noteRules: [],
  enableFrontmatter: false,
  frontmatterProperty: "background",
  enableFolderRules: false,
  folderRules: [],
};

export function createNoteWallpaperRule(
  overrides: Partial<NoteWallpaperRule> = {}
): NoteWallpaperRule {
  const id =
    overrides.id ??
    `note-rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    notePath: "",
    wallpaperPath: "",
    sourceType: "vault",
    mediaType: "image",
    enabled: true,
    ...overrides,
  };
}

export function createFolderWallpaperRule(
  overrides: Partial<FolderWallpaperRule> = {}
): FolderWallpaperRule {
  const id =
    overrides.id ??
    `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    folderPath: "",
    includeSubfolders: true,
    wallpaperPath: "",
    sourceType: "vault",
    mediaType: "image",
    enabled: true,
    ...overrides,
  };
}

export const DEFAULT_SETTINGS: BetterBackgroundSettings = {
  version: "1.1.0",
  enabled: true,
  showRibbonIcon: true,
  renderMode: "behind-content",
  readabilityMode: "text-halo",
  glassCardOpacity: 65,
  glassCardBlur: 6,
  solidEmbeddedMedia: true,
  embedOpacity: 68,
  translucentSidebars: false,
  sidebarOpacity: 35,
  sidebarBlur: 6,
  translucentSettingsModal: true,
  customBaseColor: "",
  modalStyle: {
    effect: "blur+dim",
    blurRadius: 6,
    dimOpacity: 0.45,
    dimColor: "black",
    disableModalBg: false,
  },
  customTransparentVars: [],
  keepOriginalQuality: true,
  maxImportWidth: 1920,
  sizeLimitMb: 0,
  transitionDurationMs: 700,
  pauseVideoWhenHidden: true,
  mobileBackgroundWidth: "100vw",
  mobileBackgroundHeight: "100vh",
  useGlobalStyle: true,
  globalStyle: { ...DEFAULT_WALLPAPER_STYLE },
  scheduleMode: "auto-rotate",
  previewSlot: "off",
  autoRotate: {
    sourceMode: "vault-folder",
    vaultFolderPath: "Assets/Backgrounds",
    includeSubfolders: false,
    shuffle: true,
    changeOnNoteOpen: false,
    intervalCheckTime: "00:30",
    isCustomInterval: false,
    currentIndex: 0,
  },
  dayNight: {
    dayStartTime: "08:00",
    nightStartTime: "20:00",
    intervalCheckTime: "00:10",
  },
  slots: Array.from({ length: 10 }, (_, i) => createWallpaperSlot(i)),
  currentWallpaper: createWallpaperSlot(0),
  history: [],
  contextRules: {
    ...DEFAULT_CONTEXT_RULES,
    noteRules: [],
    folderRules: [],
  },
};
