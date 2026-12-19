import test from "node:test";
import assert from "node:assert/strict";
import { TFile, TFolder, type App } from "obsidian";
import {
  FolderSuggestModal,
  NoteSuggestModal,
  VaultMediaSuggestModal,
} from "../src/suggestModals";

function makeFolder(path: string): TFolder {
  const folder = new TFolder();
  folder.path = path;
  folder.name = path === "/" ? "/" : path.slice(path.lastIndexOf("/") + 1);
  return folder;
}

function makeFile(path: string, size = 1024, parent?: TFolder): TFile {
  const f = new TFile();
  f.path = path;
  f.name = path.slice(path.lastIndexOf("/") + 1);
  const dot = f.name.lastIndexOf(".");
  f.basename = dot !== -1 ? f.name.slice(0, dot) : f.name;
  f.extension = dot !== -1 ? f.name.slice(dot + 1) : "";
  f.stat = { size };
  f.parent = parent ?? null;
  return f;
}

function makeApp(
  files: TFile[],
  folders: TFolder[],
  activeFile: TFile | null = null
): App {
  return {
    vault: {
      configDir: ".obsidian",
      getAbstractFileByPath: () => null,
      getAllLoadedFiles: () => [...folders, ...files],
      getFiles: () => files,
      getResourcePath: (f) => `app://${f.path}`,
      on: () => ({ unload: () => {} }),
      adapter: {
        exists: async () => false,
        getResourcePath: (p) => `app://${p}`,
        list: async () => ({ files: [], folders: [] }),
        mkdir: async () => {},
        writeBinary: async () => {},
      },
    },
    workspace: {
      onLayoutReady: () => {},
      getActiveFile: () => activeFile,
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
  };
}

test("suggestModals: NoteSuggestModal filters to note types, puts active first, non-empty before empty", () => {
  const root = makeFolder("/");
  const study = makeFolder("Study");
  const emptyRoot = makeFile("Alpha.md", 0, root);
  const normalB = makeFile("Study/Beta.md", 512, study);
  const activePdf = makeFile("Study/Paper.pdf", 2048, study);
  const canvasNote = makeFile("Study/Board.canvas", 256, study);
  const imgFile = makeFile("Assets/bg.png", 4096, study);
  const videoFile = makeFile("Assets/loop.mp4", 8192, study);

  const app = makeApp(
    [emptyRoot, normalB, activePdf, canvasNote, imgFile, videoFile],
    [root, study],
    activePdf
  );

  let chosen: TFile | null = null;
  const modal = new NoteSuggestModal(app, (file) => {
    chosen = file;
  });

  const items = modal.getItems();
  assert.deepEqual(
    items.map((f) => f.path),
    [
      "Study/Paper.pdf",
      "Study/Beta.md",
      "Study/Board.canvas",
      "Alpha.md",
    ]
  );

  modal.onChooseItem(normalB);
  assert.equal(chosen, normalB);
});

test("suggestModals: FolderSuggestModal lists sorted folders and labels vault root clearly", () => {
  const root = makeFolder("/");
  const projects = makeFolder("Projects");
  const archive = makeFolder("Archive");

  const app = makeApp([], [projects, root, archive]);
  const modal = new FolderSuggestModal(app, () => {});
  const items = modal.getItems();

  assert.deepEqual(
    items.map((f) => f.path),
    ["/", "Archive", "Projects"]
  );
  assert.equal(modal.getItemText(root), "/ (Vault root)");
  assert.equal(modal.getItemText(projects), "Projects");
});

test("suggestModals: VaultMediaSuggestModal filters strictly to supported media files", () => {
  const study = makeFolder("Study");
  const files = [
    makeFile("Assets/wall.png", 1000, study),
    makeFile("Assets/anim.gif", 2000, study),
    makeFile("Assets/loop.mp4", 3000, study),
    makeFile("Study/Note.md", 500, study),
    makeFile("Study/Doc.pdf", 800, study),
  ];

  const app = makeApp(files, [study]);
  const modal = new VaultMediaSuggestModal(app, () => {});
  assert.deepEqual(
    modal.getItems().map((f) => f.path),
    ["Assets/anim.gif", "Assets/loop.mp4", "Assets/wall.png"]
  );
});
