import test from "node:test";
import assert from "node:assert/strict";
import { TFile, type App } from "obsidian";
import {
  DEFAULT_CONTEXT_RULES,
  DEFAULT_SETTINGS,
  createFolderWallpaperRule,
  createNoteWallpaperRule,
} from "../src/constants";
import {
  getParentFolderPath,
  matchFolderRule,
  matchNoteRule,
  normalizeFolderPath,
  parseFrontmatterWallpaperValue,
  parseOptionalOpacity,
  resolveContextWallpaper,
} from "../src/contextRules";
import type { BetterBackgroundSettings } from "../src/types";

function makeFile(path: string): TFile {
  const f = new TFile();
  f.path = path;
  f.name = path.slice(path.lastIndexOf("/") + 1);
  const dot = f.name.lastIndexOf(".");
  f.basename = dot !== -1 ? f.name.slice(0, dot) : f.name;
  f.extension = dot !== -1 ? f.name.slice(dot + 1) : "";
  return f;
}

function makeApp(
  frontmatters: Record<string, Record<string, unknown>>,
  linkMap: Record<string, TFile> = {}
): App {
  return {
    vault: {
      configDir: ".obsidian",
      getAbstractFileByPath: () => null,
      getAllLoadedFiles: () => [],
      getFiles: () => [],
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
      getActiveFile: () => null,
      iterateAllLeaves: () => {},
      on: () => ({ unload: () => {} }),
    },
    metadataCache: {
      getFileCache(file: TFile) {
        const fm = frontmatters[file.path];
        return fm ? { frontmatter: fm } : null;
      },
      getFirstLinkpathDest(linkpath: string) {
        return linkMap[linkpath] ?? null;
      },
      on: () => ({ unload: () => {} }),
    },
    fileManager: {
      processFrontMatter: async () => {},
    },
  };
}

function makeSettings(): BetterBackgroundSettings {
  return structuredClone(DEFAULT_SETTINGS);
}

test("contextRules: normalizeFolderPath and getParentFolderPath handle slashes and root", () => {
  assert.equal(normalizeFolderPath("/Study\\\\Math//Lesson 1/"), "Study/Math/Lesson 1");
  assert.equal(normalizeFolderPath("///"), "");
  assert.equal(getParentFolderPath("Study/Math/Lesson 1.md"), "Study/Math");
  assert.equal(getParentFolderPath("RootNote.md"), "");
});

test("contextRules: parseFrontmatterWallpaperValue supports paths, wikilinks, none, arrays, and rejects invalid", () => {
  assert.deepEqual(parseFrontmatterWallpaperValue("Assets/bg.jpg"), {
    kind: "path",
    linkPath: "Assets/bg.jpg",
  });
  assert.deepEqual(parseFrontmatterWallpaperValue('"Assets/quoted.png"'), {
    kind: "path",
    linkPath: "Assets/quoted.png",
  });
  assert.deepEqual(parseFrontmatterWallpaperValue("[[my-bg.jpg]]"), {
    kind: "path",
    linkPath: "my-bg.jpg",
  });
  assert.deepEqual(parseFrontmatterWallpaperValue("![[nested/bg.webp|alt]]"), {
    kind: "path",
    linkPath: "nested/bg.webp",
  });
  assert.deepEqual(parseFrontmatterWallpaperValue("none"), { kind: "none" });
  assert.deepEqual(parseFrontmatterWallpaperValue("OFF"), { kind: "none" });
  assert.deepEqual(parseFrontmatterWallpaperValue(["Assets/from-array.jpg"]), {
    kind: "path",
    linkPath: "Assets/from-array.jpg",
  });
  assert.equal(parseFrontmatterWallpaperValue("   "), null);
  assert.equal(parseFrontmatterWallpaperValue(42), null);
  assert.equal(parseFrontmatterWallpaperValue(null), null);
});

test("contextRules: parseOptionalOpacity clamps numbers and numeric strings cleanly", () => {
  assert.equal(parseOptionalOpacity(35), 35);
  assert.equal(parseOptionalOpacity("60"), 60);
  assert.equal(parseOptionalOpacity(150), 100);
  assert.equal(parseOptionalOpacity(-10), 0);
  assert.equal(parseOptionalOpacity(""), undefined);
  assert.equal(parseOptionalOpacity("abc"), undefined);
  assert.equal(parseOptionalOpacity(null), undefined);
});

