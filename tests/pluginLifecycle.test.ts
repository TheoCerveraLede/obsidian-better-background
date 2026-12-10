import test from "node:test";
import assert from "node:assert/strict";
import { TFile, type App, type PluginManifest } from "obsidian";
import BetterLiveBackgroundPlugin from "../src/main";
import { DEFAULT_SETTINGS, createWallpaperSlot } from "../src/constants";
import type { BetterBackgroundSettings } from "../src/types";
import {
  FakeImageElement,
  FakeVideoElement,
  FakeWindow,
  flushMicrotasks,
  installGlobalDom,
} from "./helpers/fakeDom";

interface TestAppHarness {
  app: App;
  triggerLayoutReady(): void;
  triggerEvent(name: string, ...args: unknown[]): void;
  addVaultFile(path: string, resourceUrl: string): void;
}

function createTestApp(win: FakeWindow): TestAppHarness {
  const files = new Map<string, { file: TFile; url: string }>();
  const eventHandlers = new Map<string, Array<(...args: unknown[]) => void>>();
  let layoutReadyCb: (() => void) | null = null;

  const app: App = {
    vault: {
      configDir: ".obsidian",
      getAbstractFileByPath(path: string) {
        return files.get(path)?.file ?? null;
      },
      getResourcePath(file: TFile) {
        return files.get(file.path)?.url ?? `app://local/${file.path}`;
      },
      adapter: {
        async exists(path: string) {
          return files.has(path);
        },
        getResourcePath(path: string) {
          return files.get(path)?.url ?? `app://local/${path}`;
        },
        async list() {
          return { files: Array.from(files.keys()), folders: [] };
        },
        async mkdir() {},
        async writeBinary() {},
      },
    },
    workspace: {
      onLayoutReady(cb: () => void) {
        layoutReadyCb = cb;
      },
      iterateAllLeaves(cb) {
        cb({
          view: {
            containerEl: {
              ownerDocument: win.document as unknown as Document,
            },
          },
        });
      },
      on(event: string, cb: (...args: unknown[]) => void) {
        const list = eventHandlers.get(event) ?? [];
        list.push(cb);
        eventHandlers.set(event, list);
        return {
          unload: () => {
            const idx = list.indexOf(cb);
            if (idx !== -1) list.splice(idx, 1);
          },
        };
      },
    },
  };

  return {
    app,
    triggerLayoutReady() {
      layoutReadyCb?.();
    },
    triggerEvent(name: string, ...args: unknown[]) {
      for (const cb of eventHandlers.get(name) ?? []) {
        cb(...args);
      }
    },
    addVaultFile(path: string, resourceUrl: string) {
      const f = new TFile();
      f.path = path;
      f.name = path.slice(path.lastIndexOf("/") + 1);
      files.set(path, { file: f, url: resourceUrl });
    },
  };
}

function makeAutoRotateSettings(
  overrides: Partial<BetterBackgroundSettings> = {}
): BetterBackgroundSettings {
  const base = structuredClone(DEFAULT_SETTINGS);
  base.scheduleMode = "auto-rotate";
  base.transitionDurationMs = 700;
  base.autoRotate.sourceMode = "imported-list";
  base.autoRotate.shuffle = false;
  base.autoRotate.intervalCheckTime = "00:30";
  base.autoRotate.currentIndex = 0;
  base.slots[10] = createWallpaperSlot(10, { path: "wallpapers/wp1.jpg", mediaType: "image" });
  base.slots[11] = createWallpaperSlot(11, { path: "wallpapers/wp2.jpg", mediaType: "image" });
  base.slots[12] = createWallpaperSlot(12, { path: "wallpapers/wp3.jpg", mediaType: "image" });
  base.currentWallpaper = { ...base.slots[10] };
  return { ...base, ...overrides };
}

function settlePendingImages(win: FakeWindow): void {
  const imgs = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
  for (const img of imgs) {
    if (!img.complete) {
      img.simulateLoad();
    }
  }
}

