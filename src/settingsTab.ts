// src/settingsTab.ts
import { App, Notice, Platform, PluginSettingTab, Setting, TFile } from "obsidian";
import {
  DAYS_OF_WEEK,
  DEFAULT_SETTINGS,
  DEFAULT_WALLPAPER_STYLE,
  SCHEDULE_PREVIEW_OPTIONS,
  WALLPAPER_INTERVALS,
  createFolderWallpaperRule,
  createNoteWallpaperRule,
  createWallpaperSlot,
} from "./constants";
import {
  getParentFolderPath,
  normalizeFolderPath,
  parseOptionalOpacity,
} from "./contextRules";
import type BetterLiveBackgroundPlugin from "./main";
import {
  FolderSuggestModal,
  NoteSuggestModal,
  VaultMediaSuggestModal,
} from "./suggestModals";
import {
  checkSlotExists,
  detectMediaType,
  getBasename,
  importExternalFileToPlugin,
  listVaultFolderMedia,
  pickExternalFolderFiles,
  pickSingleExternalFile,
  recordHistory,
} from "./mediaUtils";
import { isValidTimeFormat } from "./scheduler";
import type {
  AutoRotateSourceMode,
  BlendMode,
  ModalEffect,
  ObjectFitMode,
  ReadabilityMode,
  RenderMode,
  ScheduleMode,
  WallpaperStyle,
} from "./types";

type SettingsTabId = "general" | "schedule" | "rules" | "readability" | "history";

interface SliderConfig {
  name: string;
  desc: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  getValue: () => number;
  defaultValue: number;
  onChange: (val: number) => void | Promise<void>;
}

export class BetterBackgroundSettingTab extends PluginSettingTab {
  plugin: BetterLiveBackgroundPlugin;
  activeTab: SettingsTabId;

  constructor(app: App, plugin: BetterLiveBackgroundPlugin) {
    super(app, plugin);
    this.plugin = plugin;
    this.activeTab = "general";
  }

  getEditableStyleTarget(): WallpaperStyle {
    if (this.plugin.settings.useGlobalStyle) {
      return this.plugin.settings.globalStyle;
    }
    return this.plugin.settings.currentWallpaper;
  }

  addSliderWithReset(containerEl: HTMLElement, config: SliderConfig): Setting {
    const {
      name,
      desc,
      min,
      max,
      step,
      unit = "",
      getValue,
      defaultValue,
      onChange,
    } = config;
    const currentVal = getValue();
    const setting = new Setting(containerEl).setName(name).setDesc(desc);
    const badge = setting.controlEl.createSpan({
      cls: "better-bg-value-badge",
      text: `${currentVal}${unit}`,
    });

    setting.addExtraButton((btn) =>
      btn
        .setIcon("rotate-ccw")
        .setTooltip(`Reset (${defaultValue}${unit})`)
        .onClick(async () => {
          await onChange(defaultValue);
          badge.setText(`${defaultValue}${unit}`);
          this.display();
        })
    );

    setting.addSlider((slider) => {
      slider
        .setLimits(min, max, step)
        .setValue(currentVal)
        .setDynamicTooltip()
        .onChange(async (val) => {
          badge.setText(`${val}${unit}`);
          await onChange(val);
        });
      slider.sliderEl.addEventListener("input", () => {
        const val = Number(slider.sliderEl.value);
        if (!Number.isNaN(val)) {
          badge.setText(`${val}${unit}`);
          void onChange(val);
        }
      });
    });
    return setting;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    const banner = containerEl.createDiv({ cls: "better-bg-status-banner" });
    const statusInfo = banner.createDiv();
    const activeName = getBasename(this.plugin.settings.currentWallpaper?.path) || "None";
    const modeLabel =
      this.plugin.settings.renderMode === "behind-content"
        ? "Behind content (z-index: 0)"
        : "Classic overlay";

    statusInfo.createEl("strong", { text: "Current wallpaper: " });
    statusInfo.createEl("code", { text: activeName });
    statusInfo.createEl("br");
    statusInfo.createEl("span", { cls: "better-bg-muted-note", text: `Layer: ${modeLabel}` });

    const activeOverride = this.plugin.getActiveContextMatch();
    if (activeOverride) {
      const overrideLabel = activeOverride.hideWallpaper
        ? `Hidden by ${activeOverride.source} rule "${activeOverride.label}"`
        : `Active override: ${activeOverride.source === "note" ? "Note" : "Folder"} "${activeOverride.label}"`;
      statusInfo.createEl("div", { cls: "better-bg-override-badge", text: overrideLabel });
    }

    const quickBtns = banner.createDiv({ cls: "better-bg-quick-btns" });
    const nextBtn = quickBtns.createEl("button", { text: "Next" });
    nextBtn.onclick = () => {
      void this.plugin.stepWallpaper("next").then(() => this.display());
    };

    const randBtn = quickBtns.createEl("button", { text: "Random" });
    randBtn.onclick = () => {
      void this.plugin.stepWallpaper("random").then(() => this.display());
    };

    const toggleBtn = quickBtns.createEl("button", {
      text: this.plugin.settings.enabled ? "Hide" : "Show",
    });
    if (!this.plugin.settings.enabled) {
      toggleBtn.classList.add("mod-cta");
    }
    toggleBtn.onclick = () => {
      this.plugin.settings.enabled = !this.plugin.settings.enabled;
      void this.plugin
        .saveSettings()
        .then(() => this.plugin.refreshAllWindows("current"))
        .then(() => this.display());
    };

    const nav = containerEl.createDiv({ cls: "better-bg-settings-nav" });
    const tabs: Array<{ id: SettingsTabId; label: string }> = [
      { id: "general", label: "Appearance & Media" },
      { id: "schedule", label: "Rotation & Schedules" },
      { id: "rules", label: "Notes & Folders" },
      { id: "readability", label: "Readability & Layers" },
      { id: "history", label: "History" },
    ];

    for (const tab of tabs) {
      const btn = nav.createEl("button", { text: tab.label });
      if (this.activeTab === tab.id) {
        btn.classList.add("mod-cta");
      }
      btn.onclick = () => {
        this.activeTab = tab.id;
        this.display();
      };
    }

    const bodyContainer = containerEl.createDiv();
    if (this.activeTab === "general") {
      this.renderGeneralTab(bodyContainer);
    } else if (this.activeTab === "schedule") {
      this.renderScheduleTab(bodyContainer);
    } else if (this.activeTab === "rules") {
      this.renderRulesTab(bodyContainer);
    } else if (this.activeTab === "readability") {
      this.renderReadabilityTab(bodyContainer);
    } else {
      this.renderHistoryTab(bodyContainer);
    }
  }

