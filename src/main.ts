// src/main.ts
import { App, Notice, Plugin, PluginManifest, debounce } from "obsidian";
import {
  DEFAULT_SETTINGS,
  DEFAULT_WALLPAPER_STYLE,
  createWallpaperSlot,
} from "./constants";
import { getBasename, recordHistory, resolveSlotResourceUrl } from "./mediaUtils";
import { intervalToMs, resolveActiveWallpaperSlot } from "./scheduler";
import { BetterBackgroundSettingTab } from "./settingsTab";
import type {
  BetterBackgroundSettings,
  ReadabilityMode,
  StepMode,
  WallpaperSlot,
} from "./types";
import {
  applyBodyClassesAndDynamicCss,
  applyMediaGeometry,
  cleanupWindowDom,
  computeEffectiveStyle,
  mountOrCrossfadeMedia,
  updateContainerStyles,
} from "./wallpaperDom";

interface WindowListeners {
  onResize: () => void;
  onVisibilityChange: () => void;
}

export default class BetterLiveBackgroundPlugin extends Plugin {
  settings: BetterBackgroundSettings;
  windows: Set<Window>;
  scheduleTimerId: number | null;
  ribbonIconEl: HTMLElement | null;
  windowListeners: Map<Window, WindowListeners>;
  debouncedSave: () => void;

  constructor(app: App, manifest: PluginManifest) {
    super(app, manifest);
    this.settings = structuredClone(DEFAULT_SETTINGS);
    this.windows = new Set<Window>();
    this.scheduleTimerId = null;
    this.ribbonIconEl = null;
    this.windowListeners = new Map<Window, WindowListeners>();

    this.debouncedSave = debounce(() => {
      void this.saveSettings();
    }, 300);
  }

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addSettingTab(new BetterBackgroundSettingTab(this.app, this));
    this.syncRibbonIcon();
    this.registerCommands();

    this.app.workspace.onLayoutReady(() => {
      this.collectOpenWindows();
      for (const win of this.windows) {
        this.attachWindowListeners(win);
      }
      void this.refreshAllWindows("current");
      this.restartScheduleTimer();
    });

    this.registerEvent(
      this.app.workspace.on("window-open", (_workspaceWindow, win) => {
        if (!win) return;
        this.windows.add(win);
        this.attachWindowListeners(win);
        void this.refreshWindow(win, this.settings.currentWallpaper);
      })
    );

