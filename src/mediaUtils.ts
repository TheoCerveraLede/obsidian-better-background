// src/mediaUtils.ts
import { App, DataAdapter, Notice, TFile, TFolder, normalizePath } from "obsidian";
import {
  ALL_ALLOWED_EXTENSIONS,
  ALLOWED_GIF_EXTENSIONS,
  ALLOWED_VIDEO_EXTENSIONS,
  FILE_ACCEPT_STRING,
} from "./constants";
import type {
  BetterBackgroundSettings,
  HistoryEntry,
  ImportedMediaResult,
  MediaType,
  SourceType,
  VaultMediaItem,
  WallpaperSlot,
} from "./types";

export interface PluginFileContext {
  app: App;
  manifest: { id: string };
  settings: BetterBackgroundSettings;
}

export function getExtension(filename: string | undefined | null): string {
  if (!filename) return "";
  const idx = filename.lastIndexOf(".");
  return idx !== -1 ? filename.slice(idx + 1).toLowerCase() : "";
}

export function getBasename(filepath: string | undefined | null): string {
  if (!filepath) return "";
  const normalized = filepath.replace(/\\/g, "/");
  return normalized.slice(normalized.lastIndexOf("/") + 1);
}

export function detectMediaType(filename: string | undefined | null): MediaType {
  const ext = getExtension(filename);
  if (ALLOWED_VIDEO_EXTENSIONS.includes(ext)) return "video";
  if (ALLOWED_GIF_EXTENSIONS.includes(ext)) return "gif";
  return "image";
}

export function isSupportedMediaPath(filepath: string): boolean {
  const ext = getExtension(filepath);
  return ALL_ALLOWED_EXTENSIONS.includes(ext);
}

export function validateExternalFile(file: File, sizeLimitMb = 0): boolean {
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

export async function listVaultFolderMedia(
  app: App,
  rawFolderPath: string,
  includeSubfolders = false
): Promise<VaultMediaItem[]> {
  const trimmed = (rawFolderPath || "").trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return [];

  const folderPath = normalizePath(trimmed);
  const results: VaultMediaItem[] = [];

  const abstract = app.vault.getAbstractFileByPath(folderPath);
  if (abstract && abstract instanceof TFolder) {
    const collectFromTFolder = (tfolder: TFolder): void => {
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
    const exists = await app.vault.adapter.exists(folderPath).catch(() => false);
    if (!exists) return [];

    const collectFromAdapter = async (dir: string): Promise<void> => {
      const listed = await app.vault.adapter.list(dir).catch(() => null);
      if (!listed) return;
      for (const filePath of listed.files ?? []) {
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

export async function resolveSlotResourceUrl(
  app: App,
  slot: Pick<WallpaperSlot, "path" | "sourceType"> | null | undefined
): Promise<string | null> {
  if (!slot || !slot.path || !slot.path.trim()) return null;

  const cleanPath = normalizePath(slot.path.trim());

  if (slot.sourceType === "config") {
    const fullConfigPath = normalizePath(`${app.vault.configDir}/${cleanPath}`);
    const exists = await app.vault.adapter.exists(fullConfigPath).catch(() => false);
    if (!exists) return null;
    return app.vault.adapter.getResourcePath(fullConfigPath);
  }

  const abstract = app.vault.getAbstractFileByPath(cleanPath);
  if (abstract && abstract instanceof TFile) {
    return app.vault.getResourcePath(abstract);
  }

  const existsOnAdapter = await app.vault.adapter.exists(cleanPath).catch(() => false);
  if (existsOnAdapter) {
    return app.vault.adapter.getResourcePath(cleanPath);
  }

  const altConfigPath = normalizePath(`${app.vault.configDir}/${cleanPath}`);
  if (await app.vault.adapter.exists(altConfigPath).catch(() => false)) {
    return app.vault.adapter.getResourcePath(altConfigPath);
  }

  return null;
}

export async function checkSlotExists(
  app: App,
  slot: Pick<WallpaperSlot, "path" | "sourceType"> | null | undefined
): Promise<boolean> {
  const url = await resolveSlotResourceUrl(app, slot);
  return url !== null;
}

export async function processImageArrayBuffer(
  file: File,
  options: { keepOriginalQuality: boolean; maxWidth?: number }
): Promise<{ buffer: ArrayBuffer; extOverride: string | null }> {
  const maxWidth = options.maxWidth ?? 1920;
  if (
    options.keepOriginalQuality ||
    !file.type.startsWith("image/") ||
    file.type === "image/gif" ||
    file.type === "image/svg+xml"
  ) {
    return { buffer: await file.arrayBuffer(), extOverride: null };
  }

  try {
    const bitmap = await createImageBitmap(file);
    if (bitmap.width <= maxWidth) {
      bitmap.close();
      return { buffer: await file.arrayBuffer(), extOverride: null };
    }

    const targetWidth = maxWidth;
    const targetHeight = Math.round((bitmap.height / bitmap.width) * targetWidth);
    const canvas = new OffscreenCanvas(targetWidth, targetHeight);
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) {
      bitmap.close();
      return { buffer: await file.arrayBuffer(), extOverride: null };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();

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

export async function ensureDirRecursive(
  adapter: DataAdapter,
  dirPath: string
): Promise<void> {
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

export async function importExternalFileToPlugin(
  plugin: PluginFileContext,
  file: File,
  subfolder = "imported"
): Promise<ImportedMediaResult | null> {
  const { keepOriginalQuality, maxImportWidth, sizeLimitMb } = plugin.settings;
  if (!validateExternalFile(file, sizeLimitMb)) return null;

  const { buffer, extOverride } = await processImageArrayBuffer(file, {
    keepOriginalQuality,
    maxWidth: maxImportWidth || 1920,
  });

  let safeName = file.name.replace(/[^\w.\-() ]+/g, "_");
  if (extOverride) {
    const dot = safeName.lastIndexOf(".");
    safeName =
      dot !== -1 ? `${safeName.slice(0, dot)}.${extOverride}` : `${safeName}.${extOverride}`;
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

export function pickSingleExternalFile(doc: Document): Promise<File | null> {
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

export function pickExternalFolderFiles(doc: Document): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = doc.createElement("input");
    input.type = "file";
    input.accept = FILE_ACCEPT_STRING;
    input.multiple = true;
    input.webkitdirectory = true;
    input.addEventListener(
      "change",
      () => resolve(Array.from(input.files ?? [])),
      { once: true }
    );
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

export function recordHistory(
  historyList: HistoryEntry[],
  entry: {
    path: string;
    sourceType?: SourceType;
    mediaType?: MediaType;
    fileName?: string;
  },
  maxEntries = 10
): HistoryEntry[] {
  if (!entry || !entry.path) return historyList ?? [];
  const sourceType: SourceType = entry.sourceType ?? "vault";
  const filtered = (historyList ?? []).filter(
    (item) => !(item.path === entry.path && item.sourceType === sourceType)
  );
  return [
    {
      path: entry.path,
      sourceType,
      mediaType: entry.mediaType ?? detectMediaType(entry.path),
      fileName: entry.fileName ?? getBasename(entry.path),
    },
    ...filtered,
  ].slice(0, maxEntries);
}