  renderGeneralTab(containerEl: HTMLElement): void {
    const { settings } = this.plugin;
    const styleTarget = this.getEditableStyleTarget();

    new Setting(containerEl)
      .setName("Layer render mode")
      .setDesc(
        '"Behind content" renders the wallpaper behind your notes, PDFs, and images without washing out text or covering pages.'
      )
      .addDropdown((dd) =>
        dd
          .addOption("behind-content", "Behind content (Recommended)")
          .addOption("overlay", "Overlay (Classic z-index)")
          .setValue(settings.renderMode)
          .onChange(async (val) => {
            settings.renderMode = val as RenderMode;
            await this.plugin.saveSettings();
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
      );

    const pickerSetting = new Setting(containerEl)
      .setName("Select a single image, GIF, or video")
      .setDesc(
        settings.scheduleMode === "static"
          ? `Current static file: ${settings.slots[0]?.path || "Not set"}`
          : "Imports a single file and switches schedule mode to Static."
      );

    pickerSetting.addButton((btn) =>
      btn
        .setButtonText("Browse file")
        .setIcon("folder-open")
        .setCta()
        .onClick(async (evt) => {
          const target = evt.currentTarget as HTMLElement | null;
          const doc = target?.ownerDocument ?? document;
          const file = await pickSingleExternalFile(doc);
          if (!file) return;
          const imported = await importExternalFileToPlugin(this.plugin, file, "static");
          if (!imported) return;

          const baseSlot = settings.slots[0] ?? createWallpaperSlot(0);
          settings.slots[0] = {
            ...baseSlot,
            path: imported.path,
            sourceType: imported.sourceType,
            mediaType: imported.mediaType,
          };
          settings.history = recordHistory(settings.history, imported);
          if (settings.scheduleMode !== "static") {
            settings.scheduleMode = "static";
            this.plugin.restartScheduleTimer();
          }
          await this.plugin.saveSettings();
          await this.plugin.refreshAllWindows("current");
          this.display();
        })
    );

    new Setting(containerEl)
      .setName("Use global visual settings")
      .setDesc("Apply the same opacity, blur, brightness, and position across all wallpapers.")
      .addToggle((toggle) =>
        toggle.setValue(settings.useGlobalStyle).onChange(async (val) => {
          settings.useGlobalStyle = val;
          await this.plugin.saveSettings();
          this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    this.addSliderWithReset(containerEl, {
      name: "Wallpaper opacity",
      desc: "Controls wallpaper visibility (unlocked in all render modes).",
      min: 0,
      max: 100,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.opacity ?? 18,
      defaultValue: DEFAULT_WALLPAPER_STYLE.opacity,
      onChange: (val) => {
        styleTarget.opacity = val;
        this.plugin.debouncedSave();
        this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Blur radius",
      desc: "Applies Gaussian blur to the wallpaper in pixels (0px = full sharpness).",
      min: 0,
      max: 30,
      step: 1,
      unit: "px",
      getValue: () => styleTarget.blurRadius ?? 0,
      defaultValue: DEFAULT_WALLPAPER_STYLE.blurRadius,
      onChange: (val) => {
        styleTarget.blurRadius = val;
        this.plugin.debouncedSave();
        this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Brightness",
      desc: "Adjusts wallpaper brightness (100% = original).",
      min: 20,
      max: 150,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.brightness ?? 100,
      defaultValue: DEFAULT_WALLPAPER_STYLE.brightness,
      onChange: (val) => {
        styleTarget.brightness = val;
        this.plugin.debouncedSave();
        this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Contrast",
      desc: "Adjusts wallpaper contrast (100% = original).",
      min: 0,
      max: 200,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.contrast ?? 100,
      defaultValue: DEFAULT_WALLPAPER_STYLE.contrast,
      onChange: (val) => {
        styleTarget.contrast = val;
        this.plugin.debouncedSave();
        this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Saturation",
      desc: "Adjusts wallpaper color intensity (100% = original).",
      min: 0,
      max: 200,
      step: 1,
      unit: "%",
      getValue: () => styleTarget.saturation ?? 100,
      defaultValue: DEFAULT_WALLPAPER_STYLE.saturation,
      onChange: (val) => {
        styleTarget.saturation = val;
        this.plugin.debouncedSave();
        this.plugin.refreshStylesOnly();
      },
    });

    new Setting(containerEl)
      .setName("Blend mode")
      .setDesc(
        '"Lighten" or "Screen" seamlessly blends pure black backgrounds with Obsidian\'s dark theme.'
      )
      .addDropdown((dd) =>
        dd
          .addOption("normal", "Normal")
          .addOption("lighten", "Lighten (Blends black backgrounds)")
          .addOption("screen", "Screen (Soft on dark themes)")
          .addOption("soft-light", "Soft Light")
          .setValue(styleTarget.blendMode || "normal")
          .onChange(async (val) => {
            styleTarget.blendMode = val as BlendMode;
            await this.plugin.saveSettings();
            this.plugin.refreshStylesOnly();
          })
      );

    new Setting(containerEl)
      .setName("Enable manual reposition & scale")
      .setDesc("Adjust horizontal/vertical alignment and zoom manually.")
      .addToggle((toggle) =>
        toggle.setValue(styleTarget.reposition ?? false).onChange(async (val) => {
          styleTarget.reposition = val;
          await this.plugin.saveSettings();
          this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    if (styleTarget.reposition) {
      new Setting(containerEl)
        .setName("Quick alignment")
        .setDesc("Snap horizontally when the subject is off-center.")
        .addDropdown((dd) =>
          dd
            .addOption("0", "Left")
            .addOption("50", "Center")
            .addOption("100", "Right")
            .setValue(String(styleTarget.positionPreset || "50"))
            .onChange(async (val) => {
              styleTarget.positionPreset = val;
              styleTarget.positionX = Number.parseInt(val, 10);
              await this.plugin.saveSettings();
              this.plugin.refreshStylesOnly();
              this.display();
            })
        );

      this.addSliderWithReset(containerEl, {
        name: "Horizontal position (X)",
        desc: "Horizontal pan offset.",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        getValue: () => styleTarget.positionX ?? 50,
        defaultValue: 50,
        onChange: (val) => {
          styleTarget.positionX = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Vertical position (Y)",
        desc: "Vertical pan offset.",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        getValue: () => styleTarget.positionY ?? 50,
        defaultValue: 50,
        onChange: (val) => {
          styleTarget.positionY = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Image scale (Zoom)",
        desc: "Zoom in or out relative to viewport coverage (1x = standard fit).",
        min: 0.5,
        max: 2.5,
        step: 0.05,
        unit: "x",
        getValue: () => styleTarget.scale ?? 1,
        defaultValue: 1,
        onChange: (val) => {
          styleTarget.scale = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });
    } else {
      new Setting(containerEl)
        .setName("Object fit mode")
        .setDesc("How the wallpaper scales to fill the window.")
        .addDropdown((dd) =>
          dd
            .addOption("cover", "Cover viewport (cover)")
            .addOption("contain", "Fit inside viewport (contain)")
            .addOption("fill", "Stretch (fill)")
            .addOption("none", "Original size (none)")
            .setValue(styleTarget.objectFit || "cover")
            .onChange(async (val) => {
              styleTarget.objectFit = val as ObjectFitMode;
              await this.plugin.saveSettings();
              this.plugin.refreshStylesOnly();
            })
        );
    }

    if (settings.renderMode === "overlay") {
      this.addSliderWithReset(containerEl, {
        name: "Overlay layer order (z-index)",
        desc: "Only applies in Overlay mode.",
        min: -10,
        max: 100,
        step: 1,
        unit: "",
        getValue: () => styleTarget.overlayZIndex ?? 5,
        defaultValue: 5,
        onChange: (val) => {
          styleTarget.overlayZIndex = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });
    }

    this.addSliderWithReset(containerEl, {
      name: "Video playback speed",
      desc: "Applies to .mp4 / .webm video wallpapers (0.25x – 2.0x).",
      min: 0.25,
      max: 2,
      step: 0.25,
      unit: "x",
      getValue: () => styleTarget.playbackSpeed ?? 1,
      defaultValue: 1,
      onChange: (val) => {
        styleTarget.playbackSpeed = val;
        this.plugin.debouncedSave();
        this.plugin.refreshStylesOnly();
      },
    });

    this.addSliderWithReset(containerEl, {
      name: "Smooth transition (Crossfade)",
      desc: "Fade duration in milliseconds when switching wallpapers.",
      min: 0,
      max: 2000,
      step: 100,
      unit: "ms",
      getValue: () => settings.transitionDurationMs ?? 700,
      defaultValue: DEFAULT_SETTINGS.transitionDurationMs,
      onChange: (val) => {
        settings.transitionDurationMs = val;
        this.plugin.debouncedSave();
      },
    });

    new Setting(containerEl)
      .setName("Preserve original resolution & alpha channel (RGBA)")
      .setDesc(
        "Keeps transparent PNGs intact at full resolution when importing external files instead of compressing to JPEG."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.keepOriginalQuality).onChange(async (val) => {
          settings.keepOriginalQuality = val;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Show quick switch button in left ribbon")
      .setDesc("Adds a ribbon icon to cycle to the next wallpaper with one click.")
      .addToggle((toggle) =>
        toggle.setValue(settings.showRibbonIcon ?? true).onChange(async (val) => {
          settings.showRibbonIcon = val;
          await this.plugin.saveSettings();
          this.plugin.syncRibbonIcon();
        })
      );

    if (Platform.isMobileApp) {
      new Setting(containerEl)
        .setName("Mobile dimensions")
        .setDesc("Custom CSS width and height on mobile devices (e.g. 100vw / 100vh).")
        .addText((txt) =>
          txt
            .setPlaceholder("100vw")
            .setValue(settings.mobileBackgroundWidth)
            .onChange(async (val) => {
              settings.mobileBackgroundWidth = val.trim() || "100vw";
              await this.plugin.saveSettings();
              this.plugin.refreshStylesOnly();
            })
        )
        .addText((txt) =>
          txt
            .setPlaceholder("100vh")
            .setValue(settings.mobileBackgroundHeight)
            .onChange(async (val) => {
              settings.mobileBackgroundHeight = val.trim() || "100vh";
              await this.plugin.saveSettings();
              this.plugin.refreshStylesOnly();
            })
        );
    }
  }

  renderScheduleTab(containerEl: HTMLElement): void {
    const { settings } = this.plugin;

    new Setting(containerEl)
      .setName("Schedule & rotation mode")
      .setDesc("Choose how wallpapers switch or rotate automatically.")
      .addDropdown((dd) =>
        dd
          .addOption("auto-rotate", "Auto-rotate (Folder or Playlist)")
          .addOption("static", "Static (Single wallpaper)")
          .addOption("day-night", "Day & Night")
          .addOption("weekly", "Weekly (Monday to Sunday)")
          .setValue(settings.scheduleMode)
          .onChange(async (val) => {
            settings.scheduleMode = val as ScheduleMode;
            settings.previewSlot = "off";
            await this.plugin.saveSettings();
            this.plugin.restartScheduleTimer();
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
      );

    if (settings.scheduleMode === "auto-rotate") {
      new Setting(containerEl)
        .setName("Wallpaper collection source")
        .setDesc(
          "Reading directly from a Vault folder avoids duplicating files and preserves 100% PNG sharpness."
        )
        .addDropdown((dd) =>
          dd
            .addOption("vault-folder", "Vault folder (Direct)")
            .addOption("imported-list", "Imported external folder")
            .setValue(settings.autoRotate.sourceMode)
            .onChange(async (val) => {
              settings.autoRotate.sourceMode = val as AutoRotateSourceMode;
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
              this.display();
            })
        );

      if (settings.autoRotate.sourceMode === "vault-folder") {
        const folderSetting = new Setting(containerEl)
          .setName("Vault folder path")
          .setDesc("Example: Assets/Backgrounds");

        const countSpan = folderSetting.descEl.createDiv({
          cls: "better-bg-folder-count",
          text: "Checking folder...",
        });

        const updateCount = async (pathStr: string): Promise<void> => {
          const found = await listVaultFolderMedia(
            this.app,
            pathStr,
            settings.autoRotate.includeSubfolders
          );
          countSpan.setText(
            found.length > 0
              ? `${found.length} wallpapers found and ready to rotate.`
              : "No supported images or videos found at this path."
          );
        };
        void updateCount(settings.autoRotate.vaultFolderPath);

        folderSetting.addText((txt) =>
          txt
            .setPlaceholder("Assets/Backgrounds")
            .setValue(settings.autoRotate.vaultFolderPath)
            .onChange(async (val) => {
              settings.autoRotate.vaultFolderPath = val.trim();
              await this.plugin.saveSettings();
              await updateCount(settings.autoRotate.vaultFolderPath);
            })
        );

        folderSetting.addButton((btn) =>
          btn.setButtonText("Apply").onClick(async () => {
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
        );

        new Setting(containerEl)
          .setName("Include subfolders")
          .setDesc("Recursively scan subdirectories inside the selected folder.")
          .addToggle((toggle) =>
            toggle.setValue(settings.autoRotate.includeSubfolders).onChange(async (val) => {
              settings.autoRotate.includeSubfolders = val;
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
              this.display();
            })
          );
      } else {
        new Setting(containerEl)
          .setName("Import external folder")
          .setDesc("Select any folder on your computer to import its images/videos.")
          .addButton((btn) =>
            btn
              .setIcon("folder")
              .setButtonText("Select folder")
              .setCta()
              .onClick(async (evt) => {
                const target = evt.currentTarget as HTMLElement | null;
                const doc = target?.ownerDocument ?? document;
                const files = await pickExternalFolderFiles(doc);
                if (!files || files.length === 0) return;
                settings.slots = settings.slots.slice(0, 10);
                let added = 0;
                for (const file of files) {
                  const imported = await importExternalFileToPlugin(
                    this.plugin,
                    file,
                    "autoRotate"
                  );
                  if (imported) {
                    settings.slots.push(
                      createWallpaperSlot(settings.slots.length, {
                        path: imported.path,
                        sourceType: imported.sourceType,
                        mediaType: imported.mediaType,
                      })
                    );
                    added++;
                  }
                }
                new Notice(`Imported ${added} wallpapers.`);
                await this.plugin.saveSettings();
                await this.plugin.refreshAllWindows("current");
                this.display();
              })
          )
          .addButton((btn) =>
            btn.setButtonText("Add file").onClick(async (evt) => {
              const target = evt.currentTarget as HTMLElement | null;
              const doc = target?.ownerDocument ?? document;
              const file = await pickSingleExternalFile(doc);
              if (!file) return;
              const imported = await importExternalFileToPlugin(this.plugin, file, "autoRotate");
              if (!imported) return;
              settings.slots.push(
                createWallpaperSlot(settings.slots.length, {
                  path: imported.path,
                  sourceType: imported.sourceType,
                  mediaType: imported.mediaType,
                })
              );
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
              this.display();
            })
          );

        const importedItems = settings.slots.slice(10);
        importedItems.forEach((slot, offset) => {
          const realIdx = 10 + offset;
          new Setting(containerEl)
            .setName(getBasename(slot.path) || `Wallpaper #${offset + 1}`)
            .setDesc(slot.path)
            .addExtraButton((btn) =>
              btn
                .setIcon("trash")
                .setTooltip("Remove from rotation")
                .onClick(async () => {
                  settings.slots.splice(realIdx, 1);
                  settings.slots = settings.slots.map((s, idx) => ({ ...s, index: idx }));
                  await this.plugin.saveSettings();
                  this.display();
                })
            );
        });
      }

      new Setting(containerEl)
        .setName("Shuffle order")
        .setDesc("Pick a random wallpaper on each rotation instead of sequential order.")
        .addToggle((toggle) =>
          toggle.setValue(settings.autoRotate.shuffle).onChange(async (val) => {
            settings.autoRotate.shuffle = val;
            await this.plugin.saveSettings();
          })
        );

      new Setting(containerEl)
        .setName("Switch wallpaper on note open")
        .setDesc("Automatically switch to a new wallpaper whenever you open another file.")
        .addToggle((toggle) =>
          toggle.setValue(settings.autoRotate.changeOnNoteOpen).onChange(async (val) => {
            settings.autoRotate.changeOnNoteOpen = val;
            await this.plugin.saveSettings();
          })
        );

      new Setting(containerEl)
        .setName("Rotation interval")
        .setDesc("How often the wallpaper switches automatically.")
        .addDropdown((dd) =>
          dd
            .addOptions(WALLPAPER_INTERVALS)
            .setValue(
              settings.autoRotate.isCustomInterval
                ? "custom"
                : settings.autoRotate.intervalCheckTime
            )
            .onChange(async (val) => {
              if (val === "custom") {
                settings.autoRotate.isCustomInterval = true;
              } else {
                settings.autoRotate.isCustomInterval = false;
                settings.autoRotate.intervalCheckTime = val;
                this.plugin.restartScheduleTimer();
              }
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (settings.autoRotate.isCustomInterval) {
        let draftTime = settings.autoRotate.intervalCheckTime || "00:30";
        new Setting(containerEl)
          .setName("Custom interval (HH:MM)")
          .setDesc("Example: 00:15 for 15 minutes, or 01:30 for 1 hour 30 minutes.")
          .addText((txt) =>
            txt
              .setPlaceholder("00:30")
              .setValue(draftTime)
              .onChange((val) => {
                draftTime = val.trim();
              })
          )
          .addButton((btn) =>
            btn
              .setButtonText("Save interval")
              .setCta()
              .onClick(async () => {
                if (!isValidTimeFormat(draftTime)) {
                  new Notice("Invalid format. Use HH:MM (e.g. 00:25).");
                  return;
                }
                settings.autoRotate.intervalCheckTime = draftTime;
                await this.plugin.saveSettings();
                this.plugin.restartScheduleTimer();
                new Notice(`Interval updated to ${draftTime}.`);
              })
          );
      }
    } else if (settings.scheduleMode === "day-night") {
      this.renderSlotAssigner(containerEl, 1, "Day Wallpaper", "dayNight");
      this.renderSlotAssigner(containerEl, 2, "Night Wallpaper", "dayNight");

      let dayDraft = settings.dayNight.dayStartTime;
      let nightDraft = settings.dayNight.nightStartTime;
      new Setting(containerEl)
        .setName("Day & Night start times (HH:MM)")
        .setDesc("First input: Day start · Second input: Night start.")
        .addText((t) =>
          t
            .setPlaceholder("08:00")
            .setValue(dayDraft)
            .onChange((v) => {
              dayDraft = v.trim();
            })
        )
        .addText((t) =>
          t
            .setPlaceholder("20:00")
            .setValue(nightDraft)
            .onChange((v) => {
              nightDraft = v.trim();
            })
        )
        .addButton((btn) =>
          btn
            .setButtonText("Apply")
            .setCta()
            .onClick(async () => {
              if (!isValidTimeFormat(dayDraft) || !isValidTimeFormat(nightDraft)) {
                new Notice("Use HH:MM format (e.g. 08:00 and 20:00).");
                return;
              }
              settings.dayNight.dayStartTime = dayDraft;
              settings.dayNight.nightStartTime = nightDraft;
              await this.plugin.saveSettings();
              this.plugin.restartScheduleTimer();
              await this.plugin.refreshAllWindows("current");
              new Notice("Day/Night schedule applied.");
            })
        );
    } else if (settings.scheduleMode === "weekly") {
      for (const day of DAYS_OF_WEEK) {
        this.renderSlotAssigner(containerEl, day.slotIndex, `${day.label} Wallpaper`, "weekly");
      }
    }

    if (settings.scheduleMode === "day-night" || settings.scheduleMode === "weekly") {
      new Setting(containerEl)
        .setName("Schedule preview")
        .setDesc("Temporarily preview a specific scheduled slot.")
        .addDropdown((dd) =>
          dd
            .addOptions(SCHEDULE_PREVIEW_OPTIONS)
            .setValue(settings.previewSlot || "off")
            .onChange(async (val) => {
              settings.previewSlot = val;
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
            })
        );
    }
  }

  renderSlotAssigner(
    containerEl: HTMLElement,
    slotIndex: number,
    title: string,
    subfolder: string
  ): void {
    const slot = this.plugin.settings.slots[slotIndex] ?? createWallpaperSlot(slotIndex);
    const currentDesc = slot.path ? getBasename(slot.path) : "Not assigned";

    new Setting(containerEl)
      .setName(title)
      .setDesc(`Current: ${currentDesc}`)
      .addText((txt) =>
        txt
          .setPlaceholder("Vault path (e.g. Assets/Backgrounds/wall.png)")
          .setValue(slot.sourceType === "vault" ? slot.path : "")
          .onChange(async (val) => {
            const clean = val.trim();
            this.plugin.settings.slots[slotIndex] = {
              ...slot,
              path: clean,
              sourceType: "vault",
              mediaType: detectMediaType(clean),
            };
            await this.plugin.saveSettings();
            await this.plugin.refreshAllWindows("current");
          })
      )
      .addButton((btn) =>
        btn
          .setIcon("folder-open")
          .setTooltip("Import external file")
          .onClick(async (evt) => {
            const target = evt.currentTarget as HTMLElement | null;
            const doc = target?.ownerDocument ?? document;
            const file = await pickSingleExternalFile(doc);
            if (!file) return;
            const imported = await importExternalFileToPlugin(this.plugin, file, subfolder);
            if (!imported) return;
            this.plugin.settings.slots[slotIndex] = {
              ...slot,
              path: imported.path,
              sourceType: imported.sourceType,
              mediaType: imported.mediaType,
            };
            this.plugin.settings.history = recordHistory(
              this.plugin.settings.history,
              imported
            );
            await this.plugin.saveSettings();
            await this.plugin.refreshAllWindows("current");
            this.display();
          })
      )
      .addExtraButton((btn) =>
        btn
          .setIcon("check-circle")
          .setTooltip("Verify file")
          .onClick(async () => {
            const ok = await checkSlotExists(this.app, this.plugin.settings.slots[slotIndex]);
            new Notice(ok ? `${title}: File verified.` : `${title}: File not found.`);
          })
      );
  }

  renderReadabilityTab(containerEl: HTMLElement): void {
    const { settings } = this.plugin;

    new Setting(containerEl)
      .setName("Translucent Settings modal (live preview)")
      .setDesc(
        "Makes this Settings window semi-transparent so you can preview changes to notes, PDFs, and sidebars behind it in real time."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.translucentSettingsModal ?? true).onChange(async (val) => {
          settings.translucentSettingsModal = val;
          await this.plugin.saveSettings();
          this.plugin.refreshStylesOnly();
        })
      );

    new Setting(containerEl)
      .setName("Safe mode: Keep PDFs, images, tables & code blocks 100% opaque")
      .setDesc(
        "Enabled: PDF pages, embedded images, and code blocks stay solid on top of the background. Disabled: they become translucent so the wallpaper shows through."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.solidEmbeddedMedia).onChange(async (val) => {
          settings.solidEmbeddedMedia = val;
          await this.plugin.saveSettings();
          this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    if (!settings.solidEmbeddedMedia) {
      this.addSliderWithReset(containerEl, {
        name: "Opacity of PDFs, images & code blocks",
        desc: "Lower values let more of the wallpaper show through PDF pages and embedded images.",
        min: 15,
        max: 95,
        step: 1,
        unit: "%",
        getValue: () => settings.embedOpacity ?? 68,
        defaultValue: 68,
        onChange: (val) => {
          settings.embedOpacity = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });
    }

    new Setting(containerEl)
      .setName("Text readability mode")
      .setDesc("Improves contrast when reading or typing over bright or detailed areas.")
      .addDropdown((dd) =>
        dd
          .addOption("text-halo", "Subtle text halo (Recommended)")
          .addOption("glass-card", "Frosted glass card around note column")
          .addOption("soft-tint", "Soft tint across note pane")
          .addOption("none", "None (100% transparent)")
          .setValue(settings.readabilityMode)
          .onChange(async (val) => {
            settings.readabilityMode = val as ReadabilityMode;
            await this.plugin.saveSettings();
            this.plugin.refreshStylesOnly();
            this.display();
          })
      );

    if (settings.readabilityMode === "glass-card" || settings.readabilityMode === "soft-tint") {
      this.addSliderWithReset(containerEl, {
        name: "Reading surface opacity",
        desc: "How solid the card or pane tint is behind your text (lower = more transparent).",
        min: 10,
        max: 95,
        step: 1,
        unit: "%",
        getValue: () => settings.glassCardOpacity ?? 65,
        defaultValue: 65,
        onChange: (val) => {
          settings.glassCardOpacity = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Reading surface backdrop blur",
        desc: "Frosted glass blur behind the note text.",
        min: 0,
        max: 24,
        step: 1,
        unit: "px",
        getValue: () => settings.glassCardBlur ?? 6,
        defaultValue: 6,
        onChange: (val) => {
          settings.glassCardBlur = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });
    }

    new Setting(containerEl)
      .setName("Translucent sidebars, tab bar & status bar")
      .setDesc(
        "Applies a single-layer frosted glass effect to left/right sidebars, ribbon, tab header, and status bar."
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.translucentSidebars).onChange(async (val) => {
          settings.translucentSidebars = val;
          await this.plugin.saveSettings();
          this.plugin.refreshStylesOnly();
          this.display();
        })
      );

    if (settings.translucentSidebars) {
      this.addSliderWithReset(containerEl, {
        name: "Sidebar opacity",
        desc: "0% = fully transparent · 35% = subtle glass · 85% = nearly solid.",
        min: 0,
        max: 95,
        step: 1,
        unit: "%",
        getValue: () => settings.sidebarOpacity ?? 35,
        defaultValue: 35,
        onChange: (val) => {
          settings.sidebarOpacity = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });

      this.addSliderWithReset(containerEl, {
        name: "Sidebar backdrop blur",
        desc: "Frosted glass blur applied behind sidebars.",
        min: 0,
        max: 24,
        step: 1,
        unit: "px",
        getValue: () => settings.sidebarBlur ?? 6,
        defaultValue: 6,
        onChange: (val) => {
          settings.sidebarBlur = val;
          this.plugin.debouncedSave();
          this.plugin.refreshStylesOnly();
        },
      });
    }

    let pickerReset: ((value: string) => void) | null = null;
    new Setting(containerEl)
      .setName("Custom base color behind wallpaper")
      .setDesc(
        "Optional: set #000000 to match pure black images, or reset to use your theme's native background."
      )
      .addColorPicker((picker) => {
        pickerReset = (val: string) => picker.setValue(val);
        picker
          .setValue(settings.customBaseColor || "#1e1e1e")
          .onChange(async (val) => {
            settings.customBaseColor = val;
            await this.plugin.saveSettings();
            this.plugin.refreshStylesOnly();
          });
      })
      .addExtraButton((btn) =>
        btn
          .setIcon("rotate-ccw")
          .setTooltip("Use native theme color")
          .onClick(async () => {
            settings.customBaseColor = "";
            pickerReset?.("#1e1e1e");
            await this.plugin.saveSettings();
            this.plugin.refreshStylesOnly();
          })
      );

    new Setting(containerEl).setName("Modal windows").setHeading();

    new Setting(containerEl)
      .setName("Modal backdrop effect")
      .setDesc("Backdrop style behind command palette and modal dialogs.")
      .addDropdown((dd) =>
        dd
          .addOption("blur+dim", "Blur + Dim")
          .addOption("blur", "Blur only")
          .addOption("dim", "Dim only")
          .addOption("none", "None (transparent)")
          .setValue(settings.modalStyle.effect)
          .onChange(async (val) => {
            settings.modalStyle.effect = val as ModalEffect;
            await this.plugin.saveSettings();
            this.plugin.refreshStylesOnly();
            this.display();
          })
      );

    if (settings.modalStyle.effect !== "none") {
      if (settings.modalStyle.effect.includes("blur")) {
        this.addSliderWithReset(containerEl, {
          name: "Modal backdrop blur",
          desc: "Blur intensity behind modal dialogs.",
          min: 0,
          max: 24,
          step: 1,
          unit: "px",
          getValue: () => settings.modalStyle.blurRadius ?? 6,
          defaultValue: 6,
          onChange: (val) => {
            settings.modalStyle.blurRadius = val;
            this.plugin.debouncedSave();
            this.plugin.refreshStylesOnly();
          },
        });
      }
      if (settings.modalStyle.effect.includes("dim")) {
        this.addSliderWithReset(containerEl, {
          name: "Modal backdrop dim",
          desc: "How dark the backdrop becomes behind modal dialogs.",
          min: 0,
          max: 95,
          step: 5,
          unit: "%",
          getValue: () => Math.round((settings.modalStyle.dimOpacity ?? 0.45) * 100),
          defaultValue: 45,
          onChange: (val) => {
            settings.modalStyle.dimOpacity = val / 100;
            this.plugin.debouncedSave();
            this.plugin.refreshStylesOnly();
          },
        });
      }
    }

    new Setting(containerEl)
      .setName("Extra CSS variables (Advanced)")
      .setDesc("Optional: force specific theme CSS variables (e.g. --col-pr-background) to transparent.")
      .addButton((btn) =>
        btn.setButtonText("Add variable").onClick(async () => {
          settings.customTransparentVars.push({ attribute: "" });
          await this.plugin.saveSettings();
          this.display();
        })
      );

    if (settings.customTransparentVars.length > 0) {
      const table = containerEl.createEl("table", { cls: "better-bg-var-table" });
      settings.customTransparentVars.forEach((entry, idx) => {
        const row = table.createEl("tr");
        const cellInput = row.createEl("td");
        new Setting(cellInput).addText((txt) =>
          txt
            .setPlaceholder("--my-css-var")
            .setValue(entry.attribute)
            .onChange(async (val) => {
              const targetEntry = settings.customTransparentVars[idx];
              if (targetEntry) {
                targetEntry.attribute = val.trim();
              }
              await this.plugin.saveSettings();
              this.plugin.refreshStylesOnly();
            })
        );
        const cellDel = row.createEl("td", { cls: "better-bg-var-del-cell" });
        new Setting(cellDel).addExtraButton((btn) =>
          btn.setIcon("trash").onClick(async () => {
            settings.customTransparentVars.splice(idx, 1);
            await this.plugin.saveSettings();
            this.plugin.refreshStylesOnly();
            this.display();
          })
        );
      });
    }
  }

  renderRulesTab(containerEl: HTMLElement): void {
    const { settings } = this.plugin;
    const rules = settings.contextRules;
    const propName = (rules.frontmatterProperty || "background").trim() || "background";

    const createStatusUpdater = (
      card: HTMLElement,
      getPath: () => string,
      getSourceType: () => "vault" | "config",
      getMediaType: () => string,
      scopeLabel: string,
      getNotePath?: () => string
    ): { statusEl: HTMLElement; updateStatus: () => Promise<void> } => {
      const statusEl = card.createEl("div", { cls: "better-bg-rule-status" });
      const updateStatus = async (): Promise<void> => {
        const notePath = getNotePath ? normalizeFolderPath(getNotePath()) : "";
        let emptyNoteWarning = "";
        if (notePath) {
          const abstract = this.app.vault.getAbstractFileByPath(notePath);
          if (abstract instanceof TFile && (abstract.stat?.size ?? 1) === 0) {
            emptyNoteWarning =
              " (Note file is empty — check if you meant a copy in a subfolder)";
          }
        }

        const wp = getPath().trim();
        if (!wp) {
          statusEl.setText(`No wallpaper set yet.${emptyNoteWarning}`);
          statusEl.className = "better-bg-rule-status better-bg-muted-note";
          return;
        }
        const lower = wp.toLowerCase();
        if (lower === "none" || lower === "off") {
          statusEl.setText(`Valid: hides wallpaper on this ${scopeLabel}.${emptyNoteWarning}`);
          statusEl.className = "better-bg-rule-status is-valid";
          return;
        }
        const exists = await checkSlotExists(this.app, {
          path: wp,
          sourceType: getSourceType(),
        });
        if (exists) {
          statusEl.setText(`Valid (${getMediaType()}): ${getBasename(wp)}${emptyNoteWarning}`);
          statusEl.className = "better-bg-rule-status is-valid";
        } else {
          statusEl.setText(`File not found: ${wp}${emptyNoteWarning}`);
          statusEl.className = "better-bg-rule-status is-missing";
        }
      };
      return { statusEl, updateStatus };
    };

    // --- Section 1: Per-note rules (fuzzy search picker) ---
    new Setting(containerEl).setName("Per-note wallpapers").setHeading();

    const noteDesc =
      !rules.enableNoteRules && rules.noteRules.length > 0
        ? `Assign custom wallpapers to specific notes (${rules.noteRules.length} saved rule(s) — currently paused).`
        : "Assign custom wallpapers to specific notes using fuzzy search. Per-note rules take priority over frontmatter, folder rules, and global rotation.";

    new Setting(containerEl)
      .setName("Enable per-note wallpapers")
      .setDesc(noteDesc)
      .addToggle((toggle) =>
        toggle.setValue(rules.enableNoteRules).onChange(async (val) => {
          rules.enableNoteRules = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshAllWindows("current");
          this.display();
        })
      );

    if (rules.enableNoteRules) {
      new Setting(containerEl)
        .setName("Note rules")
        .setDesc("Search any note in your vault or add the currently open note.")
        .addButton((btn) =>
          btn.setButtonText("Use current note").onClick(async () => {
            const activeFile = this.plugin.getActiveFileForWindow(window);
            if (!activeFile) {
              new Notice("Open a note first.");
              return;
            }
            const norm = normalizeFolderPath(activeFile.path);
            const existing = rules.noteRules.find(
              (r) => normalizeFolderPath(r.notePath) === norm
            );
            if (existing) {
              new Notice(`"${activeFile.basename}" already has a rule.`);
              this.display();
              return;
            }
            rules.noteRules.unshift(createNoteWallpaperRule({ notePath: activeFile.path }));
            await this.plugin.saveSettings();
            this.display();
          })
        )
        .addButton((btn) =>
          btn
            .setButtonText("Select note & add rule")
            .setCta()
            .onClick(() => {
              new NoteSuggestModal(this.app, (file) => {
                void (async () => {
                  const norm = normalizeFolderPath(file.path);
                  const existing = rules.noteRules.find(
                    (r) => normalizeFolderPath(r.notePath) === norm
                  );
                  if (existing) {
                    new Notice(`"${file.basename}" already has a rule.`);
                    this.display();
                    return;
                  }
                  rules.noteRules.unshift(createNoteWallpaperRule({ notePath: file.path }));
                  await this.plugin.saveSettings();
                  this.display();
                })();
              }).open();
            })
        );

      if (rules.noteRules.length === 0) {
        containerEl.createEl("p", {
          cls: "better-bg-muted-note",
          text: 'No per-note rules yet. Click "Select note & add rule" to search and choose a note.',
        });
      } else {
        rules.noteRules.forEach((rule, idx) => {
          const card = containerEl.createDiv({ cls: "better-bg-rule-card" });
          const noteLabel = getBasename(rule.notePath) || "(No note selected)";

          const headerSetting = new Setting(card)
            .setName(`Note: ${noteLabel}`)
            .setDesc(rule.notePath || "Choose a note below")
            .addToggle((toggle) =>
              toggle
                .setTooltip("Enable or disable this rule")
                .setValue(rule.enabled)
                .onChange(async (val) => {
                  rule.enabled = val;
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                })
            )
            .addExtraButton((btn) =>
              btn
                .setIcon("trash")
                .setTooltip("Delete note rule")
                .onClick(async () => {
                  rules.noteRules.splice(idx, 1);
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                  this.display();
                })
            );
          headerSetting.settingEl.classList.add("better-bg-rule-header");

          new Setting(card)
            .setName("Target note")
            .setDesc("Select or update the note for this wallpaper.")
            .addText((txt) =>
              txt
                .setPlaceholder("Folder/My Note.md")
                .setValue(rule.notePath)
                .onChange(async (val) => {
                  rule.notePath = normalizeFolderPath(val);
                  headerSetting.setName(`Note: ${getBasename(rule.notePath) || "(No note selected)"}`);
                  headerSetting.setDesc(rule.notePath || "Choose a note below");
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                })
            )
            .addButton((btn) =>
              btn.setButtonText("Search note").onClick(() => {
                new NoteSuggestModal(this.app, (file) => {
                  void (async () => {
                    rule.notePath = file.path;
                    await this.plugin.saveSettings();
                    await this.plugin.refreshAllWindows("current");
                    this.display();
                  })();
                }).open();
              })
            );

          const { statusEl, updateStatus } = createStatusUpdater(
            card,
            () => rule.wallpaperPath,
            () => rule.sourceType,
            () => rule.mediaType,
            "note",
            () => rule.notePath
          );

          new Setting(card)
            .setName("Wallpaper")
            .setDesc('Pick from vault, import an external file, or set "none" to hide.')
            .addText((txt) =>
              txt
                .setPlaceholder("Assets/bg.jpg or none")
                .setValue(rule.wallpaperPath)
                .onChange(async (val) => {
                  const cleaned = val.trim();
                  rule.wallpaperPath = cleaned;
                  rule.sourceType = cleaned.startsWith("plugins/") ? "config" : "vault";
                  rule.mediaType = detectMediaType(cleaned);
                  await this.plugin.saveSettings();
                  await updateStatus();
                  await this.plugin.refreshAllWindows("current");
                })
            )
            .addButton((btn) =>
              btn.setButtonText("Pick from vault").onClick(() => {
                new VaultMediaSuggestModal(this.app, (mediaFile) => {
                  void (async () => {
                    rule.wallpaperPath = mediaFile.path;
                    rule.sourceType = "vault";
                    rule.mediaType = detectMediaType(mediaFile.path);
                    await this.plugin.saveSettings();
                    await this.plugin.refreshAllWindows("current");
                    this.display();
                  })();
                }).open();
              })
            )
            .addButton((btn) =>
              btn.setButtonText("Import file").onClick(async (evt) => {
                const target = evt.currentTarget as HTMLElement | null;
                const doc = target?.ownerDocument ?? document;
                const file = await pickSingleExternalFile(doc);
                if (!file) return;
                const imported = await importExternalFileToPlugin(this.plugin, file, "notes");
                if (!imported) return;
                rule.wallpaperPath = imported.path;
                rule.sourceType = imported.sourceType;
                rule.mediaType = imported.mediaType;
                await this.plugin.saveSettings();
                await this.plugin.refreshAllWindows("current");
                this.display();
              })
            )
            .addButton((btn) =>
              btn.setButtonText('Hide ("none")').onClick(async () => {
                rule.wallpaperPath = "none";
                rule.sourceType = "vault";
                rule.mediaType = "image";
                await this.plugin.saveSettings();
                await this.plugin.refreshAllWindows("current");
                this.display();
              })
            );

          new Setting(card)
            .setName("Opacity override (%)")
            .setDesc("Optional (0-100). Leave blank to use the global opacity.")
            .addText((txt) =>
              txt
                .setPlaceholder("Global")
                .setValue(rule.opacity !== undefined ? String(rule.opacity) : "")
                .onChange(async (val) => {
                  rule.opacity = parseOptionalOpacity(val);
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                })
            );

          card.appendChild(statusEl);
          void updateStatus();
        });
      }
    }

    // --- Section 2: Per-folder rules (fuzzy search picker) ---
    new Setting(containerEl).setName("Per-folder wallpapers").setHeading();

    const folderDesc =
      !rules.enableFolderRules && rules.folderRules.length > 0
        ? `Automatically switch wallpapers by folder (${rules.folderRules.length} saved rule(s) — currently paused).`
        : "Automatically switch wallpapers based on the active note's folder. The deepest matching folder rule wins.";

    new Setting(containerEl)
      .setName("Enable per-folder wallpapers")
      .setDesc(folderDesc)
      .addToggle((toggle) =>
        toggle.setValue(rules.enableFolderRules).onChange(async (val) => {
          rules.enableFolderRules = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshAllWindows("current");
          this.display();
        })
      );

    if (rules.enableFolderRules) {
      new Setting(containerEl)
        .setName("Folder rules")
        .setDesc('Search any folder in your vault or add the current note\'s folder. Set wallpaper to "none" to hide.')
        .addButton((btn) =>
          btn.setButtonText("Use current folder").onClick(async () => {
            const activeFile = this.plugin.getActiveFileForWindow(window);
            if (!activeFile) {
              new Notice("Open a note first.");
              return;
            }
            const normalized = getParentFolderPath(activeFile.path);
            const existing = rules.folderRules.find(
              (r) => normalizeFolderPath(r.folderPath) === normalized
            );
            if (existing) {
              new Notice(`Folder "${normalized || "/"}" already has a rule.`);
              this.display();
              return;
            }
            rules.folderRules.unshift(createFolderWallpaperRule({ folderPath: normalized }));
            await this.plugin.saveSettings();
            this.display();
          })
        )
        .addButton((btn) =>
          btn
            .setButtonText("Select folder & add rule")
            .setCta()
            .onClick(() => {
              new FolderSuggestModal(this.app, (folder) => {
                void (async () => {
                  const normalized = folder.path === "/" ? "" : normalizeFolderPath(folder.path);
                  const existing = rules.folderRules.find(
                    (r) => normalizeFolderPath(r.folderPath) === normalized
                  );
                  if (existing) {
                    new Notice(`Folder "${normalized || "/"}" already has a rule.`);
                    this.display();
                    return;
                  }
                  rules.folderRules.unshift(createFolderWallpaperRule({ folderPath: normalized }));
                  await this.plugin.saveSettings();
                  this.display();
                })();
              }).open();
            })
        );

      if (rules.folderRules.length === 0) {
        containerEl.createEl("p", {
          cls: "better-bg-muted-note",
          text: 'No folder rules yet. Click "Select folder & add rule" or run "Set wallpaper for current note\'s folder".',
        });
      } else {
        rules.folderRules.forEach((rule, idx) => {
          const card = containerEl.createDiv({ cls: "better-bg-rule-card" });

          const headerSetting = new Setting(card)
            .setName(`Folder: ${normalizeFolderPath(rule.folderPath) || "/ (vault root)"}`)
            .addToggle((toggle) =>
              toggle
                .setTooltip("Enable or disable this rule")
                .setValue(rule.enabled)
                .onChange(async (val) => {
                  rule.enabled = val;
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                })
            )
            .addExtraButton((btn) =>
              btn
                .setIcon("trash")
                .setTooltip("Delete folder rule")
                .onClick(async () => {
                  rules.folderRules.splice(idx, 1);
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                  this.display();
                })
            );
          headerSetting.settingEl.classList.add("better-bg-rule-header");

          new Setting(card)
            .setName("Folder path")
            .setDesc("Select or update the vault folder.")
            .addText((txt) =>
              txt
                .setPlaceholder("Projects/Work")
                .setValue(rule.folderPath)
                .onChange(async (val) => {
                  rule.folderPath = normalizeFolderPath(val);
                  headerSetting.setName(`Folder: ${rule.folderPath || "/ (vault root)"}`);
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                })
            )
            .addButton((btn) =>
              btn.setButtonText("Search folder").onClick(() => {
                new FolderSuggestModal(this.app, (folder) => {
                  void (async () => {
                    rule.folderPath = folder.path === "/" ? "" : normalizeFolderPath(folder.path);
                    await this.plugin.saveSettings();
                    await this.plugin.refreshAllWindows("current");
                    this.display();
                  })();
                }).open();
              })
            );

          const { statusEl, updateStatus } = createStatusUpdater(
            card,
            () => rule.wallpaperPath,
            () => rule.sourceType,
            () => rule.mediaType,
            "folder"
          );

          new Setting(card)
            .setName("Wallpaper")
            .setDesc('Pick from vault, import an external file, or set "none" to hide.')
            .addText((txt) =>
              txt
                .setPlaceholder("Assets/bg.jpg or none")
                .setValue(rule.wallpaperPath)
                .onChange(async (val) => {
                  const cleaned = val.trim();
                  rule.wallpaperPath = cleaned;
                  rule.sourceType = cleaned.startsWith("plugins/") ? "config" : "vault";
                  rule.mediaType = detectMediaType(cleaned);
                  await this.plugin.saveSettings();
                  await updateStatus();
                  await this.plugin.refreshAllWindows("current");
                })
            )
            .addButton((btn) =>
              btn.setButtonText("Pick from vault").onClick(() => {
                new VaultMediaSuggestModal(this.app, (mediaFile) => {
                  void (async () => {
                    rule.wallpaperPath = mediaFile.path;
                    rule.sourceType = "vault";
                    rule.mediaType = detectMediaType(mediaFile.path);
                    await this.plugin.saveSettings();
                    await this.plugin.refreshAllWindows("current");
                    this.display();
                  })();
                }).open();
              })
            )
            .addButton((btn) =>
              btn.setButtonText("Import file").onClick(async (evt) => {
                const target = evt.currentTarget as HTMLElement | null;
                const doc = target?.ownerDocument ?? document;
                const file = await pickSingleExternalFile(doc);
                if (!file) return;
                const imported = await importExternalFileToPlugin(this.plugin, file, "folders");
                if (!imported) return;
                rule.wallpaperPath = imported.path;
                rule.sourceType = imported.sourceType;
                rule.mediaType = imported.mediaType;
                await this.plugin.saveSettings();
                await this.plugin.refreshAllWindows("current");
                this.display();
              })
            )
            .addButton((btn) =>
              btn.setButtonText('Hide ("none")').onClick(async () => {
                rule.wallpaperPath = "none";
                rule.sourceType = "vault";
                rule.mediaType = "image";
                await this.plugin.saveSettings();
                await this.plugin.refreshAllWindows("current");
                this.display();
              })
            );

          new Setting(card)
            .setName("Include subfolders")
            .setDesc("Apply this wallpaper to nested subfolders unless a deeper rule matches.")
            .addToggle((toggle) =>
              toggle.setValue(rule.includeSubfolders).onChange(async (val) => {
                rule.includeSubfolders = val;
                await this.plugin.saveSettings();
                await this.plugin.refreshAllWindows("current");
              })
            );

          new Setting(card)
            .setName("Opacity override (%)")
            .setDesc("Optional (0-100). Leave blank to use the global opacity.")
            .addText((txt) =>
              txt
                .setPlaceholder("Global")
                .setValue(rule.opacity !== undefined ? String(rule.opacity) : "")
                .onChange(async (val) => {
                  rule.opacity = parseOptionalOpacity(val);
                  await this.plugin.saveSettings();
                  await this.plugin.refreshAllWindows("current");
                })
            );

          card.appendChild(statusEl);
          void updateStatus();
        });
      }
    }

    // --- Section 3: Advanced YAML frontmatter overrides ---
    new Setting(containerEl).setName("YAML frontmatter overrides (Advanced)").setHeading();

    new Setting(containerEl)
      .setName("Enable YAML frontmatter overrides")
      .setDesc(
        `Allow notes to specify "${propName}:" directly in YAML frontmatter (supports paths, wikilinks, or "none").`
      )
      .addToggle((toggle) =>
        toggle.setValue(rules.enableFrontmatter).onChange(async (val) => {
          rules.enableFrontmatter = val;
          await this.plugin.saveSettings();
          await this.plugin.refreshAllWindows("current");
          this.display();
        })
      );

    if (rules.enableFrontmatter) {
      new Setting(containerEl)
        .setName("Frontmatter property")
        .setDesc(
          `Supports vault paths (Assets/bg.jpg), wikilinks ([[bg.jpg]]), or "none" to hide. Optional "${propName}-opacity: 0-100" overrides opacity.`
        )
        .addText((txt) =>
          txt
            .setPlaceholder("background")
            .setValue(rules.frontmatterProperty)
            .onChange(async (val) => {
              rules.frontmatterProperty = val.trim() || "background";
              await this.plugin.saveSettings();
              await this.plugin.refreshAllWindows("current");
            })
        );
    }
  }

  renderHistoryTab(containerEl: HTMLElement): void {
    const { settings } = this.plugin;
    if (!settings.history || settings.history.length === 0) {
      containerEl.createEl("p", {
        cls: "better-bg-muted-note",
        text: "No recent wallpapers yet. As you rotate or select wallpapers, they will appear here for quick one-click switching.",
      });
      return;
    }

    for (const item of settings.history) {
      new Setting(containerEl)
        .setName(item.fileName || getBasename(item.path))
        .setDesc(`${item.sourceType === "vault" ? "Vault" : "Imported"}: ${item.path}`)
        .addButton((btn) =>
          btn.setButtonText("Use now").onClick(async () => {
            const baseSlot = settings.slots[0] ?? createWallpaperSlot(0);
            settings.slots[0] = {
              ...baseSlot,
              path: item.path,
              sourceType: item.sourceType,
              mediaType: item.mediaType,
            };
            settings.currentWallpaper = { ...settings.slots[0] };
            await this.plugin.saveSettings();
            await this.plugin.applySpecificSlot(settings.currentWallpaper);
            this.display();
          })
        );
    }
  }
}