test("contextRules: matchFolderRule prefers deepest match, exact over recursive, ignores disabled", () => {
  const rootRule = createFolderWallpaperRule({
    id: "root",
    folderPath: "",
    includeSubfolders: true,
    wallpaperPath: "root.jpg",
  });
  const studyRule = createFolderWallpaperRule({
    id: "study",
    folderPath: "Study",
    includeSubfolders: true,
    wallpaperPath: "study.jpg",
  });
  const mathRecRule = createFolderWallpaperRule({
    id: "math-rec",
    folderPath: "Study/Math",
    includeSubfolders: true,
    wallpaperPath: "math-rec.jpg",
  });
  const mathExactRule = createFolderWallpaperRule({
    id: "math-exact",
    folderPath: "Study/Math",
    includeSubfolders: false,
    wallpaperPath: "math-exact.jpg",
  });
  const disabledRule = createFolderWallpaperRule({
    id: "disabled",
    folderPath: "Study/Math/Lab1",
    includeSubfolders: true,
    wallpaperPath: "disabled.jpg",
    enabled: false,
  });

  const rules = [rootRule, studyRule, mathRecRule, mathExactRule, disabledRule];

  assert.equal(matchFolderRule("Top.md", rules)?.id, "root");
  assert.equal(matchFolderRule("Study/Overview.md", rules)?.id, "study");
  assert.equal(matchFolderRule("Study/Math/Intro.md", rules)?.id, "math-exact");
  assert.equal(matchFolderRule("Study/Math/Lab1/Doc.md", rules)?.id, "math-rec");
});

test("contextRules: all per-note and per-folder options are disabled by default", () => {
  assert.equal(DEFAULT_CONTEXT_RULES.enableNoteRules, false);
  assert.deepEqual(DEFAULT_CONTEXT_RULES.noteRules, []);
  assert.equal(DEFAULT_CONTEXT_RULES.enableFrontmatter, false);
  assert.equal(DEFAULT_CONTEXT_RULES.enableFolderRules, false);
  assert.deepEqual(DEFAULT_CONTEXT_RULES.folderRules, []);
});

test("contextRules: matchNoteRule matches normalized exact path and ignores disabled/empty rules", () => {
  const disabled = createNoteWallpaperRule({
    id: "disabled",
    notePath: "Study/Lesson 1.md",
    wallpaperPath: "disabled.jpg",
    enabled: false,
  });
  const emptyWp = createNoteWallpaperRule({
    id: "empty",
    notePath: "Study/Lesson 1.md",
    wallpaperPath: "   ",
  });
  const active = createNoteWallpaperRule({
    id: "active",
    notePath: "/Study\\Lesson 1.md",
    wallpaperPath: "lesson1.jpg",
  });

  const rules = [disabled, emptyWp, active];
  assert.equal(matchNoteRule("Study/Lesson 1.md", rules)?.id, "active");
  assert.equal(matchNoteRule("Study/Lesson 2.md", rules), null);

  // Unicode NFD vs NFC equivalence
  const accented = createNoteWallpaperRule({
    id: "accented",
    notePath: "Study/Café Notes.md".normalize("NFC"),
    wallpaperPath: "bg.png",
  });
  assert.equal(
    matchNoteRule("Study/Café Notes.md".normalize("NFD"), [accented])?.id,
    "accented"
  );

  // Fallback matching when rule path omits ".md"
  const noExt = createNoteWallpaperRule({
    id: "no-ext",
    notePath: "Notes/Summary",
    wallpaperPath: "bg.png",
  });
  assert.equal(matchNoteRule("Notes/Summary.md", [noExt])?.id, "no-ext");
});

