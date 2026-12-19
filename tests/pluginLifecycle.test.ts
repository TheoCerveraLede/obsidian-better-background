import test from "node:test";
import assert from "node:assert/strict";
import { TFile, TFolder, type App, type PluginManifest } from "obsidian";
import BetterLiveBackgroundPlugin from "../src/main";
import {
  DEFAULT_SETTINGS,
  createFolderWallpaperRule,
  createNoteWallpaperRule,
  createWallpaperSlot,
} from "../src/constants";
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
  addVaultFile(path: string, resourceUrl: string): TFile;
  setActiveFile(file: TFile | null): void;
  setFrontmatter(path: string, fm: Record<string, unknown> | null): void;
  triggerMetadataChanged(file: TFile): void;
  triggerVaultRename(file: TFile, oldPath: string): void;
}

function createTestApp(win: FakeWindow): TestAppHarness {
  const files = new Map<string, { file: TFile; url: string }>();
  const frontmatters = new Map<string, Record<string, unknown>>();
  const eventHandlers = new Map<string, Array<(...args: unknown[]) => void>>();
  const vaultHandlers = new Map<string, Array<(...args: unknown[]) => void>>();
  const metaHandlers = new Map<string, Array<(...args: unknown[]) => void>>();
  let activeFile: TFile | null = null;
  let layoutReadyCb: (() => void) | null = null;

  const makeTFile = (path: string): TFile => {
    const f = new TFile();
    f.path = path;
    f.name = path.slice(path.lastIndexOf("/") + 1);
    const dot = f.name.lastIndexOf(".");
    f.basename = dot !== -1 ? f.name.slice(0, dot) : f.name;
    f.extension = dot !== -1 ? f.name.slice(dot + 1) : "";
    return f;
  };

  const makeRegistrar = (map: Map<string, Array<(...args: unknown[]) => void>>) => {
    return (event: string, cb: (...args: unknown[]) => void) => {
      const list = map.get(event) ?? [];
      list.push(cb);
      map.set(event, list);
      return {
        unload: () => {
          const idx = list.indexOf(cb);
          if (idx !== -1) list.splice(idx, 1);
        },
      };
    };
  };

  const app: App = {
    vault: {
      configDir: ".obsidian",
      getAbstractFileByPath(path: string) {
        return files.get(path)?.file ?? null;
      },
      getAllLoadedFiles() {
        return Array.from(files.values()).map((e) => e.file);
      },
      getFiles() {
        return Array.from(files.values()).map((e) => e.file);
      },
      getResourcePath(file: TFile) {
        return files.get(file.path)?.url ?? `app://local/${file.path}`;
      },
      on: makeRegistrar(vaultHandlers),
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
      getActiveFile() {
        return activeFile;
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
      on: makeRegistrar(eventHandlers),
    },
    metadataCache: {
      getFileCache(file: TFile) {
        const fm = frontmatters.get(file.path);
        return fm ? { frontmatter: fm } : null;
      },
      getFirstLinkpathDest(linkpath: string) {
        for (const [p, entry] of files.entries()) {
          if (p === linkpath || entry.file.name === linkpath) {
            return entry.file;
          }
        }
        return null;
      },
      on: makeRegistrar(metaHandlers),
    },
    fileManager: {
      async processFrontMatter(file: TFile, fn: (frontmatter: Record<string, unknown>) => void) {
        const existing = frontmatters.get(file.path) ?? {};
        fn(existing);
        frontmatters.set(file.path, existing);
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
      const f = makeTFile(path);
      files.set(path, { file: f, url: resourceUrl });
      return f;
    },
    setActiveFile(file: TFile | null) {
      activeFile = file;
    },
    setFrontmatter(path: string, fm: Record<string, unknown> | null) {
      if (fm === null) frontmatters.delete(path);
      else frontmatters.set(path, fm);
    },
    triggerMetadataChanged(file: TFile) {
      for (const cb of metaHandlers.get("changed") ?? []) {
        cb(file);
      }
    },
    triggerVaultRename(file: TFile, oldPath: string) {
      for (const cb of vaultHandlers.get("rename") ?? []) {
        cb(file, oldPath);
      }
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
    const openNote = harness.addVaultFile("notes/test.md", "app://test.md");
    harness.setActiveFile(openNote);
    harness.triggerEvent("file-open", openNote);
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

test("pluginLifecycle: folder rules, frontmatter overrides, live metadata changes, hide mode, and rotation coexistence", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("wallpapers/wp1.jpg", "app://wp1.jpg");
    harness.addVaultFile("wallpapers/wp2.jpg", "app://wp2.jpg");
    harness.addVaultFile("wallpapers/redes.jpg", "app://redes.jpg");
    harness.addVaultFile("wallpapers/clase1.jpg", "app://clase1.jpg");

    const normalNote = harness.addVaultFile("General/Home.md", "app://home.md");
    const mathNote = harness.addVaultFile("Study/Math/Lesson 1.md", "app://lesson1.md");

    const settings = makeAutoRotateSettings();
    settings.contextRules.enableFrontmatter = true;
    settings.contextRules.enableFolderRules = true;
    settings.contextRules.folderRules = [
      createFolderWallpaperRule({
        folderPath: "Study/Math",
        wallpaperPath: "wallpapers/redes.jpg",
        opacity: 40,
      }),
    ];

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.setActiveFile(normalNote);
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://wp1.jpg"
    );

    // 1. Open note inside Study/Math -> folder wallpaper applies, global stays wp1
    harness.setActiveFile(mathNote);
    harness.triggerEvent("file-open", mathNote);
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://redes.jpg"
    );
    assert.equal(plugin.settings.currentWallpaper.path, "wallpapers/wp1.jpg");

    // 2. Edit frontmatter live -> metadataCache "changed" applies note override
    harness.setFrontmatter(mathNote.path, { background: "wallpapers/clase1.jpg" });
    harness.triggerMetadataChanged(mathNote);
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://clase1.jpg"
    );

    // 3. Scheduled auto-rotate tick updates global currentWallpaper WITHOUT clobbering active override
    await win.advanceTime(30 * 60 * 1000);
    await flushMicrotasks();
    assert.equal(plugin.settings.currentWallpaper.path, "wallpapers/wp2.jpg");
    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://clase1.jpg"
    );

    // 4. Frontmatter "none" hides wallpaper cleanly and recoverWindowIfNeeded does NOT re-show it
    harness.setFrontmatter(mathNote.path, { background: "none" });
    harness.triggerMetadataChanged(mathNote);
    await flushMicrotasks();
    assert.equal(plugin.settings.enabled, true);
    assert.equal(
      win.document.getElementById("better-bg-container")?.classList.contains("better-bg-hidden"),
      true
    );
    plugin.recoverWindowIfNeeded(win as unknown as Window);
    await flushMicrotasks();
    assert.equal(
      win.document.getElementById("better-bg-container")?.classList.contains("better-bg-hidden"),
      true
    );

    // 5. Switch back to normal note -> sees the rotated global wallpaper (wp2)
    harness.setActiveFile(normalNote);
    harness.triggerEvent("active-leaf-change", {
      view: {
        containerEl: { ownerDocument: win.document },
        file: normalNote,
        getViewType: () => "markdown",
      },
    });
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      win.document.getElementById("better-bg-container")?.classList.contains("better-bg-hidden"),
      false
    );
    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://wp2.jpg"
    );

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: noteRules match, hide with none, and track renamed files and folders", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("wallpapers/global.jpg", "app://global.jpg");
    harness.addVaultFile("wallpapers/special.jpg", "app://special.jpg");
    harness.addVaultFile("wallpapers/folder.jpg", "app://folder.jpg");
    const note = harness.addVaultFile("Study/Math/Lesson 1.md", "app://lesson1.md");

    const settings = makeAutoRotateSettings({ scheduleMode: "static" });
    settings.slots[0] = createWallpaperSlot(0, { path: "wallpapers/global.jpg" });
    settings.currentWallpaper = { ...settings.slots[0] };
    settings.contextRules.enableNoteRules = true;
    settings.contextRules.enableFolderRules = true;
    settings.contextRules.noteRules = [
      createNoteWallpaperRule({
        notePath: "Study/Math/Lesson 1.md",
        wallpaperPath: "wallpapers/special.jpg",
      }),
    ];
    settings.contextRules.folderRules = [
      createFolderWallpaperRule({
        folderPath: "Study/Math",
        wallpaperPath: "wallpapers/folder.jpg",
      }),
    ];

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.setActiveFile(note);
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://special.jpg"
    );

    // Rename note -> noteRule path updates automatically
    note.path = "Study/Math/Lesson 1 Renamed.md";
    note.name = "Lesson 1 Renamed.md";
    note.basename = "Lesson 1 Renamed";
    harness.triggerVaultRename(note, "Study/Math/Lesson 1.md");
    await flushMicrotasks();
    assert.equal(
      plugin.settings.contextRules.noteRules[0]?.notePath,
      "Study/Math/Lesson 1 Renamed.md"
    );

    // Rename folder -> both folderRule and nested noteRule update automatically
    const renamedFolder = new TFolder();
    renamedFolder.path = "Study/Math2";
    renamedFolder.name = "Math2";
    harness.triggerVaultRename(renamedFolder, "Study/Math");
    await flushMicrotasks();
    assert.equal(plugin.settings.contextRules.folderRules[0]?.folderPath, "Study/Math2");
    assert.equal(
      plugin.settings.contextRules.noteRules[0]?.notePath,
      "Study/Math2/Lesson 1 Renamed.md"
    );

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: file-open with stale getActiveFile applies note rule and sidebar focus keeps it intact", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("wallpapers/wp1.jpg", "app://wp1.jpg");
    harness.addVaultFile("wallpapers/wp2.jpg", "app://wp2.jpg");
    harness.addVaultFile("wallpapers/note-special.png", "app://note-special.png");

    const oldNote = harness.addVaultFile("Old.md", "app://old.md");
    const targetNote = harness.addVaultFile("Study/Café Notes.md", "app://target.md");

    const settings = makeAutoRotateSettings();
    settings.autoRotate.changeOnNoteOpen = true;
    settings.contextRules.enableNoteRules = true;
    settings.contextRules.noteRules = [
      createNoteWallpaperRule({
        notePath: "Study/Café Notes.md",
        wallpaperPath: "wallpapers/note-special.png",
      }),
    ];

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.setActiveFile(oldNote);
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    // Simulate file-open(targetNote) firing BEFORE workspace.getActiveFile() updates
    harness.triggerEvent("file-open", targetNote);
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://note-special.png"
    );
    // changeOnNoteOpen must NOT have rotated global wallpaper
    assert.equal(plugin.settings.currentWallpaper.path, "wallpapers/wp1.jpg");

    // Clicking a sidebar leaf (file-explorer) must NOT clear the active note override
    harness.triggerEvent("active-leaf-change", {
      view: {
        containerEl: { ownerDocument: win.document },
        getViewType: () => "file-explorer",
      },
    });
    await flushMicrotasks();
    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://note-special.png"
    );

    // Switching to an empty New Tab leaf clears active note override and restores global wallpaper
    harness.triggerEvent("active-leaf-change", {
      view: {
        containerEl: { ownerDocument: win.document },
        getViewType: () => "empty",
      },
    });
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://wp1.jpg"
    );

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: missing override falls back, opacity override works with useGlobalStyle, and clear-note-wallpaper restores global", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    harness.addVaultFile("wallpapers/global.jpg", "app://global.jpg");
    harness.addVaultFile("wallpapers/custom.jpg", "app://custom.jpg");
    const normalNote = harness.addVaultFile("Normal.md", "app://normal.md");
    const missingRuleNote = harness.addVaultFile("Missing.md", "app://missing.md");
    const opacityNote = harness.addVaultFile("Opacity.md", "app://opacity.md");

    const settings = makeAutoRotateSettings({
      scheduleMode: "static",
      useGlobalStyle: true,
    });
    settings.globalStyle.opacity = 18;
    settings.slots[0] = createWallpaperSlot(0, { path: "wallpapers/global.jpg" });
    settings.currentWallpaper = { ...settings.slots[0] };
    settings.contextRules.enableNoteRules = true;
    settings.contextRules.enableFrontmatter = true;
    settings.contextRules.noteRules = [
      createNoteWallpaperRule({
        notePath: "Missing.md",
        wallpaperPath: "wallpapers/does-not-exist.jpg",
      }),
      createNoteWallpaperRule({
        notePath: "Opacity.md",
        wallpaperPath: "wallpapers/custom.jpg",
        opacity: 42,
      }),
    ];

    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(settings);

    await plugin.onload();
    harness.setActiveFile(normalNote);
    harness.triggerLayoutReady();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await flushMicrotasks();

    // 1. Normal note uses global opacity (0.18)
    const container = win.document.getElementById("better-bg-container");
    assert.ok(container);
    assert.equal(container.cssStyles.opacity, "0.18");

    // 2. Missing override gracefully falls back to global wallpaper
    harness.setActiveFile(missingRuleNote);
    harness.triggerEvent("file-open", missingRuleNote);
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://global.jpg"
    );
    assert.equal(container.cssStyles.opacity, "0.18");

    // 3. Rule opacity override applies even when useGlobalStyle === true
    harness.setActiveFile(opacityNote);
    harness.triggerEvent("file-open", opacityNote);
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://custom.jpg"
    );
    assert.equal(container.cssStyles.opacity, "0.42");

    // 4. clear-note-wallpaper removes rule + frontmatter and restores global wallpaper & opacity
    harness.setFrontmatter(opacityNote.path, {
      background: "wallpapers/custom.jpg",
      "background-opacity": 42,
    });
    const commands = (plugin as unknown as { commands: Map<string, { callback?: () => void }> })
      .commands;
    commands.get("clear-note-wallpaper")?.callback?.();
    await flushMicrotasks();
    settlePendingImages(win);
    await flushMicrotasks();
    win.flushRaf();
    await win.advanceTime(1000);

    assert.equal(
      plugin.settings.contextRules.noteRules.some((r) => r.notePath === "Opacity.md"),
      false
    );
    const fm = harness.app.metadataCache.getFileCache(opacityNote)?.frontmatter;
    assert.equal(fm?.background, undefined);
    assert.equal(fm?.["background-opacity"], undefined);
    assert.equal(
      win.document.querySelector(".better-bg-media:last-of-type")?.dataset.srcUrl,
      "app://global.jpg"
    );
    assert.equal(container.cssStyles.opacity, "0.18");

    plugin.onunload();
  } finally {
    restore();
  }
});

test("pluginLifecycle: loadSettings safely migrates 1.0.4 data without contextRules (defaults OFF)", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const harness = createTestApp(win);
    const plugin = new BetterLiveBackgroundPlugin(harness.app, {
      id: "better-live-background",
    } as PluginManifest);
    const legacy = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
    delete legacy.contextRules;
    legacy.version = "1.0.4";

    (plugin as unknown as { setStoredData(d: unknown): void }).setStoredData(legacy);
    await plugin.loadSettings();

    assert.equal(plugin.settings.contextRules.enableNoteRules, false);
    assert.deepEqual(plugin.settings.contextRules.noteRules, []);
    assert.equal(plugin.settings.contextRules.enableFrontmatter, false);
    assert.equal(plugin.settings.contextRules.frontmatterProperty, "background");
    assert.equal(plugin.settings.contextRules.enableFolderRules, false);
    assert.deepEqual(plugin.settings.contextRules.folderRules, []);
  } finally {
    restore();
  }
});
