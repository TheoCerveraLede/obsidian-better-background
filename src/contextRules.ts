// src/contextRules.ts
import { App, TFile, normalizePath } from "obsidian";
import { createWallpaperSlot } from "./constants";
import { detectMediaType } from "./mediaUtils";
import type {
  BetterBackgroundSettings,
  FolderWallpaperRule,
  NoteWallpaperRule,
  SourceType,
  WallpaperSlot,
} from "./types";

export interface ContextWallpaperMatch {
  source: "note" | "folder";
  label: string;
  hideWallpaper: boolean;
  slot: WallpaperSlot | null;
  opacityOverride?: number;
}

export type ParsedFrontmatterWallpaper =
  | { kind: "none" }
  | { kind: "path"; linkPath: string };

export function normalizeFolderPath(raw: string): string {
  return (raw || "")
    .normalize("NFC")
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

export function getParentFolderPath(filePath: string): string {
  const normalized = normalizeFolderPath(filePath);
  const idx = normalized.lastIndexOf("/");
  return idx === -1 ? "" : normalized.slice(0, idx);
}

export function parseFrontmatterWallpaperValue(
  raw: unknown
): ParsedFrontmatterWallpaper | null {
  let candidate: unknown = raw;
  if (Array.isArray(raw)) {
    candidate = raw.find((item): item is string => typeof item === "string");
  }
  if (typeof candidate !== "string") {
    return null;
  }

  let trimmed = candidate.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (lower === "none" || lower === "off") {
    return { kind: "none" };
  }

  const wikilinkMatch = /^!?\[\[([^\]]+)\]\]$/.exec(trimmed);
  if (wikilinkMatch) {
    const rawInner = wikilinkMatch[1] ?? "";
    const withoutAlias = rawInner.split("|")[0] ?? "";
    const withoutSubpath = withoutAlias.split("#")[0] ?? "";
    const linkPath = withoutSubpath.trim();
    return linkPath ? { kind: "path", linkPath } : null;
  }

  return { kind: "path", linkPath: trimmed };
}

export function parseOptionalOpacity(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return undefined;
    return Math.round(Math.max(0, Math.min(100, raw)));
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return undefined;
    return Math.round(Math.max(0, Math.min(100, parsed)));
  }
  return undefined;
}

export function matchNoteRule(
  filePath: string,
  rules: readonly NoteWallpaperRule[]
): NoteWallpaperRule | null {
  const normFile = normalizeFolderPath(filePath);
  if (!normFile) return null;

  // Pass 1: exact normalized path match
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const wp = rule.wallpaperPath.trim();
    if (!wp) continue;
    if (normalizeFolderPath(rule.notePath) === normFile) {
      return rule;
    }
  }

  // Pass 2: fallback if rule path was entered without ".md" extension
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const wp = rule.wallpaperPath.trim();
    if (!wp) continue;
    const normRule = normalizeFolderPath(rule.notePath);
    if (!normRule) continue;
    const lastSegment = normRule.slice(normRule.lastIndexOf("/") + 1);
    if (!lastSegment.includes(".") && `${normRule}.md` === normFile) {
      return rule;
    }
  }

  return null;
}

export function matchFolderRule(
  filePath: string,
  rules: readonly FolderWallpaperRule[]
): FolderWallpaperRule | null {
  const fileDir = getParentFolderPath(filePath);
  let bestRule: FolderWallpaperRule | null = null;
  let bestLen = -1;
  let bestIsExact = false;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    const wp = rule.wallpaperPath.trim();
    if (!wp) continue;

    const ruleDir = normalizeFolderPath(rule.folderPath);
    let matches = false;
    if (ruleDir === "") {
      matches = rule.includeSubfolders || fileDir === "";
    } else if (fileDir === ruleDir) {
      matches = true;
    } else if (rule.includeSubfolders && fileDir.startsWith(`${ruleDir}/`)) {
      matches = true;
    }

    if (!matches) continue;

    const isExact = !rule.includeSubfolders;
    const ruleLen = ruleDir.length;
    if (ruleLen > bestLen || (ruleLen === bestLen && isExact && !bestIsExact)) {
      bestRule = rule;
      bestLen = ruleLen;
      bestIsExact = isExact;
    }
  }

  return bestRule;
}

