// src/main.ts
import { App, Notice, Plugin, PluginManifest, TFile, TFolder, debounce } from "obsidian";
import {
  DEFAULT_CONTEXT_RULES,
  DEFAULT_SETTINGS,
  DEFAULT_WALLPAPER_STYLE,
  createFolderWallpaperRule,
  createNoteWallpaperRule,
  createWallpaperSlot,
} from "./constants";
import {
  type ContextWallpaperMatch,
  getParentFolderPath,
  normalizeFolderPath,
  resolveContextWallpaper,
} from "./contextRules";
import {
  getBasename,
  importExternalFileToPlugin,
  pickSingleExternalFile,
  recordHistory,
  resolveSlotResourceUrl,
} from "./mediaUtils";
import { intervalToMs, resolveActiveWallpaperSlot } from "./scheduler";
import { BetterBackgroundSettingTab } from "./settingsTab";
import type {
  BetterBackgroundSettings,
  FolderWallpaperRule,
  NoteWallpaperRule,
  ReadabilityMode,
  StepMode,
  WallpaperSlot,
} from "./types";
import {
  applyBodyClassesAndDynamicCss,
  applyMediaGeometry,
  cleanupWindowDom,
  computeEffectiveStyle,
  isMountInProgress,
  mountOrCrossfadeMedia,
  updateContainerStyles,
} from "./wallpaperDom";

interface WindowListeners {
  onResize: () => void;
  onVisibilityChange: () => void;
  onFocus: () => void;
}

export default class BetterLiveBackgroundPlugin extends Plugin {
  settings: BetterBackgroundSettings;
  windows: Set<Window>;
  scheduleTimerId: number | null;
  pendingScheduleStep: StepMode | null;
  ribbonIconEl: HTMLElement | null;
  windowListeners: Map<Window, WindowListeners>;
  windowRefreshSeq: WeakMap<Window, number>;
  activeContextByWindow: WeakMap<Window, ContextWallpaperMatch | null>;
  lastActiveFileByWindow: WeakMap<Window, TFile | null>;
  debouncedSave: () => void;

