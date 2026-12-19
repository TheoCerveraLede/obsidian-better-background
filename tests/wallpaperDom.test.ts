import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, DEFAULT_WALLPAPER_STYLE } from "../src/constants";
import type { BetterBackgroundSettings, WallpaperStyle } from "../src/types";
import {
  applyBodyClassesAndDynamicCss,
  applyMediaGeometry,
  cleanupWindowDom,
  isMountInProgress,
  mountOrCrossfadeMedia,
} from "../src/wallpaperDom";
import {
  FakeImageElement,
  FakeVideoElement,
  FakeWindow,
  flushMicrotasks,
  installGlobalDom,
} from "./helpers/fakeDom";

function makeSettings(
  overrides: Partial<BetterBackgroundSettings> = {}
): BetterBackgroundSettings {
  return {
    ...structuredClone(DEFAULT_SETTINGS),
    ...overrides,
  };
}

function makeStyle(overrides: Partial<WallpaperStyle> = {}): WallpaperStyle {
  return {
    ...DEFAULT_WALLPAPER_STYLE,
    ...overrides,
  };
}

test("wallpaperDom: stacked mounts while hidden never self-destruct on visibility restore", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({ transitionDurationMs: 700 });
    const style = makeStyle();

    win.document.hidden = true;

    const p1 = mountOrCrossfadeMedia(doc, "app://wp1.jpg", "image", settings, style);
    await flushMicrotasks();
    const imgs1 = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    imgs1[imgs1.length - 1]?.simulateLoad();
    await p1;

    const p2 = mountOrCrossfadeMedia(doc, "app://wp2.jpg", "image", settings, style);
    await flushMicrotasks();
    const imgs2 = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    imgs2[imgs2.length - 1]?.simulateLoad();
    await p2;

    const p3 = mountOrCrossfadeMedia(doc, "app://wp3.jpg", "image", settings, style);
    await flushMicrotasks();
    const imgs3 = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    imgs3[imgs3.length - 1]?.simulateLoad();
    await p3;

    // Return to Obsidian and let timers/rAF settle well past fade duration
    win.document.hidden = false;
    win.flushRaf();
    await win.advanceTime(3000);

    const container = win.document.getElementById("better-bg-container");
    assert.ok(container);
    assert.equal(container.classList.contains("better-bg-hidden"), false);

    const remaining = container.querySelectorAll<FakeImageElement>(".better-bg-media");
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0]?.dataset.srcUrl, "app://wp3.jpg");
    assert.equal(remaining[0]?.classList.contains("better-bg-media-visible"), true);
    assert.equal(remaining[0]?.classList.contains("better-bg-media-hidden"), false);
  } finally {
    restore();
  }
});

test("wallpaperDom: out-of-order concurrent visible mounts keep only the latest wallpaper", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({ transitionDurationMs: 700 });
    const style = makeStyle();

    const p1 = mountOrCrossfadeMedia(doc, "app://slow.jpg", "image", settings, style);
    await flushMicrotasks();
    const p2 = mountOrCrossfadeMedia(doc, "app://medium.jpg", "image", settings, style);
    await flushMicrotasks();
    const p3 = mountOrCrossfadeMedia(doc, "app://fast.jpg", "image", settings, style);
    await flushMicrotasks();

    const imgs = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    assert.equal(imgs.length, 3);
    const [imgSlow, imgMedium, imgFast] = imgs;

    // Resolve fastest (newest) first, then older ones
    imgFast?.simulateLoad();
    await flushMicrotasks();
    win.flushRaf();
    await p3;

    imgMedium?.simulateLoad();
    await p2;

    imgSlow?.simulateLoad();
    await p1;

    await win.advanceTime(3000);

    const container = win.document.getElementById("better-bg-container");
    assert.ok(container);
    const remaining = container.querySelectorAll<FakeImageElement>(".better-bg-media");
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0]?.dataset.srcUrl, "app://fast.jpg");
    assert.equal(remaining[0]?.classList.contains("better-bg-media-visible"), true);
    assert.equal(remaining[0]?.classList.contains("better-bg-media-hidden"), false);
    assert.equal(isMountInProgress(doc), false);
  } finally {
    restore();
  }
});

test("wallpaperDom: early-return reuse of same URL preserves element when earlier mount resolves late", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({ transitionDurationMs: 700 });
    const style = makeStyle();

    // Start first mount (awaiting image load)
    const p1 = mountOrCrossfadeMedia(doc, "app://same.jpg", "image", settings, style);
    await flushMicrotasks();

    const img = win.document.querySelector<FakeImageElement>("img.better-bg-media");
    assert.ok(img);
    img.complete = true;
    img.naturalWidth = 1920;

    // Second call with exact same URL takes ownership via early return
    await mountOrCrossfadeMedia(doc, "app://same.jpg", "image", settings, style);

    // Earlier call finishes loading
    img.dispatchEvent("load");
    await p1;
    await win.advanceTime(2000);

    const remaining = win.document.querySelectorAll<FakeImageElement>(".better-bg-media");
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0], img);
    assert.equal(remaining[0]?.classList.contains("better-bg-media-visible"), true);
    assert.equal(remaining[0]?.classList.contains("better-bg-media-hidden"), false);
  } finally {
    restore();
  }
});

