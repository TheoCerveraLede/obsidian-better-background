import test from "node:test";
import assert from "node:assert/strict";
import type { App } from "obsidian";
import { DEFAULT_SETTINGS, createWallpaperSlot } from "../src/constants";
import {
  getWeeklySlotIndex,
  intervalToMs,
  isDaytimeNow,
  isValidTimeFormat,
  resolveActiveWallpaperSlot,
} from "../src/scheduler";
import type { BetterBackgroundSettings } from "../src/types";

function makeSchedulerPlugin(
  overrides: Partial<BetterBackgroundSettings> = {}
): { app: App; settings: BetterBackgroundSettings } {
  return {
    app: {
      vault: {
        configDir: ".obsidian",
        getAbstractFileByPath: () => null,
        getAllLoadedFiles: () => [],
        getFiles: () => [],
        getResourcePath: () => "",
        on: () => ({ unload: () => {} }),
        adapter: {
          exists: async () => false,
          getResourcePath: () => "",
          list: async () => ({ files: [], folders: [] }),
          mkdir: async () => {},
          writeBinary: async () => {},
        },
      },
      workspace: {
        onLayoutReady: () => {},
        getActiveFile: () => null,
        iterateAllLeaves: () => {},
        on: () => ({ unload: () => {} }),
      },
      metadataCache: {
        getFileCache: () => null,
        getFirstLinkpathDest: () => null,
        on: () => ({ unload: () => {} }),
      },
      fileManager: {
        processFrontMatter: async () => {},
      },
    },
    settings: {
      ...structuredClone(DEFAULT_SETTINGS),
      ...overrides,
    },
  };
}

test("scheduler: time validation and interval conversion enforce minimums and defaults", () => {
  assert.equal(isValidTimeFormat("00:30"), true);
  assert.equal(isValidTimeFormat("23:59:59"), true);
  assert.equal(isValidTimeFormat("24:00"), false);
  assert.equal(isValidTimeFormat("bad"), false);

  assert.equal(intervalToMs("00:05"), 5 * 60 * 1000);
  assert.equal(intervalToMs("00:00:05"), 15_000);
  assert.equal(intervalToMs("invalid", 10), 10 * 60 * 1000);
});

test("scheduler: isDaytimeNow handles normal ranges and overnight wrap", () => {
  const noon = new Date(2026, 0, 1, 12, 0, 0);
  const lateNight = new Date(2026, 0, 1, 23, 0, 0);
  const earlyMorning = new Date(2026, 0, 1, 2, 0, 0);

  assert.equal(isDaytimeNow("08:00", "20:00", noon), true);
  assert.equal(isDaytimeNow("08:00", "20:00", lateNight), false);
  assert.equal(isDaytimeNow("22:00", "06:00", lateNight), true);
  assert.equal(isDaytimeNow("22:00", "06:00", earlyMorning), true);
  assert.equal(isDaytimeNow("22:00", "06:00", noon), false);
});

test("scheduler: getWeeklySlotIndex maps Monday..Sunday to slots 3..9", () => {
  // 2026-12-07 is Monday, 2026-12-13 is Sunday
  assert.equal(getWeeklySlotIndex(new Date(2026, 11, 7)), 3);
  assert.equal(getWeeklySlotIndex(new Date(2026, 11, 13)), 9);
});

test("scheduler: resolveActiveWallpaperSlot respects previewSlot, static, and sequential auto-rotate", async () => {
  const ctx = makeSchedulerPlugin({
    scheduleMode: "auto-rotate",
  });
  ctx.settings.autoRotate.sourceMode = "imported-list";
  ctx.settings.autoRotate.shuffle = false;
  ctx.settings.slots[0] = createWallpaperSlot(0, { path: "main.jpg" });
  ctx.settings.slots[1] = createWallpaperSlot(1, { path: "day.jpg" });
  ctx.settings.slots[10] = createWallpaperSlot(10, { path: "a.jpg" });
  ctx.settings.slots[11] = createWallpaperSlot(11, { path: "b.jpg" });
  ctx.settings.currentWallpaper = { ...ctx.settings.slots[10] };

  const next = await resolveActiveWallpaperSlot(ctx, "next");
  assert.equal(next.path, "b.jpg");

  ctx.settings.currentWallpaper = { ...next };
  const prev = await resolveActiveWallpaperSlot(ctx, "prev");
  assert.equal(prev.path, "a.jpg");

  // Preview overrides schedule mode
  ctx.settings.previewSlot = "1";
  const preview = await resolveActiveWallpaperSlot(ctx, "next");
  assert.equal(preview.path, "day.jpg");
});