export function resolveContextWallpaper(
  app: App,
  file: TFile | null,
  settings: BetterBackgroundSettings
): ContextWallpaperMatch | null {
  if (!file || settings.previewSlot !== "off") {
    return null;
  }

  const contextRules = settings.contextRules;
  if (!contextRules) {
    return null;
  }

  // Priority 1: Per-note settings rules
  if (contextRules.enableNoteRules && Array.isArray(contextRules.noteRules)) {
    const matchedNote = matchNoteRule(file.path, contextRules.noteRules);
    if (matchedNote) {
      const wp = matchedNote.wallpaperPath.trim();
      const lowerWp = wp.toLowerCase();

      if (lowerWp === "none" || lowerWp === "off") {
        return {
          source: "note",
          label: file.basename,
          hideWallpaper: true,
          slot: null,
        };
      }

      const opacityOverride = parseOptionalOpacity(matchedNote.opacity);
      const slot = createWallpaperSlot(-1, {
        ...settings.globalStyle,
        path: wp,
        sourceType: matchedNote.sourceType,
        mediaType: matchedNote.mediaType || detectMediaType(wp),
        ...(opacityOverride !== undefined ? { opacity: opacityOverride } : {}),
      });

      return {
        source: "note",
        label: file.basename,
        hideWallpaper: false,
        slot,
        ...(opacityOverride !== undefined ? { opacityOverride } : {}),
      };
    }
  }

  // Priority 2: Per-note YAML frontmatter
  if (contextRules.enableFrontmatter) {
    const frontmatter = app.metadataCache?.getFileCache(file)?.frontmatter as
      | Record<string, unknown>
      | undefined;
    const propKey = (contextRules.frontmatterProperty || "background").trim() || "background";
    const parsed = parseFrontmatterWallpaperValue(frontmatter?.[propKey]);

    if (parsed?.kind === "none") {
      return {
        source: "note",
        label: file.basename,
        hideWallpaper: true,
        slot: null,
      };
    }

    if (parsed?.kind === "path") {
      const dest = app.metadataCache?.getFirstLinkpathDest(parsed.linkPath, file.path) ?? null;
      let resolvedPath: string;
      let sourceType: SourceType;

      if (dest instanceof TFile) {
        resolvedPath = dest.path;
        sourceType = "vault";
      } else {
        const cleaned = normalizePath(parsed.linkPath.replace(/\\/g, "/"));
        resolvedPath = cleaned;
        sourceType = cleaned.startsWith("plugins/") ? "config" : "vault";
      }

      const opacityOverride = parseOptionalOpacity(frontmatter?.[`${propKey}-opacity`]);
      const slot = createWallpaperSlot(-1, {
        ...settings.globalStyle,
        path: resolvedPath,
        sourceType,
        mediaType: detectMediaType(resolvedPath),
        ...(opacityOverride !== undefined ? { opacity: opacityOverride } : {}),
      });

      return {
        source: "note",
        label: file.basename,
        hideWallpaper: false,
        slot,
        ...(opacityOverride !== undefined ? { opacityOverride } : {}),
      };
    }
  }

  // Priority 3: Per-folder rules
  if (contextRules.enableFolderRules && Array.isArray(contextRules.folderRules)) {
    const matched = matchFolderRule(file.path, contextRules.folderRules);
    if (matched) {
      const wp = matched.wallpaperPath.trim();
      const label = normalizeFolderPath(matched.folderPath) || "/";
      const lowerWp = wp.toLowerCase();

      if (lowerWp === "none" || lowerWp === "off") {
        return {
          source: "folder",
          label,
          hideWallpaper: true,
          slot: null,
        };
      }

      const opacityOverride = parseOptionalOpacity(matched.opacity);
      const slot = createWallpaperSlot(-1, {
        ...settings.globalStyle,
        path: wp,
        sourceType: matched.sourceType,
        mediaType: matched.mediaType || detectMediaType(wp),
        ...(opacityOverride !== undefined ? { opacity: opacityOverride } : {}),
      });

      return {
        source: "folder",
        label,
        hideWallpaper: false,
        slot,
        ...(opacityOverride !== undefined ? { opacityOverride } : {}),
      };
    }
  }

  return null;
}