test("wallpaperDom: hiding window mid-frame resolves via fallback timeout instead of hanging", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({ transitionDurationMs: 700 });
    const style = makeStyle();

    let finished = false;
    const p = mountOrCrossfadeMedia(doc, "app://midhide.jpg", "image", settings, style).then(
      () => {
        finished = true;
      }
    );
    await flushMicrotasks();

    const img = win.document.querySelector<FakeImageElement>("img.better-bg-media");
    assert.ok(img);
    img.simulateLoad();
    await flushMicrotasks();

    // Window is hidden right after rAF was requested, so flushRaf stops firing
    win.document.hidden = true;
    assert.equal(win.pendingRafCount, 1);

    await win.advanceTime(150);
    await p;

    assert.equal(finished, true);
    assert.equal(img.classList.contains("better-bg-media-visible"), true);
    assert.equal(img.classList.contains("better-bg-media-hidden"), false);
    assert.equal(isMountInProgress(doc), false);
  } finally {
    restore();
  }
});

test("wallpaperDom: early return recovers stuck hidden image and paused video, cleans siblings", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({ transitionDurationMs: 700 });
    const style = makeStyle({ playbackSpeed: 1.5 });

    const pStale = mountOrCrossfadeMedia(doc, "app://stale.jpg", "image", settings, style);
    await flushMicrotasks();
    const staleImg = win.document.querySelector<FakeImageElement>("img.better-bg-media");
    assert.ok(staleImg);
    staleImg.simulateLoad();
    await flushMicrotasks();
    win.flushRaf();
    await pStale;

    const container = win.document.getElementById("better-bg-container");
    assert.ok(container);
    const video = new FakeVideoElement(win.document);
    video.className = "better-bg-media better-bg-media-hidden";
    video.dataset.srcUrl = "app://loop.mp4";
    video.videoWidth = 1920;
    video.videoHeight = 1080;
    video.paused = true;
    container.appendChild(video);

    await mountOrCrossfadeMedia(doc, "app://loop.mp4", "video", settings, style);

    const medias = container.querySelectorAll(".better-bg-media");
    assert.equal(medias.length, 1);
    assert.equal(medias[0], video);
    assert.equal(video.classList.contains("better-bg-media-hidden"), false);
    assert.equal(video.classList.contains("better-bg-media-visible"), true);
    assert.equal(video.paused, false);
    assert.equal(video.playCount, 1);
    assert.equal(video.playbackRate, 1.5);
  } finally {
    restore();
  }
});

test("wallpaperDom: broken media does not early-return and mounts fresh element", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({ transitionDurationMs: 0 });
    const style = makeStyle();

    const p1 = mountOrCrossfadeMedia(doc, "app://broken.jpg", "image", settings, style);
    await flushMicrotasks();
    const first = win.document.querySelector<FakeImageElement>("img.better-bg-media");
    assert.ok(first);
    first.simulateError();
    await p1;

    assert.equal(first.complete, true);
    assert.equal(first.naturalWidth, 0);

    const p2 = mountOrCrossfadeMedia(doc, "app://broken.jpg", "image", settings, style);
    await flushMicrotasks();
    const imgs = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    assert.equal(imgs.length, 2);
    const second = imgs[1];
    assert.ok(second);
    second.simulateLoad(1920, 1080);
    await p2;

    const finalImgs = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    assert.equal(finalImgs.length, 1);
    assert.equal(finalImgs[0], second);
    assert.equal(finalImgs[0]?.naturalWidth, 1920);
  } finally {
    restore();
  }
});