function settlePendingVideos(win: FakeWindow): void {
  const vids = win.document.querySelectorAll<FakeVideoElement>("video.better-bg-media");
  for (const vid of vids) {
    if (vid.videoWidth === 0) {
      vid.simulateLoadedMetadata();
    }
  }
}

test("pluginLifecycle: long idle auto-rotate defers timer ticks and renders cleanly on return", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("wallpapers/wp1.jpg", "app://wp1.jpg");
    harness.addVaultFile("wallpapers/wp2.jpg", "app://wp2.jpg");
    harness.addVaultFile("wallpapers/wp3.jpg", "app://wp3.jpg");

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(
      makeAutoRotateSettings()
    );

    await plugin.onload();
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    assert.equal(
      win.document.querySelectorAll(".better-bg-media")[0]?.dataset.srcUrl,
      "app://wp1.jpg"
    );

    // Hide Obsidian for 2.5 hours (5 ticks of 30 minutes)
    win.document.hidden = true;
    win.document.dispatchEvent("visibilitychange");

    await win.advanceTime(5 * 30 * 60 * 1000);

    // While hidden: no crossfade churn happened, and step was deferred cleanly
    assert.equal(plugin.pendingScheduleStep, "next");
    const duringIdle = win.document.querySelectorAll(".better-bg-media");
    assert.equal(duringIdle.length, 1);
    assert.equal(duringIdle[0]?.dataset.srcUrl, "app://wp1.jpg");

    // User returns to Obsidian
    win.document.hidden = false;
    win.document.dispatchEvent("visibilitychange");
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(3000);

    assert.equal(plugin.pendingScheduleStep, null);
    const afterReturn = win.document.querySelectorAll(".better-bg-media");
    assert.equal(afterReturn.length, 1);
    assert.equal(afterReturn[0]?.dataset.srcUrl, "app://wp2.jpg");
    assert.equal(afterReturn[0]?.classList.contains("better-bg-media-visible"), true);
    assert.equal(afterReturn[0]?.classList.contains("better-bg-media-hidden"), false);

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: long idle day-night defers check and switches cleanly when visible", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("day.jpg", "app://day.jpg");
    harness.addVaultFile("night.jpg", "app://night.jpg");

    const settings = makeAutoRotateSettings({ scheduleMode: "day-night" });
    settings.dayNight.intervalCheckTime = "00:10";
    settings.slots[1] = createWallpaperSlot(1, { path: "day.jpg", mediaType: "image" });
    settings.slots[2] = createWallpaperSlot(2, { path: "night.jpg", mediaType: "image" });
    settings.currentWallpaper = { ...settings.slots[1] };

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    win.document.hidden = true;
    await win.advanceTime(25 * 60 * 1000);
    assert.equal(plugin.pendingScheduleStep, "current");

    win.document.hidden = false;
    win.document.dispatchEvent("visibilitychange");
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(2000);

    assert.equal(plugin.pendingScheduleStep, null);
    const medias = win.document.querySelectorAll(".better-bg-media");
    assert.equal(medias.length, 1);
    assert.equal(medias[0]?.classList.contains("better-bg-media-visible"), true);

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: visibility/focus recovers emptied container or hidden media", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("wallpapers/wp1.jpg", "app://wp1.jpg");

    const settings = makeAutoRotateSettings({ scheduleMode: "static" });
    settings.slots[0] = createWallpaperSlot(0, { path: "wallpapers/wp1.jpg", mediaType: "image" });
    settings.currentWallpaper = { ...settings.slots[0] };

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    // Simulate container emptied while away
    const container = win.document.getElementById("better-bg-container");
    assert.ok(container);
    for (const child of Array.from(container.children)) {
      child.remove();
    }
    assert.equal(container.children.length, 0);

    win.dispatchEvent("focus");
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1500);

    const recovered = win.document.querySelectorAll(".better-bg-media");
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0]?.dataset.srcUrl, "app://wp1.jpg");
    assert.equal(recovered[0]?.classList.contains("better-bg-media-visible"), true);

    // Also test recovery when media got stuck with better-bg-media-hidden
    recovered[0]?.classList.remove("better-bg-media-visible");
    recovered[0]?.classList.add("better-bg-media-hidden");

    win.document.dispatchEvent("visibilitychange");
    await flushMicrotasks();
    assert.equal(recovered[0]?.classList.contains("better-bg-media-visible"), true);
    assert.equal(recovered[0]?.classList.contains("better-bg-media-hidden"), false);

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: video pauseVideoWhenHidden pauses all videos and resumes latest video", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("bg1.mp4", "app://bg1.mp4");
    harness.addVaultFile("bg2.mp4", "app://bg2.mp4");

    const settings = makeAutoRotateSettings({
      scheduleMode: "static",
      pauseVideoWhenHidden: true,
      transitionDurationMs: 700,
    });
    settings.slots[0] = createWallpaperSlot(0, { path: "bg1.mp4", mediaType: "video" });
    settings.currentWallpaper = { ...settings.slots[0] };

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingVideos(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    // Put an older fading-out video + current video inside container to verify :last-of-type resume
    const container = win.document.getElementById("better-bg-container");
    assert.ok(container);
    const oldVid = container.querySelector<FakeVideoElement>("video.better-bg-media");
    assert.ok(oldVid);
    assert.equal(oldVid.paused, false);

    const newVid = new FakeVideoElement(win.document);
    newVid.className = "better-bg-media better-bg-media-visible";
    newVid.dataset.srcUrl = "app://bg2.mp4";
    newVid.videoWidth = 1920;
    newVid.paused = false;
    container.appendChild(newVid);

    win.document.hidden = true;
    win.document.dispatchEvent("visibilitychange");
    assert.equal(oldVid.paused, true);
    assert.equal(newVid.paused, true);

    win.document.hidden = false;
    win.document.dispatchEvent("visibilitychange");
    assert.equal(newVid.paused, false);
    assert.equal(oldVid.paused, true);

    // When pauseVideoWhenHidden is false, hiding should NOT pause the video
    plugin.settings.pauseVideoWhenHidden = false;
    win.document.hidden = true;
    win.document.dispatchEvent("visibilitychange");
    assert.equal(newVid.paused, false);

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: commands, file-open rotation, and onunload cleanup remain intact", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("wallpapers/wp1.jpg", "app://wp1.jpg");
    harness.addVaultFile("wallpapers/wp2.jpg", "app://wp2.jpg");
    harness.addVaultFile("wallpapers/wp3.jpg", "app://wp3.jpg");

    const settings = makeAutoRotateSettings({
      readabilityMode: "text-halo",
    });
    settings.autoRotate.changeOnNoteOpen = true;

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    // Next command
    const stepNext = plugin.stepWallpaper("next");
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await stepNext;
    await win.advanceTime(1000);
    assert.equal(plugin.settings.currentWallpaper.path, "wallpapers/wp2.jpg");

    // Previous command
    const stepPrev = plugin.stepWallpaper("prev");
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await stepPrev;
    await win.advanceTime(1000);
    assert.equal(plugin.settings.currentWallpaper.path, "wallpapers/wp1.jpg");

    // file-open with changeOnNoteOpen
    harness.triggerEvent("file-open", { path: "notes/test.md" });
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);
    assert.equal(plugin.settings.currentWallpaper.path, "wallpapers/wp2.jpg");

    // cycle-readability-mode command
    const commands = (plugin as unknown as { commands: Map<string, { callback?: () => void }> })
      .commands;
    commands.get("cycle-readability-mode")?.callback?.();
    assert.equal(plugin.settings.readabilityMode, "glass-card");
    assert.equal(win.document.body.classList.contains("better-bg-readability-glass"), true);

    // toggle-wallpaper command
    commands.get("toggle-wallpaper")?.callback?.();
    await flushMicrotasks();
    assert.equal(plugin.settings.enabled, false);
    assert.equal(
      win.document.getElementById("better-bg-container")?.classList.contains("better-bg-hidden"),
      true
    );

    // onunload removes DOM and stops timer
    plugin.onunload();
    assert.equal(plugin.scheduleTimerId, null);
    assert.equal(plugin.pendingScheduleStep, null);
    assert.equal(win.document.getElementById("better-bg-container"), null);
  } finally {
    restore();
  }
});
