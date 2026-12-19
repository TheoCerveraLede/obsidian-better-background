export const Platform = {
  isMobileApp: false,
};

export interface CommandDefinition {
  id: string;
  name: string;
  callback?: () => void;
}

export class Notice {
  message: string;
  static history: string[] = [];

  constructor(message: string) {
    this.message = message;
    Notice.history.push(message);
  }
}

export class TAbstractFile {
  path = "";
  name = "";
}

export class TFile extends TAbstractFile {
  basename = "";
  extension = "";
  stat?: { size: number };
  parent?: TFolder | null;
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
}

export function normalizePath(input: string): string {
  return input.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/\/$/, "") || "/";
}

export function debounce<T extends (...args: unknown[]) => void>(
  fn: T,
  waitMs = 0
): T & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const wrapped = ((...args: unknown[]) => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, waitMs);
  }) as T & { cancel: () => void };
  wrapped.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return wrapped;
}

export interface PluginManifest {
  id: string;
  name?: string;
  version?: string;
}

export interface App {
  vault: {
    configDir: string;
    getAbstractFileByPath(path: string): TAbstractFile | null;
    getAllLoadedFiles(): TAbstractFile[];
    getFiles(): TFile[];
    getResourcePath(file: TFile): string;
    on(event: string, cb: (...args: unknown[]) => void): { unload: () => void };
    adapter: {
      exists(path: string): Promise<boolean>;
      getResourcePath(path: string): string;
      list(path: string): Promise<{ files: string[]; folders: string[] }>;
      mkdir(path: string): Promise<void>;
      writeBinary(path: string, data: ArrayBuffer): Promise<void>;
    };
  };
  workspace: {
    onLayoutReady(cb: () => void): void;
    getActiveFile(): TFile | null;
    iterateAllLeaves(
      cb: (leaf: {
        view?: {
          containerEl?: { ownerDocument?: Document };
          file?: TFile | null;
          getViewType?: () => string;
        };
      }) => void
    ): void;
    on(event: string, cb: (...args: unknown[]) => void): { unload: () => void };
  };
  metadataCache: {
    getFileCache(file: TFile): { frontmatter?: Record<string, unknown> } | null;
    getFirstLinkpathDest(linkpath: string, sourcePath: string): TFile | null;
    on(event: string, cb: (...args: unknown[]) => void): { unload: () => void };
  };
  fileManager: {
    processFrontMatter(file: TFile, fn: (frontmatter: Record<string, unknown>) => void): Promise<void>;
  };
}

export class Plugin {
  app: App;
  manifest: PluginManifest;
  commands: Map<string, CommandDefinition> = new Map();
  settingTabs: unknown[] = [];
  ribbonIcons: Array<{ icon: string; title: string; cb: () => void; el: HTMLElement }> = [];
  private registeredEvents: Array<{ unload: () => void }> = [];
  private storedData: unknown = null;

  constructor(app: App, manifest: PluginManifest) {
    this.app = app;
    this.manifest = manifest;
  }

  addSettingTab(tab: unknown): void {
    this.settingTabs.push(tab);
  }

  addRibbonIcon(icon: string, title: string, cb: () => void): HTMLElement {
    const el = document.createElement("div");
    el.className = "side-dock-ribbon-action";
    this.ribbonIcons.push({ icon, title, cb, el });
    return el;
  }

  addCommand(command: CommandDefinition): CommandDefinition {
    this.commands.set(command.id, command);
    return command;
  }

  registerEvent(eventRef: { unload: () => void }): void {
    this.registeredEvents.push(eventRef);
  }

  async loadData(): Promise<unknown> {
    return this.storedData;
  }

  async saveData(data: unknown): Promise<void> {
    this.storedData = structuredClone(data);
  }

  setStoredData(data: unknown): void {
    this.storedData = data;
  }

  unload(): void {
    for (const ref of this.registeredEvents) {
      ref.unload();
    }
    this.registeredEvents = [];
  }
}

export class PluginSettingTab {
  app: App;
  plugin: Plugin;
  containerEl: HTMLElement;

  constructor(app: App, plugin: Plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = document.createElement("div");
  }
}

export class Setting {
  constructor(_containerEl: HTMLElement) {}
  setName(_name: string): this {
    return this;
  }
  setDesc(_desc: string): this {
    return this;
  }
  setHeading(): this {
    return this;
  }
}

export interface FuzzyMatch<T> {
  item: T;
  match: { score: number; matches: Array<[number, number]> };
}

export abstract class FuzzySuggestModal<T> {
  app: App;
  placeholder = "";

  constructor(app: App) {
    this.app = app;
  }

  setPlaceholder(text: string): this {
    this.placeholder = text;
    return this;
  }

  open(): void {}
  close(): void {}

  abstract getItems(): T[];
  abstract getItemText(item: T): string;
  abstract onChooseItem(item: T, evt: MouseEvent | KeyboardEvent): void;
}