    this.registerEvent(
      this.app.workspace.on("window-close", (_workspaceWindow, win) => {
        if (!win) return;
        this.detachWindowListeners(win);
        this.windows.delete(win);
      })
    );

    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        this.refreshStylesOnly();
      })
    );

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (!file) return;
        if (
          this.settings.enabled &&
          this.settings.scheduleMode === "auto-rotate" &&
          this.settings.autoRotate.changeOnNoteOpen
        ) {
          void this.stepWallpaper("next");
        }
      })
    );
  }

  onunload(): void {
    this.stopScheduleTimer();
    for (const win of this.windows) {
      this.detachWindowListeners(win);
      cleanupWindowDom(win.document);
    }
    this.windows.clear();
    if (this.ribbonIconEl) {
      this.ribbonIconEl.remove();
      this.ribbonIconEl = null;
    }
  }

  collectOpenWindows(): void {
    this.windows.add(window);
    this.app.workspace.iterateAllLeaves((leaf) => {
      const win = leaf.view?.containerEl?.ownerDocument?.defaultView;
      if (win) this.windows.add(win);
    });
  }

  attachWindowListeners(win: Window): void {
    if (this.windowListeners.has(win)) return;

    const onResize = (): void => {
      const container = win.document.getElementById("better-bg-container");
      const media = container?.querySelector<HTMLImageElement | HTMLVideoElement>(
        ".better-bg-media:last-of-type"
      );
      if (container && media) {
        const style = computeEffectiveStyle(this.settings.currentWallpaper, this.settings);
        applyMediaGeometry(media, container, style);
      }
    };

    const onVisibilityChange = (): void => {
      if (!this.settings.pauseVideoWhenHidden) return;
      const container = win.document.getElementById("better-bg-container");
      const video = container?.querySelector<HTMLVideoElement>("video.better-bg-media");
      if (!video) return;
      if (win.document.hidden) {
        video.pause();
      } else if (this.settings.enabled) {
        video.play().catch(() => {});
      }
    };

    win.addEventListener("resize", onResize);
    win.document.addEventListener("visibilitychange", onVisibilityChange);
    this.windowListeners.set(win, { onResize, onVisibilityChange });
  }

  detachWindowListeners(win: Window): void {
    const handlers = this.windowListeners.get(win);
    if (!handlers) return;
    win.removeEventListener("resize", handlers.onResize);
    win.document.removeEventListener("visibilitychange", handlers.onVisibilityChange);
    this.windowListeners.delete(win);
  }

  syncRibbonIcon(): void {
    const shouldShow = this.settings.showRibbonIcon ?? true;
    if (shouldShow && !this.ribbonIconEl) {
      this.ribbonIconEl = this.addRibbonIcon(
        "image",
        "Better Live Background: Next wallpaper",
        () => {
          void this.stepWallpaper("next").then(() => {
            const name = getBasename(this.settings.currentWallpaper?.path);
            if (name) new Notice(`Wallpaper: ${name}`);
          });
        }
      );
    } else if (!shouldShow && this.ribbonIconEl) {
      this.ribbonIconEl.remove();
      this.ribbonIconEl = null;
    }
  }

  registerCommands(): void {
    this.addCommand({
      id: "next-wallpaper",
      name: "Next wallpaper",
      callback: () => {
        void this.stepWallpaper("next");
      },
    });

    this.addCommand({
      id: "previous-wallpaper",
      name: "Previous wallpaper",
      callback: () => {
        void this.stepWallpaper("prev");
      },
    });

    this.addCommand({
      id: "random-wallpaper",
      name: "Random wallpaper now",
      callback: () => {
        void this.stepWallpaper("random");
      },
    });

    this.addCommand({
      id: "toggle-wallpaper",
      name: "Toggle wallpaper visibility",
      callback: () => {
        this.settings.enabled = !this.settings.enabled;
        void this.saveSettings().then(() => this.refreshAllWindows("current"));
        new Notice(this.settings.enabled ? "Wallpaper enabled" : "Wallpaper hidden");
      },
    });

    this.addCommand({
      id: "cycle-readability-mode",
      name: "Cycle readability mode (Text halo / Glass card / Soft tint / Transparent)",
      callback: () => {
        const order: ReadabilityMode[] = ["text-halo", "glass-card", "soft-tint", "none"];
        const idx = order.indexOf(this.settings.readabilityMode);
        this.settings.readabilityMode = order[(idx + 1) % order.length] ?? "text-halo";
        void this.saveSettings();
        this.refreshStylesOnly();
        new Notice(`Readability mode: ${this.settings.readabilityMode}`);
      },
    });
  }

  async stepWallpaper(stepMode: StepMode = "next"): Promise<void> {
    await this.refreshAllWindows(stepMode);
    await this.saveSettings();
  }

  async applySpecificSlot(slot: WallpaperSlot): Promise<void> {
    this.settings.currentWallpaper = { ...slot };
    this.settings.history = recordHistory(this.settings.history, slot);
    for (const win of this.windows) {
      await this.refreshWindow(win, this.settings.currentWallpaper);
    }
  }

  async refreshAllWindows(stepMode: StepMode = "current"): Promise<void> {
    this.collectOpenWindows();
    const activeSlot = await resolveActiveWallpaperSlot(this, stepMode);
    if (activeSlot) {
      this.settings.currentWallpaper = { ...activeSlot };
      if (activeSlot.path) {
        this.settings.history = recordHistory(this.settings.history, activeSlot);
      }
    }

    await Promise.all(
      Array.from(this.windows).map((win) =>
        this.refreshWindow(win, this.settings.currentWallpaper)
      )
    );
  }

  async refreshWindow(win: Window, slot: WallpaperSlot | null | undefined): Promise<void> {
    const doc = win.document;
    const effectiveStyle = computeEffectiveStyle(slot, this.settings);

    if (!this.settings.enabled || !slot || !slot.path) {
      await mountOrCrossfadeMedia(doc, null, "image", this.settings, effectiveStyle);
      return;
    }

    const resourceUrl = await resolveSlotResourceUrl(this.app, slot);
    await mountOrCrossfadeMedia(
      doc,
      resourceUrl,
      slot.mediaType || "image",
      this.settings,
      effectiveStyle
    );
  }

  refreshStylesOnly(): void {
    this.collectOpenWindows();
    const effectiveStyle = computeEffectiveStyle(
      this.settings.currentWallpaper,
      this.settings
    );

    for (const win of this.windows) {
      const doc = win.document;
      applyBodyClassesAndDynamicCss(doc, this.settings);
      const container = doc.getElementById("better-bg-container");
      if (container) {
        updateContainerStyles(container, this.settings, effectiveStyle);
        const media = container.querySelector<HTMLImageElement | HTMLVideoElement>(
          ".better-bg-media:last-of-type"
        );
        if (media) {
          if (media instanceof HTMLVideoElement) {
            media.playbackRate = effectiveStyle.playbackSpeed ?? 1;
          }
          applyMediaGeometry(media, container, effectiveStyle);
        }
      }
    }
  }

  restartScheduleTimer(): void {
    this.stopScheduleTimer();
    const mode = this.settings.scheduleMode;
    if (mode === "static") return;

    const intervalStr =
      mode === "auto-rotate"
        ? this.settings.autoRotate.intervalCheckTime
        : this.settings.dayNight.intervalCheckTime || "00:10";

    const ms = intervalToMs(intervalStr, 30);
    this.scheduleTimerId = window.setInterval(() => {
      if (!this.settings.enabled || this.settings.previewSlot !== "off") return;
      const step: StepMode = mode === "auto-rotate" ? "next" : "current";
      void this.refreshAllWindows(step).then(() => {
        this.debouncedSave();
      });
    }, ms);
  }

  stopScheduleTimer(): void {
    if (this.scheduleTimerId !== null) {
      window.clearInterval(this.scheduleTimerId);
      this.scheduleTimerId = null;
    }
  }

  async loadSettings(): Promise<void> {
    const raw = (await this.loadData()) as Partial<BetterBackgroundSettings> | null;
    const merged: BetterBackgroundSettings = structuredClone(DEFAULT_SETTINGS);

    if (raw && typeof raw === "object") {
      Object.assign(merged, raw);
      merged.globalStyle = { ...DEFAULT_WALLPAPER_STYLE, ...(raw.globalStyle ?? {}) };
      merged.modalStyle = { ...DEFAULT_SETTINGS.modalStyle, ...(raw.modalStyle ?? {}) };
      merged.autoRotate = { ...DEFAULT_SETTINGS.autoRotate, ...(raw.autoRotate ?? {}) };
      merged.dayNight = { ...DEFAULT_SETTINGS.dayNight, ...(raw.dayNight ?? {}) };
      merged.currentWallpaper = {
        ...createWallpaperSlot(0),
        ...(raw.currentWallpaper ?? {}),
      };
    }

    if (!Array.isArray(merged.slots) || merged.slots.length < 10) {
      const existing = Array.isArray(merged.slots) ? merged.slots : [];
      merged.slots = Array.from({ length: Math.max(10, existing.length) }, (_, i) => ({
        ...createWallpaperSlot(i),
        ...(existing[i] ?? {}),
        index: i,
      }));
    }

    if (!Array.isArray(merged.customTransparentVars)) {
      merged.customTransparentVars = [];
    }
    if (!Array.isArray(merged.history)) {
      merged.history = [];
    }
    if (merged.showRibbonIcon === undefined) {
      merged.showRibbonIcon = true;
    }

    this.settings = merged;
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