test("wallpaperDom: disabling wallpaper cancels in-flight mount and pauses videos", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const enabledSettings = makeSettings({ enabled: true, transitionDurationMs: 700 });
    const style = makeStyle();

    // First mount a playing video
    const vPromise = mountOrCrossfadeMedia(doc, "app://vid.mp4", "video", enabledSettings, style);
    await flushMicrotasks();
    const vid = win.document.querySelector<FakeVideoElement>("video.better-bg-media");
    assert.ok(vid);
    vid.simulateLoadedMetadata();
    await flushMicrotasks();
    win.flushRaf();
    await vPromise;
    assert.equal(vid.paused, false);

    // Start mounting a new image, then disable before load finishes
    const imgPromise = mountOrCrossfadeMedia(
      doc,
      "app://next.jpg",
      "image",
      enabledSettings,
      style
    );
    await flushMicrotasks();
    const imgs = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    const nextImg = imgs[imgs.length - 1];
    assert.ok(nextImg);

    await mountOrCrossfadeMedia(
      doc,
      null,
      "image",
      makeSettings({ enabled: false }),
      style
    );

    nextImg.simulateLoad();
    await imgPromise;

    const container = win.document.getElementById("better-bg-container");
    assert.ok(container);
    assert.equal(container.classList.contains("better-bg-hidden"), true);
    assert.equal(container.cssStyles.opacity, "0");
    assert.equal(vid.paused, true);
    assert.equal(nextImg.isConnected, false);
  } finally {
    restore();
  }
});

test("wallpaperDom: normal visible crossfade transitions cleanly and removes old media after delay", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({ transitionDurationMs: 500 });
    const style = makeStyle();

    const p1 = mountOrCrossfadeMedia(doc, "app://one.jpg", "image", settings, style);
    await flushMicrotasks();
    const one = win.document.querySelector<FakeImageElement>("img.better-bg-media");
    assert.ok(one);
    one.simulateLoad();
    await flushMicrotasks();
    win.flushRaf();
    await p1;

    const p2 = mountOrCrossfadeMedia(doc, "app://two.jpg", "image", settings, style);
    await flushMicrotasks();
    const imgs = win.document.querySelectorAll<FakeImageElement>("img.better-bg-media");
    assert.equal(imgs.length, 2);
    const two = imgs[1];
    assert.ok(two);
    assert.equal(two.classList.contains("better-bg-media-hidden"), true);

    two.simulateLoad();
    await flushMicrotasks();
    win.flushRaf();
    await p2;

    // Immediately after crossfade trigger: both exist while fading
    assert.equal(two.classList.contains("better-bg-media-visible"), true);
    assert.equal(one.classList.contains("better-bg-media-hidden"), true);
    assert.equal(win.document.querySelectorAll(".better-bg-media").length, 2);

    // After durationMs + 150ms, old media is removed
    await win.advanceTime(700);
    const after = win.document.querySelectorAll<FakeImageElement>(".better-bg-media");
    assert.equal(after.length, 1);
    assert.equal(after[0], two);
  } finally {
    restore();
  }
});

test("wallpaperDom: body classes, dynamic CSS, geometry, and cleanupWindowDom work as expected", async () => {
  const win = new FakeWindow();
  const restore = installGlobalDom(win);
  try {
    const doc = win.document as unknown as Document;
    const settings = makeSettings({
      enabled: true,
      renderMode: "behind-content",
      readabilityMode: "glass-card",
      solidEmbeddedMedia: false,
      translucentSidebars: true,
      customBaseColor: "#112233",
      customTransparentVars: [{ attribute: "--background-primary" }],
      transitionDurationMs: 700,
    });
    const style = makeStyle({
      reposition: true,
      scale: 1.2,
      positionX: 25,
      positionY: 75,
    });

    applyBodyClassesAndDynamicCss(doc, settings);
    assert.equal(win.document.body.classList.contains("better-bg-active"), true);
    assert.equal(win.document.body.classList.contains("better-bg-behind"), true);
    assert.equal(win.document.body.classList.contains("better-bg-readability-glass"), true);
    assert.equal(win.document.body.classList.contains("better-bg-translucent-embeds"), true);
    assert.equal(win.document.body.classList.contains("better-bg-translucent-sidebars"), true);

    const styleEl = win.document.getElementById("better-bg-dynamic-styles");
    assert.ok(styleEl?.textContent?.includes("#112233"));
    assert.ok(styleEl?.textContent?.includes("--background-primary: transparent;"));

    const p = mountOrCrossfadeMedia(doc, "app://geo.jpg", "image", settings, style);
    await flushMicrotasks();
    const img = win.document.querySelector<FakeImageElement>("img.better-bg-media");
    assert.ok(img);
    img.simulateLoad(1920, 1080);
    await flushMicrotasks();
    win.flushRaf();
    await p;

    const container = win.document.getElementById("better-bg-container");
    applyMediaGeometry(img as unknown as HTMLImageElement, container as unknown as HTMLElement, style);
    assert.notEqual(img.cssStyles.width, "100%");
    assert.equal(img.cssStyles.objectFit, "cover");

    cleanupWindowDom(doc);
    assert.equal(win.document.getElementById("better-bg-container"), null);
    assert.equal(win.document.getElementById("better-bg-dynamic-styles"), null);
    assert.equal(win.document.body.classList.contains("better-bg-active"), false);
  } finally {
    restore();
  }
});
