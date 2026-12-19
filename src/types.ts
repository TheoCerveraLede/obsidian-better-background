// src/types.ts

export type MediaType = "image" | "gif" | "video";
export type SourceType = "vault" | "config";
export type RenderMode = "behind-content" | "overlay";
export type ReadabilityMode = "none" | "text-halo" | "glass-card" | "soft-tint";
export type ScheduleMode = "static" | "auto-rotate" | "day-night" | "weekly";
export type AutoRotateSourceMode = "vault-folder" | "imported-list";
export type BlendMode = "normal" | "lighten" | "screen" | "soft-light";
export type ObjectFitMode = "cover" | "contain" | "fill" | "none";
export type ModalEffect = "none" | "blur" | "dim" | "blur+dim";
export type StepMode = "current" | "next" | "prev" | "random";

export interface WallpaperStyle {
  opacity: number;
  blurRadius: number;
  brightness: number;
  contrast: number;
  saturation: number;
  blendMode: BlendMode;
  objectFit: ObjectFitMode;
  reposition: boolean;
  positionPreset: string;
  positionX: number;
  positionY: number;
  scale: number;
  playbackSpeed: number;
  overlayZIndex: number;
}

export interface WallpaperSlot extends WallpaperStyle {
  index: number;
  path: string;
  sourceType: SourceType;
  mediaType: MediaType;
}

export interface ModalStyleSettings {
  effect: ModalEffect;
  blurRadius: number;
  dimOpacity: number;
  dimColor: "black" | "white";
  disableModalBg: boolean;
}

export interface CustomVarEntry {
  attribute: string;
}

export interface NoteWallpaperRule {
  id: string;
  notePath: string;
  wallpaperPath: string;
  sourceType: SourceType;
  mediaType: MediaType;
  enabled: boolean;
  opacity?: number;
}

export interface FolderWallpaperRule {
  id: string;
  folderPath: string;
  includeSubfolders: boolean;
  wallpaperPath: string;
  sourceType: SourceType;
  mediaType: MediaType;
  enabled: boolean;
  opacity?: number;
}

export interface ContextRulesSettings {
  enableNoteRules: boolean;
  noteRules: NoteWallpaperRule[];
  enableFrontmatter: boolean;
  frontmatterProperty: string;
  enableFolderRules: boolean;
  folderRules: FolderWallpaperRule[];
}

export interface AutoRotateSettings {
  sourceMode: AutoRotateSourceMode;
  vaultFolderPath: string;
  includeSubfolders: boolean;
  shuffle: boolean;
  changeOnNoteOpen: boolean;
  intervalCheckTime: string;
  isCustomInterval: boolean;
  currentIndex: number;
}

export interface DayNightSettings {
  dayStartTime: string;
  nightStartTime: string;
  intervalCheckTime: string;
}

export interface HistoryEntry {
  path: string;
  sourceType: SourceType;
  mediaType: MediaType;
  fileName: string;
}

export interface VaultMediaItem {
  path: string;
  sourceType: SourceType;
  mediaType: MediaType;
  name: string;
}

export interface ImportedMediaResult {
  path: string;
  sourceType: SourceType;
  mediaType: MediaType;
  fileName: string;
}

export interface BetterBackgroundSettings {
  version: string;
  enabled: boolean;
  showRibbonIcon: boolean;
  renderMode: RenderMode;
  readabilityMode: ReadabilityMode;
  glassCardOpacity: number;
  glassCardBlur: number;
  solidEmbeddedMedia: boolean;
  embedOpacity: number;
  translucentSidebars: boolean;
  sidebarOpacity: number;
  sidebarBlur: number;
  translucentSettingsModal: boolean;
  customBaseColor: string;
  modalStyle: ModalStyleSettings;
  customTransparentVars: CustomVarEntry[];
  keepOriginalQuality: boolean;
  maxImportWidth: number;
  sizeLimitMb: number;
  transitionDurationMs: number;
  pauseVideoWhenHidden: boolean;
  mobileBackgroundWidth: string;
  mobileBackgroundHeight: string;
  useGlobalStyle: boolean;
  globalStyle: WallpaperStyle;
  scheduleMode: ScheduleMode;
  previewSlot: string;
  autoRotate: AutoRotateSettings;
  dayNight: DayNightSettings;
  slots: WallpaperSlot[];
  currentWallpaper: WallpaperSlot;
  history: HistoryEntry[];
  contextRules: ContextRulesSettings;
}
