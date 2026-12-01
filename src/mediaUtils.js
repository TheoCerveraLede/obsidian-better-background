// src/mediaUtils.js
import { Notice, TFile, TFolder, normalizePath } from "obsidian";
import {
  ALL_ALLOWED_EXTENSIONS,
  ALLOWED_GIF_EXTENSIONS,
  ALLOWED_VIDEO_EXTENSIONS,
  FILE_ACCEPT_STRING,
} from "./constants.js";

export function getExtension(filename) {
  if (!filename) return "";
  const idx = filename.lastIndexOf(".");
  return idx !== -1 ? filename.slice(idx + 1).toLowerCase() : "";
}

export function getBasename(filepath) {
  if (!filepath) return "";
  const normalized = filepath.replace(/\\/g, "/");
  return normalized.slice(normalized.lastIndexOf("/") + 1);
}

export function detectMediaType(filename) {
  const ext = getExtension(filename);
  if (ALLOWED_VIDEO_EXTENSIONS.includes(ext)) return "video";
  if (ALLOWED_GIF_EXTENSIONS.includes(ext)) return "gif";
  return "image";
}

export function isSupportedMediaPath(filepath) {
  const ext = getExtension(filepath);
  return ALL_ALLOWED_EXTENSIONS.includes(ext);
}

export function validateExternalFile(file, sizeLimitMb = 0) {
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
export async function listVaultFolderMedia(app, rawFolderPath, includeSubfolders = false) {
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
export async function resolveSlotResourceUrl(app, slot) {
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

export async function checkSlotExists(app, slot) {
  const url = await resolveSlotResourceUrl(app, slot);
  return url !== null;
}

/**
 * Resizes an image ONLY when keepOriginalQuality is false AND image exceeds maxWidth.
 * Preserves RGBA alpha transparency by exporting WebP/PNG instead of forcing opaque JPEG!
 */
export async function processImageArrayBuffer(file, { keepOriginalQuality, maxWidth = 1920 }) {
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

export async function ensureDirRecursive(adapter, dirPath) {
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

export async function importExternalFileToPlugin(plugin, file, subfolder = "imported") {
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

export function pickSingleExternalFile(doc) {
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

export function pickExternalFolderFiles(doc) {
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

export function recordHistory(historyList, entry, maxEntries = 10) {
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