test("contextRules: resolveContextWallpaper prioritizes previewSlot > noteRules > frontmatter > folderRules and respects toggles", () => {
  const linkedImg = makeFile("Assets/linked.png");
  const noteFile = makeFile("Study/Math/Lesson 1.md");
  const folderOnlyFile = makeFile("Study/Math/Lesson 2.md");

  const app = makeApp(
    {
      [noteFile.path]: {
        background: "[[linked.png]]",
        "background-opacity": 42,
      },
    },
    { "linked.png": linkedImg }
  );

  const settings = makeSettings();
  settings.contextRules.noteRules = [
    createNoteWallpaperRule({
      notePath: noteFile.path,
      wallpaperPath: "Assets/note-rule.jpg",
      opacity: 55,
    }),
  ];
  settings.contextRules.folderRules = [
    createFolderWallpaperRule({
      folderPath: "Study/Math",
      wallpaperPath: "Assets/math.jpg",
      opacity: 25,
    }),
  ];

  // Disabled by default -> returns null even when rules and frontmatter exist
  assert.equal(resolveContextWallpaper(app, noteFile, settings), null);
  assert.equal(resolveContextWallpaper(app, folderOnlyFile, settings), null);

  // Enable all three toggles -> verify strict priority order
  settings.contextRules.enableNoteRules = true;
  settings.contextRules.enableFrontmatter = true;
  settings.contextRules.enableFolderRules = true;

  // Priority 1: noteRules beats frontmatter and folder rules
  const noteRuleMatch = resolveContextWallpaper(app, noteFile, settings);
  assert.ok(noteRuleMatch);
  assert.equal(noteRuleMatch.source, "note");
  assert.equal(noteRuleMatch.slot?.path, "Assets/note-rule.jpg");
  assert.equal(noteRuleMatch.opacityOverride, 55);

  // noteRule with "none" hides wallpaper
  const hiddenByRuleNote = makeFile("Study/Math/NoBg.md");
  settings.contextRules.noteRules.push(
    createNoteWallpaperRule({
      notePath: hiddenByRuleNote.path,
      wallpaperPath: "none",
    })
  );
  const hiddenRuleMatch = resolveContextWallpaper(app, hiddenByRuleNote, settings);
  assert.ok(hiddenRuleMatch);
  assert.equal(hiddenRuleMatch.source, "note");
  assert.equal(hiddenRuleMatch.hideWallpaper, true);
  assert.equal(hiddenRuleMatch.slot, null);

  // folderRule with "none" hides wallpaper
  const hiddenFolderFile = makeFile("Archive/Old.md");
  settings.contextRules.folderRules.push(
    createFolderWallpaperRule({
      folderPath: "Archive",
      wallpaperPath: "none",
    })
  );
  const hiddenFolderMatch = resolveContextWallpaper(app, hiddenFolderFile, settings);
  assert.ok(hiddenFolderMatch);
  assert.equal(hiddenFolderMatch.source, "folder");
  assert.equal(hiddenFolderMatch.hideWallpaper, true);
  assert.equal(hiddenFolderMatch.slot, null);

  // Disable noteRules -> Priority 2: frontmatter beats folder rule and resolves wikilink + opacity
  settings.contextRules.enableNoteRules = false;
  const fmMatch = resolveContextWallpaper(app, noteFile, settings);
  assert.ok(fmMatch);
  assert.equal(fmMatch.source, "note");
  assert.equal(fmMatch.hideWallpaper, false);
  assert.equal(fmMatch.slot?.path, "Assets/linked.png");
  assert.equal(fmMatch.opacityOverride, 42);

  // Priority 3: Folder rule applies when note has no noteRule/frontmatter
  const folderMatch = resolveContextWallpaper(app, folderOnlyFile, settings);
  assert.ok(folderMatch);
  assert.equal(folderMatch.source, "folder");
  assert.equal(folderMatch.slot?.path, "Assets/math.jpg");
  assert.equal(folderMatch.opacityOverride, 25);

  // Custom frontmatter property + "none" hide mode
  settings.contextRules.frontmatterProperty = "wallpaper";
  const hiddenNote = makeFile("Study/Math/Hidden.md");
  const hiddenApp = makeApp({
    [hiddenNote.path]: { wallpaper: "none" },
  });
  const hiddenMatch = resolveContextWallpaper(hiddenApp, hiddenNote, settings);
  assert.ok(hiddenMatch);
  assert.equal(hiddenMatch.source, "note");
  assert.equal(hiddenMatch.hideWallpaper, true);
  assert.equal(hiddenMatch.slot, null);

  // Preview slot overrides everything
  settings.previewSlot = "0";
  assert.equal(resolveContextWallpaper(app, noteFile, settings), null);
});
