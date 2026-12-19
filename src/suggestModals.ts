// src/suggestModals.ts
import { App, FuzzyMatch, FuzzySuggestModal, TFile, TFolder } from "obsidian";
import { detectMediaType, isSupportedMediaPath } from "./mediaUtils";

const NOTE_EXTENSIONS = new Set(["md", "pdf", "canvas"]);

export class NoteSuggestModal extends FuzzySuggestModal<TFile> {
  private readonly onSelect: (file: TFile) => void;

  constructor(app: App, onSelect: (file: TFile) => void) {
    super(app);
    this.onSelect = onSelect;
    this.setPlaceholder("Search for a note to assign a wallpaper...");
  }

  getItems(): TFile[] {
    const allFiles = this.app.vault.getFiles();
    const notes = allFiles.filter((file) =>
      NOTE_EXTENSIONS.has(file.extension.toLowerCase())
    );
    const list = notes.length > 0 ? notes : allFiles;
    const activePath = this.app.workspace.getActiveFile()?.path ?? null;

    return list.slice().sort((a, b) => {
      const aActive = activePath !== null && a.path === activePath;
      const bActive = activePath !== null && b.path === activePath;
      if (aActive !== bActive) return aActive ? -1 : 1;

      const aEmpty = (a.stat?.size ?? 1) === 0;
      const bEmpty = (b.stat?.size ?? 1) === 0;
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;

      return a.path.localeCompare(b.path);
    });
  }

  getItemText(file: TFile): string {
    return `${file.basename} ${file.path}`;
  }

  renderSuggestion(match: FuzzyMatch<TFile>, el: HTMLElement): void {
    const file = match.item;
    const activePath = this.app.workspace.getActiveFile()?.path ?? null;
    const isActive = activePath !== null && file.path === activePath;
    const isEmpty = (file.stat?.size ?? 1) === 0;
    const folderLabel =
      file.parent && file.parent.path && file.parent.path !== "/"
        ? file.parent.path
        : "Vault root (/)";

    const tags: string[] = [];
    if (isActive) tags.push("Active");
    if (isEmpty) tags.push("empty");
    const suffix = tags.length > 0 ? ` [${tags.join(", ")}]` : "";

    const wrapper = el.createDiv({ cls: "better-bg-suggest-item" });
    wrapper.createDiv({ cls: "better-bg-suggest-title", text: `${file.basename}${suffix}` });
    wrapper.createDiv({ cls: "better-bg-suggest-sub", text: `${folderLabel} — ${file.name}` });
  }

  onChooseItem(file: TFile): void {
    this.onSelect(file);
  }
}

export class FolderSuggestModal extends FuzzySuggestModal<TFolder> {
  private readonly onSelect: (folder: TFolder) => void;

  constructor(app: App, onSelect: (folder: TFolder) => void) {
    super(app);
    this.onSelect = onSelect;
    this.setPlaceholder("Search for a folder to assign a wallpaper...");
  }

  getItems(): TFolder[] {
    return this.app.vault
      .getAllLoadedFiles()
      .filter((item): item is TFolder => item instanceof TFolder)
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  getItemText(folder: TFolder): string {
    return folder.path === "/" ? "/ (Vault root)" : folder.path;
  }

  renderSuggestion(match: FuzzyMatch<TFolder>, el: HTMLElement): void {
    const folder = match.item;
    const wrapper = el.createDiv({ cls: "better-bg-suggest-item" });
    wrapper.createDiv({
      cls: "better-bg-suggest-title",
      text: folder.path === "/" ? "/ (Vault root)" : folder.path,
    });
  }

  onChooseItem(folder: TFolder): void {
    this.onSelect(folder);
  }
}

export class VaultMediaSuggestModal extends FuzzySuggestModal<TFile> {
  private readonly onSelect: (file: TFile) => void;

  constructor(app: App, onSelect: (file: TFile) => void) {
    super(app);
    this.onSelect = onSelect;
    this.setPlaceholder("Search vault images, GIFs, or videos...");
  }

  getItems(): TFile[] {
    return this.app.vault
      .getFiles()
      .filter((file) => isSupportedMediaPath(file.path))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  getItemText(file: TFile): string {
    return `${file.name} ${file.path}`;
  }

  renderSuggestion(match: FuzzyMatch<TFile>, el: HTMLElement): void {
    const file = match.item;
    const mediaType = detectMediaType(file.name);
    const wrapper = el.createDiv({ cls: "better-bg-suggest-item" });
    wrapper.createDiv({ cls: "better-bg-suggest-title", text: file.name });
    wrapper.createDiv({
      cls: "better-bg-suggest-sub",
      text: `${file.path} (${mediaType})`,
    });
  }

  onChooseItem(file: TFile): void {
    this.onSelect(file);
  }
}
