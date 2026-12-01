// src/scheduler.ts
import type { App } from "obsidian";
import { createWallpaperSlot } from "./constants";
import { listVaultFolderMedia } from "./mediaUtils";
import type { BetterBackgroundSettings, StepMode, WallpaperSlot } from "./types";

const TIME_PATTERN = /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

export interface SchedulerContext {
  app: App;
  settings: BetterBackgroundSettings;
}

export function isValidTimeFormat(value: string): boolean {
  return typeof value === "string" && TIME_PATTERN.test(value.trim());
}

export function intervalToMs(timeStr: string, fallbackMinutes = 30): number {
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

export function isDaytimeNow(
  dayStartStr = "08:00",
  nightStartStr = "20:00",
  now: Date = new Date()
): boolean {
  const [dH = 8, dM = 0] = (isValidTimeFormat(dayStartStr) ? dayStartStr : "08:00")
    .split(":")
    .map(Number);
  const [nH = 20, nM = 0] = (isValidTimeFormat(nightStartStr) ? nightStartStr : "20:00")
    .split(":")
    .map(Number);

  const curMinutes = now.getHours() * 60 + now.getMinutes();
  const dayMinutes = dH * 60 + dM;
  const nightMinutes = nH * 60 + nM;

  if (dayMinutes < nightMinutes) {
    return curMinutes >= dayMinutes && curMinutes < nightMinutes;
  }
  return curMinutes >= dayMinutes || curMinutes < nightMinutes;
}

export function getWeeklySlotIndex(now: Date = new Date()): number {
  const jsDay = now.getDay();
  const mondayZero = (jsDay + 6) % 7;
  return 3 + mondayZero;
}

export async function getAutoRotatePlaylist(
  plugin: SchedulerContext
): Promise<WallpaperSlot[]> {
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

  return (slots ?? []).slice(10).filter((s) => Boolean(s && s.path && s.path.trim() !== ""));
}

export async function resolveActiveWallpaperSlot(
  plugin: SchedulerContext,
  stepMode: StepMode = "current"
): Promise<WallpaperSlot> {
  const { settings } = plugin;

  if (settings.previewSlot && settings.previewSlot !== "off") {
    const previewIdx = Number.parseInt(settings.previewSlot, 10);
    const previewSlot = settings.slots[previewIdx];
    if (!Number.isNaN(previewIdx) && previewSlot) {
      return previewSlot;
    }
  }

  if (settings.scheduleMode === "day-night") {
    const dayActive = isDaytimeNow(
      settings.dayNight.dayStartTime,
      settings.dayNight.nightStartTime
    );
    const primary = settings.slots[dayActive ? 1 : 2];
    const fallback = settings.slots[dayActive ? 2 : 1];
    if (primary?.path) return primary;
    if (fallback?.path) return fallback;
    return settings.slots[0] ?? settings.currentWallpaper;
  }

  if (settings.scheduleMode === "weekly") {
    const slotIdx = getWeeklySlotIndex();
    const daySlot = settings.slots[slotIdx];
    if (daySlot?.path) return daySlot;
    return settings.slots[0] ?? settings.currentWallpaper;
  }

  if (settings.scheduleMode === "auto-rotate") {
    const playlist = await getAutoRotatePlaylist(plugin);
    if (playlist.length === 0) {
      return settings.slots[0] ?? settings.currentWallpaper;
    }

    let idx = settings.autoRotate.currentIndex ?? 0;
    if (idx < 0 || idx >= playlist.length) {
      idx = 0;
    }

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
    if (!chosen) {
      return settings.slots[0] ?? settings.currentWallpaper;
    }

    if (settings.autoRotate.sourceMode === "imported-list") {
      return chosen;
    }
    return {
      ...chosen,
      ...settings.globalStyle,
    };
  }

  return settings.slots[0] ?? settings.currentWallpaper;
}
