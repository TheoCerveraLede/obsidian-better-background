// src/scheduler.js
import { createWallpaperSlot } from "./constants.js";
import { listVaultFolderMedia } from "./mediaUtils.js";

const TIME_PATTERN = /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

export function isValidTimeFormat(value) {
  return typeof value === "string" && TIME_PATTERN.test(value.trim());
}

export function intervalToMs(timeStr, fallbackMinutes = 30) {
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

export function isDaytimeNow(dayStartStr = "08:00", nightStartStr = "20:00", now = new Date()) {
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

export function getWeeklySlotIndex(now = new Date()) {
  // JS getDay(): 0=Sunday, 1=Monday..6=Saturday -> map Monday=3..Sunday=9
  const jsDay = now.getDay();
  const mondayZero = (jsDay + 6) % 7;
  return 3 + mondayZero;
}

/**
 * Returns the playlist of candidate items for auto-rotate mode.
 */
export async function getAutoRotatePlaylist(plugin) {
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
export async function resolveActiveWallpaperSlot(plugin, stepMode = "current") {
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