  constructor(app: App, manifest: PluginManifest) {
    super(app, manifest);
    this.settings = structuredClone(DEFAULT_SETTINGS);
    this.windows = new Set<Window>();
    this.scheduleTimerId = null;
    this.pendingScheduleStep = null;
    this.ribbonIconEl = null;
    this.windowListeners = new Map<Window, WindowListeners>();
    this.windowRefreshSeq = new WeakMap<Window, number>();
    this.activeContextByWindow = new WeakMap<Window, ContextWallpaperMatch | null>();
    this.lastActiveFileByWindow = new WeakMap<Window, TFile | null>();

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
        let targetWin: Window = window;
        this.app.workspace.iterateAllLeaves((leaf) => {
          const leafFile = this.getLeafFile(leaf);
          if (leafFile && leafFile.path === file.path) {
            const win = leaf.view?.containerEl?.ownerDocument?.defaultView;
            if (win && !win.closed) targetWin = win;
          }
        });
        this.lastActiveFileByWindow.set(targetWin, file);

        const contextMatch = resolveContextWallpaper(this.app, file, this.settings);
        if (
          !contextMatch &&
          this.settings.enabled &&
          this.settings.scheduleMode === "auto-rotate" &&
          this.settings.autoRotate.changeOnNoteOpen
        ) {
          void this.stepWallpaper("next");
        } else if (this.settings.enabled) {
          if (targetWin === window) {
            void this.refreshAllWindows("current", file);
          } else {
            void this.refreshWindow(targetWin, this.settings.currentWallpaper, file);
          }
        }
      })
    );

    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        if (!leaf) return;
        const leafWin = leaf.view?.containerEl?.ownerDocument?.defaultView ?? window;
        const leafFile = this.getLeafFile(leaf);
        const viewType = leaf.view?.getViewType?.() ?? "";
        const anyContextEnabled =
          this.settings.contextRules.enableNoteRules ||
          this.settings.contextRules.enableFrontmatter ||
          this.settings.contextRules.enableFolderRules;

        if (leafFile) {
          this.lastActiveFileByWindow.set(leafWin, leafFile);
          if (this.settings.enabled && anyContextEnabled) {
            void this.refreshWindow(leafWin, this.settings.currentWallpaper, leafFile);
          }
        } else if (viewType === "empty") {
          this.lastActiveFileByWindow.set(leafWin, null);
          if (this.settings.enabled && anyContextEnabled) {
            void this.refreshWindow(leafWin, this.settings.currentWallpaper, null);
          }
        }
      })
    );

    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (!this.settings.enabled || !this.settings.contextRules.enableFrontmatter) return;
        this.collectOpenWindows();
        for (const win of this.windows) {
          const activeFile = this.getActiveFileForWindow(win);
          if (activeFile && activeFile.path === file.path) {
            void this.refreshWindow(win, this.settings.currentWallpaper);
          }
        }
      })
    );

    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        const oldNorm = normalizeFolderPath(oldPath);
        const newNorm = normalizeFolderPath(file.path);
        let rulesChanged = false;

        if (file instanceof TFile) {
          for (const rule of this.settings.contextRules.noteRules) {
            if (normalizeFolderPath(rule.notePath) === oldNorm) {
              rule.notePath = file.path;
              rulesChanged = true;
            }
          }
        } else if (file instanceof TFolder) {
          for (const rule of this.settings.contextRules.folderRules) {
            const ruleNorm = normalizeFolderPath(rule.folderPath);
            if (ruleNorm === oldNorm) {
              rule.folderPath = newNorm;
              rulesChanged = true;
            } else if (oldNorm && ruleNorm.startsWith(`${oldNorm}/`)) {
              rule.folderPath = `${newNorm}${ruleNorm.slice(oldNorm.length)}`;
              rulesChanged = true;
            }
          }
          for (const rule of this.settings.contextRules.noteRules) {
            const noteNorm = normalizeFolderPath(rule.notePath);
            if (oldNorm && noteNorm.startsWith(`${oldNorm}/`)) {
              rule.notePath = `${newNorm}${noteNorm.slice(oldNorm.length)}`;
              rulesChanged = true;
            }
          }
        }

        if (rulesChanged) {
          void this.saveSettings();
        }

        if (
          this.settings.enabled &&
          (rulesChanged ||
            this.settings.contextRules.enableNoteRules ||
            this.settings.contextRules.enableFolderRules)
        ) {
          this.collectOpenWindows();
          for (const win of this.windows) {
            const activeFile = this.getActiveFileForWindow(win);
            if (
              rulesChanged ||
              (file instanceof TFile && activeFile && activeFile.path === file.path)
            ) {
              void this.refreshWindow(win, this.settings.currentWallpaper);
            }
          }
        }
      })
    );
  }

  onunload(): void {
    this.stopScheduleTimer();
    this.pendingScheduleStep = null;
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
    for (const win of Array.from(this.windows)) {
      if (win !== window && win.closed) {
        this.detachWindowListeners(win);
        this.windows.delete(win);
      }
    }
    this.windows.add(window);
    this.app.workspace.iterateAllLeaves((leaf) => {
      const win = leaf.view?.containerEl?.ownerDocument?.defaultView;
      if (win && !win.closed) this.windows.add(win);
    });
  }

  areAllWindowsHidden(): boolean {
    this.collectOpenWindows();
    if (this.windows.size === 0) {
      return document.hidden;
    }
    for (const win of this.windows) {
      if (!win.closed && !win.document.hidden) {
        return false;
      }
    }
    return true;
  }

  private getLeafFile(leaf: { view?: unknown } | null | undefined): TFile | null {
    const viewObj = leaf?.view as { file?: unknown } | undefined;
    return viewObj?.file instanceof TFile ? viewObj.file : null;
  }

  getActiveFileForWindow(win: Window, explicitFile?: TFile | null): TFile | null {
    if (explicitFile !== undefined) {
      this.lastActiveFileByWindow.set(win, explicitFile);
      return explicitFile;
    }
    if (win === window) {
      const active = this.app.workspace.getActiveFile?.() ?? null;
      if (active) {
        this.lastActiveFileByWindow.set(win, active);
        return active;
      }
      return this.lastActiveFileByWindow.get(win) ?? null;
    }
    let found: TFile | null = null;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (found) return;
      const leafWin = leaf.view?.containerEl?.ownerDocument?.defaultView;
      if (leafWin !== win) return;
      const f = this.getLeafFile(leaf);
      if (f) found = f;
    });
    if (found) {
      this.lastActiveFileByWindow.set(win, found);
      return found;
    }
    return this.lastActiveFileByWindow.get(win) ?? null;
  }

  getActiveContextMatch(win: Window = window): ContextWallpaperMatch | null {
    return resolveContextWallpaper(this.app, this.getActiveFileForWindow(win), this.settings);
  }

  recoverWindowIfNeeded(win: Window): void {
    if (win.closed || win.document.hidden) return;
    if (this.activeContextByWindow.get(win)?.hideWallpaper) return;
    if (!this.settings.enabled || !this.settings.currentWallpaper?.path) return;
    if (isMountInProgress(win.document)) return;

    const container = win.document.getElementById("better-bg-container");
    const media =
      container?.querySelector<HTMLImageElement | HTMLVideoElement>(
        ".better-bg-media:last-of-type"
      ) ?? null;

    const isBrokenOrMissing =
      !container ||
      container.classList.contains("better-bg-hidden") ||
      !media ||
      media.classList.contains("better-bg-media-hidden") ||
      (media instanceof HTMLImageElement && media.complete && media.naturalWidth === 0) ||
      (media instanceof HTMLVideoElement &&
        (media.error !== null || (media.readyState === 0 && media.networkState === 3)));

    if (isBrokenOrMissing) {
      void this.refreshWindow(win, this.settings.currentWallpaper);
    } else if (media instanceof HTMLVideoElement && media.paused) {
      media.play().catch(() => {});
    }
  }

  handleWindowActive(win: Window): void {
    if (win.closed || win.document.hidden) return;
    if (
      this.pendingScheduleStep !== null &&
      this.settings.enabled &&
      this.settings.previewSlot === "off"
    ) {
      const step = this.pendingScheduleStep;
      this.pendingScheduleStep = null;
      void this.refreshAllWindows(step).then(() => {
        this.debouncedSave();
      });
      return;
    }
    this.recoverWindowIfNeeded(win);
  }

  attachWindowListeners(win: Window): void {
    if (this.windowListeners.has(win)) return;

    const onResize = (): void => {
      const container = win.document.getElementById("better-bg-container");
      const media = container?.querySelector<HTMLImageElement | HTMLVideoElement>(
        ".better-bg-media:last-of-type"
      );
      if (container && media) {
        const ctx = this.activeContextByWindow.get(win);
        const slot = ctx?.slot ?? this.settings.currentWallpaper;
        const overrides =
          ctx?.opacityOverride !== undefined ? { opacity: ctx.opacityOverride } : undefined;
        const style = computeEffectiveStyle(slot, this.settings, overrides);
        applyMediaGeometry(media, container, style);
      }
    };

    const onVisibilityChange = (): void => {
      if (win.document.hidden) {
        if (this.settings.pauseVideoWhenHidden) {
          const container = win.document.getElementById("better-bg-container");
          const videos = container
            ? Array.from(container.querySelectorAll<HTMLVideoElement>("video.better-bg-media"))
            : [];
          for (const video of videos) {
            video.pause();
          }
        }
        return;
      }
      this.handleWindowActive(win);
    };

    const onFocus = (): void => {
      this.handleWindowActive(win);
    };

    win.addEventListener("resize", onResize);
    win.document.addEventListener("visibilitychange", onVisibilityChange);
    win.addEventListener("focus", onFocus);
    this.windowListeners.set(win, { onResize, onVisibilityChange, onFocus });
  }

  detachWindowListeners(win: Window): void {
    const handlers = this.windowListeners.get(win);
    if (!handlers) return;
    win.removeEventListener("resize", handlers.onResize);
    win.document.removeEventListener("visibilitychange", handlers.onVisibilityChange);
    win.removeEventListener("focus", handlers.onFocus);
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

    this.addCommand({
      id: "set-note-wallpaper",
      name: "Set wallpaper for current note",
      callback: () => {
        void (async () => {
          const activeFile = this.app.workspace.getActiveFile();
          if (!activeFile) {
            new Notice("Open a note first to set a per-note wallpaper.");
            return;
          }
          const picked = await pickSingleExternalFile(document);
          if (!picked) return;
          const imported = await importExternalFileToPlugin(this, picked, "notes");
          if (!imported) return;

          const normPath = normalizeFolderPath(activeFile.path);
          const rules = this.settings.contextRules.noteRules;
          const existing = rules.find(
            (r) => normalizeFolderPath(r.notePath) === normPath
          );
          if (existing) {
            existing.wallpaperPath = imported.path;
            existing.sourceType = imported.sourceType;
            existing.mediaType = imported.mediaType;
            existing.enabled = true;
          } else {
            rules.push(
              createNoteWallpaperRule({
                notePath: activeFile.path,
                wallpaperPath: imported.path,
                sourceType: imported.sourceType,
                mediaType: imported.mediaType,
                enabled: true,
              })
            );
          }
          this.settings.contextRules.enableNoteRules = true;
          await this.saveSettings();
          await this.refreshAllWindows("current");
          new Notice(`Note wallpaper set for "${activeFile.basename}".`);
        })();
      },
    });

    this.addCommand({
      id: "clear-note-wallpaper",
      name: "Clear wallpaper override from current note",
      callback: () => {
        void (async () => {
          const activeFile = this.app.workspace.getActiveFile();
          if (!activeFile) {
            new Notice("Open a note first.");
            return;
          }

          const normPath = normalizeFolderPath(activeFile.path);
          this.settings.contextRules.noteRules = this.settings.contextRules.noteRules.filter(
            (r) => normalizeFolderPath(r.notePath) !== normPath
          );

          if (activeFile.extension === "md" && this.settings.contextRules.enableFrontmatter) {
            const propKey =
              (this.settings.contextRules.frontmatterProperty || "background").trim() ||
              "background";
            await this.app.fileManager.processFrontMatter(
              activeFile,
              (fm: Record<string, unknown>) => {
                delete fm[propKey];
                delete fm[`${propKey}-opacity`];
              }
            );
          }

          await this.saveSettings();
          await this.refreshAllWindows("current");
          new Notice(`Cleared wallpaper override from "${activeFile.basename}".`);
        })();
      },
    });

    this.addCommand({
      id: "set-folder-wallpaper",
      name: "Set wallpaper for current note's folder",
      callback: () => {
        void (async () => {
          const activeFile = this.app.workspace.getActiveFile();
          if (!activeFile) {
            new Notice("Open a file first to set a folder wallpaper.");
            return;
          }
          const folderPath = getParentFolderPath(activeFile.path);
          const picked = await pickSingleExternalFile(document);
          if (!picked) return;
          const imported = await importExternalFileToPlugin(this, picked, "folders");
          if (!imported) return;

          const rules = this.settings.contextRules.folderRules;
          const existing = rules.find(
            (r) => normalizeFolderPath(r.folderPath) === folderPath
          );
          if (existing) {
            existing.wallpaperPath = imported.path;
            existing.sourceType = imported.sourceType;
            existing.mediaType = imported.mediaType;
            existing.enabled = true;
          } else {
            rules.push(
              createFolderWallpaperRule({
                folderPath,
                includeSubfolders: true,
                wallpaperPath: imported.path,
                sourceType: imported.sourceType,
                mediaType: imported.mediaType,
                enabled: true,
              })
            );
          }

          this.settings.contextRules.enableFolderRules = true;
          await this.saveSettings();
          await this.refreshAllWindows("current");
          new Notice(`Folder wallpaper set for "${folderPath || "/"}".`);
        })();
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

  async refreshAllWindows(
    stepMode: StepMode = "current",
    explicitFileForMain?: TFile | null
  ): Promise<void> {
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
        this.refreshWindow(
          win,
          this.settings.currentWallpaper,
          win === window ? explicitFileForMain : undefined
        )
      )
    );
  }

  async refreshWindow(
    win: Window,
    slot: WallpaperSlot | null | undefined,
    explicitFile?: TFile | null
  ): Promise<void> {
    const seq = (this.windowRefreshSeq.get(win) ?? 0) + 1;
    this.windowRefreshSeq.set(win, seq);

    const doc = win.document;
    const activeFile = this.getActiveFileForWindow(win, explicitFile);
    const contextMatch = resolveContextWallpaper(this.app, activeFile, this.settings);
    this.activeContextByWindow.set(win, contextMatch);

    if (!this.settings.enabled) {
      const disabledStyle = computeEffectiveStyle(slot, this.settings);
      await mountOrCrossfadeMedia(doc, null, "image", this.settings, disabledStyle);
      return;
    }

    if (contextMatch?.hideWallpaper) {
      const hideStyle = computeEffectiveStyle(slot, this.settings);
      await mountOrCrossfadeMedia(doc, null, "image", this.settings, hideStyle);
      return;
    }

    let effectiveSlot = contextMatch?.slot ?? slot;
    let effectiveStyle = computeEffectiveStyle(
      effectiveSlot,
      this.settings,
      contextMatch?.opacityOverride !== undefined
        ? { opacity: contextMatch.opacityOverride }
        : undefined
    );

    if (!effectiveSlot || !effectiveSlot.path) {
      await mountOrCrossfadeMedia(doc, null, "image", this.settings, effectiveStyle);
      return;
    }

    let resourceUrl = await resolveSlotResourceUrl(this.app, effectiveSlot);
    if (this.windowRefreshSeq.get(win) !== seq || win.closed) return;

    // Graceful fallback to global/current wallpaper if an override points to a missing file
    if (contextMatch && !contextMatch.hideWallpaper && !resourceUrl) {
      this.activeContextByWindow.set(win, null);
      effectiveSlot = slot;
      effectiveStyle = computeEffectiveStyle(effectiveSlot, this.settings);
      if (!effectiveSlot || !effectiveSlot.path) {
        await mountOrCrossfadeMedia(doc, null, "image", this.settings, effectiveStyle);
        return;
      }
      resourceUrl = await resolveSlotResourceUrl(this.app, effectiveSlot);
      if (this.windowRefreshSeq.get(win) !== seq || win.closed) return;
    }

    await mountOrCrossfadeMedia(
      doc,
      resourceUrl,
      effectiveSlot.mediaType || "image",
      this.settings,
      effectiveStyle
    );
  }

  refreshStylesOnly(): void {
    this.collectOpenWindows();

    for (const win of this.windows) {
      const doc = win.document;
      const ctx = this.activeContextByWindow.get(win);
      const effectiveStyle = computeEffectiveStyle(
        ctx?.slot ?? this.settings.currentWallpaper,
        this.settings,
        ctx?.opacityOverride !== undefined ? { opacity: ctx.opacityOverride } : undefined
      );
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
      if (this.areAllWindowsHidden()) {
        this.pendingScheduleStep = step;
        return;
      }
      this.pendingScheduleStep = null;
      void this.refreshAllWindows(step).then(() => {
        this.debouncedSave();
      });
    }, ms);
  }

  stopScheduleTimer(): void {
    this.pendingScheduleStep = null;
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
      const rawRules = raw.contextRules;
      merged.contextRules = {
        ...DEFAULT_CONTEXT_RULES,
        ...(rawRules ?? {}),
        noteRules: Array.isArray(rawRules?.noteRules)
          ? rawRules.noteRules
              .filter((r): r is NoteWallpaperRule => Boolean(r && typeof r === "object"))
              .map((r) => createNoteWallpaperRule(r))
          : [],
        folderRules: Array.isArray(rawRules?.folderRules)
          ? rawRules.folderRules
              .filter((r): r is FolderWallpaperRule => Boolean(r && typeof r === "object"))
              .map((r) => createFolderWallpaperRule(r))
          : [],
      };
    }

    if (!merged.contextRules || typeof merged.contextRules !== "object") {
      merged.contextRules = { ...DEFAULT_CONTEXT_RULES, noteRules: [], folderRules: [] };
    }
    if (!Array.isArray(merged.contextRules.noteRules)) {
      merged.contextRules.noteRules = [];
    }
    if (!Array.isArray(merged.contextRules.folderRules)) {
      merged.contextRules.folderRules = [];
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
