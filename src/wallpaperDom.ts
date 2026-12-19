// src/wallpaperDom.ts
import { Platform } from "obsidian";
import type {
  BetterBackgroundSettings,
  MediaType,
  WallpaperStyle,
} from "./types";

const CONTAINER_ID = "better-bg-container";
const DYNAMIC_STYLE_ID = "better-bg-dynamic-styles";

type MediaElement = HTMLImageElement | HTMLVideoElement;

const mountGenerationByDoc = new WeakMap<Document, number>();
const inFlightMountsByDoc = new WeakMap<Document, number>();
const mediaOwnerGen = new WeakMap<MediaElement, number>();
const pendingRemovalTimers = new WeakMap<MediaElement, { win: Window; timerId: number }>();

function getDocWindow(doc: Document | null | undefined): Window {
  return doc?.defaultView ?? window;
}

function cancelMediaRemoval(el: MediaElement): void {
  const pending = pendingRemovalTimers.get(el);
  if (!pending) return;
  pending.win.clearTimeout(pending.timerId);
  pendingRemovalTimers.delete(el);
}

function disposeMediaElement(el: MediaElement): void {
  cancelMediaRemoval(el);
  if (el instanceof HTMLVideoElement) {
    el.pause();
    el.removeAttribute("src");
  }
  el.remove();
}

function scheduleMediaRemoval(docWin: Window, el: MediaElement, delayMs: number): void {
  cancelMediaRemoval(el);
  if (delayMs <= 0) {
    disposeMediaElement(el);
    return;
  }
  const timerId = docWin.setTimeout(() => {
    pendingRemovalTimers.delete(el);
    if (el.classList.contains("better-bg-media-visible")) return;
    disposeMediaElement(el);
  }, delayMs);
  pendingRemovalTimers.set(el, { win: docWin, timerId });
}

function waitForNextFrame(doc: Document, fallbackMs = 120): Promise<void> {
  if (doc.hidden) return Promise.resolve();
  const docWin = getDocWindow(doc);
  if (typeof docWin.requestAnimationFrame !== "function") {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let settled = false;
    let rafId = 0;
    let timerId = 0;

    const finish = (): void => {
      if (settled) return;
      settled = true;
      docWin.clearTimeout(timerId);
      if (typeof docWin.cancelAnimationFrame === "function" && rafId !== 0) {
        docWin.cancelAnimationFrame(rafId);
      }
      resolve();
    };

    timerId = docWin.setTimeout(finish, fallbackMs);
    rafId = docWin.requestAnimationFrame(() => finish());
  });
}

function isMediaBroken(el: MediaElement): boolean {
  if (el instanceof HTMLImageElement) {
    return el.complete && el.naturalWidth === 0;
  }
  if (el instanceof HTMLVideoElement) {
    return el.error !== null;
  }
  return false;
}

export function isMountInProgress(doc: Document): boolean {
  return (inFlightMountsByDoc.get(doc) ?? 0) > 0;
}

export function waitForMediaReady(
  element: MediaElement,
  timeoutMs = 2500
): Promise<void> {
  if (element instanceof HTMLImageElement) {
    if (element.complete && element.naturalWidth > 0) {
      return Promise.resolve();
    }
  } else if (element instanceof HTMLVideoElement) {
    if (element.videoWidth > 0) {
      return Promise.resolve();
    }
  }

  const docWin = getDocWindow(element.ownerDocument);
  const eventName = element instanceof HTMLImageElement ? "load" : "loadedmetadata";

  return new Promise<void>((resolve) => {
    let settled = false;
    let timerId = 0;

    const cleanup = (): void => {
      if (settled) return;
      settled = true;
      docWin.clearTimeout(timerId);
      element.removeEventListener(eventName, cleanup);
      element.removeEventListener("error", cleanup);
      resolve();
    };

    element.addEventListener(eventName, cleanup, { once: true });
    element.addEventListener("error", cleanup, { once: true });
    timerId = docWin.setTimeout(cleanup, timeoutMs);
  });
}

export function computeEffectiveStyle(
  slot: Partial<WallpaperStyle> | null | undefined,
  settings: BetterBackgroundSettings,
  styleOverrides?: Partial<WallpaperStyle>
): WallpaperStyle {
  const base: Partial<WallpaperStyle> = settings.useGlobalStyle
    ? settings.globalStyle
    : (slot ?? settings.globalStyle);
  const opacity =
    styleOverrides?.opacity !== undefined
      ? styleOverrides.opacity
      : (base.opacity ?? 18);
  return {
    opacity,
    blurRadius: base.blurRadius ?? 0,
    brightness: base.brightness ?? 100,
    contrast: base.contrast ?? 100,
    saturation: base.saturation ?? 100,
    blendMode: base.blendMode ?? "normal",
    objectFit: base.objectFit ?? "cover",
    reposition: base.reposition ?? false,
    positionPreset: base.positionPreset ?? "50",
    positionX: base.positionX ?? 50,
    positionY: base.positionY ?? 50,
    scale: base.scale ?? 1,
    playbackSpeed: base.playbackSpeed ?? 1,
    overlayZIndex: base.overlayZIndex ?? 5,
  };
}

export function applyBodyClassesAndDynamicCss(
  doc: Document,
  settings: BetterBackgroundSettings
): void {
  const body = doc.body;
  if (!body) return;

  body.classList.remove(
    "better-bg-active",
    "better-bg-behind",
    "better-bg-overlay",
    "better-bg-solid-embeds",
    "better-bg-translucent-embeds",
    "better-bg-readability-halo",
    "better-bg-readability-glass",
    "better-bg-readability-tint",
    "better-bg-translucent-sidebars",
    "better-bg-live-settings"
  );

  let styleEl = doc.getElementById(DYNAMIC_STYLE_ID) as HTMLStyleElement | null;
  if (!settings.enabled) {
    styleEl?.remove();
    doc.documentElement?.style.removeProperty("background-color");
    body.style.removeProperty("background-color");
    return;
  }

  body.classList.add("better-bg-active");
  const isBehind = settings.renderMode === "behind-content";
  body.classList.add(isBehind ? "better-bg-behind" : "better-bg-overlay");

  if (isBehind) {
    body.classList.add(
      settings.solidEmbeddedMedia ? "better-bg-solid-embeds" : "better-bg-translucent-embeds"
    );
    if (settings.readabilityMode === "text-halo") {
      body.classList.add("better-bg-readability-halo");
    } else if (settings.readabilityMode === "glass-card") {
      body.classList.add("better-bg-readability-glass");
    } else if (settings.readabilityMode === "soft-tint") {
      body.classList.add("better-bg-readability-tint");
    }
    if (settings.translucentSidebars) {
      body.classList.add("better-bg-translucent-sidebars");
    }
    if (settings.translucentSettingsModal ?? true) {
      body.classList.add("better-bg-live-settings");
    }
  }

  let baseColorCss = "";
  if (isBehind && settings.customBaseColor && settings.customBaseColor.trim() !== "") {
    const customCol = settings.customBaseColor.trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(customCol)) {
      baseColorCss = `html, body.better-bg-active.better-bg-behind { background-color: ${customCol}; }`;
    }
  }

  if (!styleEl) {
    styleEl = doc.createElement("style");
    styleEl.id = DYNAMIC_STYLE_ID;
    doc.head.appendChild(styleEl);
  }

  const isLight = body.classList.contains("theme-light");
  const baseRgb = isLight ? "255, 255, 255" : "20, 20, 22";
  const sidebarRgb = isLight ? "244, 244, 246" : "24, 24, 26";
  const cardAlpha = Math.max(0.05, Math.min(0.95, (settings.glassCardOpacity ?? 65) / 100));
  const sidebarAlpha = Math.max(0, Math.min(0.95, (settings.sidebarOpacity ?? 35) / 100));
  const embedAlpha = Math.max(0.15, Math.min(0.98, (settings.embedOpacity ?? 68) / 100));
  const cardBlur = settings.glassCardBlur ?? 6;
  const sidebarBlur = settings.sidebarBlur ?? 6;

  const { effect, blurRadius, dimOpacity, dimColor, disableModalBg } = settings.modalStyle;
  let modalCss = "";
  if (isBehind) {
    if (disableModalBg || effect === "none") {
      modalCss = `body.better-bg-active.better-bg-behind .modal-container .modal-bg { background: transparent; backdrop-filter: none; opacity: 0; }`;
    } else if (effect) {
      const dimRgb = dimColor === "white" ? "255, 255, 255" : "0, 0, 0";
      const effectiveDim =
        settings.translucentSettingsModal ?? true
          ? Math.min(dimOpacity ?? 0.45, 0.3)
          : (dimOpacity ?? 0.45);
      const modalBg = effect.includes("dim") ? `rgba(${dimRgb}, ${effectiveDim})` : "transparent";
      const modalBackdrop = effect.includes("blur") ? `blur(${blurRadius ?? 6}px)` : "none";
      modalCss = `
        body.better-bg-active.better-bg-behind .modal-container .modal-bg {
          background-color: ${modalBg};
          backdrop-filter: ${modalBackdrop};
          -webkit-backdrop-filter: ${modalBackdrop};
          opacity: 1;
        }
      `;
    }
  }

  let customVarsCss = "";
  if (isBehind && Array.isArray(settings.customTransparentVars)) {
    const varLines = settings.customTransparentVars
      .map((item) => item?.attribute?.trim())
      .filter((attr): attr is string => Boolean(attr && /^--[a-zA-Z0-9_-]+$/.test(attr)))
      .map((attr) => `${attr}: transparent;`);
    if (varLines.length > 0) {
      customVarsCss = `body.better-bg-active.better-bg-behind { ${varLines.join(" ")} }`;
    }
  }

  styleEl.textContent = `
    body.better-bg-active {
      --better-bg-card-bg: rgba(${baseRgb}, ${cardAlpha});
      --better-bg-card-blur: ${cardBlur}px;
      --better-bg-sidebar-bg: rgba(${sidebarRgb}, ${sidebarAlpha});
      --better-bg-sidebar-blur: ${sidebarBlur}px;
      --better-bg-embed-alpha: ${embedAlpha};
      --better-bg-embed-surface-bg: rgba(${baseRgb}, ${Math.max(0.15, embedAlpha * 0.8)});
    }
    ${baseColorCss}
    ${customVarsCss}
    ${modalCss}
  `;
}

export function ensureContainer(
  doc: Document,
  settings: BetterBackgroundSettings,
  effectiveStyle: WallpaperStyle
): HTMLDivElement {
  let container = doc.getElementById(CONTAINER_ID) as HTMLDivElement | null;
  if (!container) {
    container = doc.createElement("div");
    container.id = CONTAINER_ID;
    const appContainer = doc.querySelector(".app-container");
    if (appContainer) {
      appContainer.insertAdjacentElement("beforebegin", container);
    } else {
      doc.body.prepend(container);
    }
  }
  updateContainerStyles(container, settings, effectiveStyle);
  return container;
}

export function updateContainerStyles(
  container: HTMLElement | null,
  settings: BetterBackgroundSettings,
  effectiveStyle: WallpaperStyle
): void {
  if (!container) return;

  const isBehind = settings.renderMode === "behind-content";
  const opacityFraction = Math.max(0, Math.min(1, (effectiveStyle.opacity ?? 18) / 100));
  const zIndex = isBehind ? "0" : `${effectiveStyle.overlayZIndex ?? 5}`;

  const width = Platform.isMobileApp
    ? settings.mobileBackgroundWidth || "100vw"
    : "100vw";
  const height = Platform.isMobileApp
    ? settings.mobileBackgroundHeight || "100vh"
    : "100vh";

  container.setCssStyles({
    width,
    height,
    opacity: settings.enabled ? `${opacityFraction}` : "0",
    zIndex,
    mixBlendMode: effectiveStyle.blendMode || "normal",
    filter: `blur(${effectiveStyle.blurRadius ?? 0}px) brightness(${effectiveStyle.brightness ?? 100}%) contrast(${effectiveStyle.contrast ?? 100}%) saturate(${effectiveStyle.saturation ?? 100}%)`,
  });
}

export function applyMediaGeometry(
  mediaEl: MediaElement | null,
  container: HTMLElement | null,
  effectiveStyle: WallpaperStyle
): void {
  if (!mediaEl || !container) return;

  if (!effectiveStyle.reposition) {
    mediaEl.setCssStyles({
      position: "absolute",
      left: "0",
      top: "0",
      width: "100%",
      height: "100%",
      objectFit: effectiveStyle.objectFit || "cover",
      objectPosition: "center center",
      imageRendering: "auto",
    });
    return;
  }

  const docWin = getDocWindow(container.ownerDocument);
  const containerWidth = container.clientWidth || docWin.innerWidth || 1920;
  const containerHeight = container.clientHeight || docWin.innerHeight || 1080;
  const naturalWidth =
    (mediaEl instanceof HTMLImageElement ? mediaEl.naturalWidth : mediaEl.videoWidth) ||
    containerWidth;
  const naturalHeight =
    (mediaEl instanceof HTMLImageElement ? mediaEl.naturalHeight : mediaEl.videoHeight) ||
    containerHeight;

  const minScale = Math.max(containerWidth / naturalWidth, containerHeight / naturalHeight);
  const scaleFactor = effectiveStyle.scale ?? 1;
  const scale = Math.max(minScale * 0.5, minScale * scaleFactor);

  const scaledWidth = naturalWidth * scale;
  const scaledHeight = naturalHeight * scale;
  const maxOffsetX = (scaledWidth - containerWidth) / 2;
  const maxOffsetY = (scaledHeight - containerHeight) / 2;

  const posX = effectiveStyle.positionX ?? 50;
  const posY = effectiveStyle.positionY ?? 50;
  const offsetX = ((posX - 50) / 50) * maxOffsetX;
  const offsetY = ((posY - 50) / 50) * maxOffsetY;

  mediaEl.setCssStyles({
    position: "absolute",
    width: `${scaledWidth}px`,
    height: `${scaledHeight}px`,
    objectFit: "cover",
    left: `${containerWidth / 2 - scaledWidth / 2 + offsetX}px`,
    top: `${containerHeight / 2 - scaledHeight / 2 + offsetY}px`,
  });
}

export function createMediaDomElement(
  doc: Document,
  resourceUrl: string,
  mediaType: MediaType,
  effectiveStyle: WallpaperStyle
): MediaElement {
  const isVideo = mediaType === "video";
  if (isVideo) {
    const video = doc.createElement("video");
    video.className = "better-bg-media";
    video.dataset.srcUrl = resourceUrl;
    video.src = resourceUrl;
    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.playbackRate = effectiveStyle.playbackSpeed ?? 1;
    return video;
  }

  const img = doc.createElement("img");
  img.className = "better-bg-media";
  img.dataset.srcUrl = resourceUrl;
  img.src = resourceUrl;
  img.decoding = "async";
  return img;
}

export async function mountOrCrossfadeMedia(
  doc: Document,
  resourceUrl: string | null,
  mediaType: MediaType,
  settings: BetterBackgroundSettings,
  effectiveStyle: WallpaperStyle
): Promise<void> {
  const gen = (mountGenerationByDoc.get(doc) ?? 0) + 1;
  mountGenerationByDoc.set(doc, gen);
  const isStale = (): boolean => mountGenerationByDoc.get(doc) !== gen;

  applyBodyClassesAndDynamicCss(doc, settings);

  if (!settings.enabled || !resourceUrl) {
    const existing = doc.getElementById(CONTAINER_ID);
    if (existing) {
      existing.classList.add("better-bg-hidden");
      existing.setCssStyles({ opacity: "0" });
      const videos = Array.from(existing.querySelectorAll<HTMLVideoElement>("video.better-bg-media"));
      for (const video of videos) {
        video.pause();
      }
    }
    return;
  }

  const docWin = getDocWindow(doc);
  const container = ensureContainer(doc, settings, effectiveStyle);
  container.classList.remove("better-bg-hidden");
  const currentMedia = container.querySelector<MediaElement>(".better-bg-media:last-of-type");

  if (
    currentMedia &&
    currentMedia.dataset.srcUrl === resourceUrl &&
    !isMediaBroken(currentMedia)
  ) {
    mediaOwnerGen.set(currentMedia, gen);
    cancelMediaRemoval(currentMedia);
    currentMedia.classList.remove("better-bg-media-hidden");
    currentMedia.classList.add("better-bg-media-visible");

    const siblings = Array.from(container.querySelectorAll<MediaElement>(".better-bg-media"));
    for (const el of siblings) {
      if (el !== currentMedia) {
        disposeMediaElement(el);
      }
    }

    if (currentMedia instanceof HTMLVideoElement) {
      currentMedia.playbackRate = effectiveStyle.playbackSpeed ?? 1;
      if (doc.hidden && settings.pauseVideoWhenHidden) {
        currentMedia.pause();
      } else if (currentMedia.paused) {
        currentMedia.play().catch(() => {});
      }
    }
    applyMediaGeometry(currentMedia, container, effectiveStyle);
    return;
  }

  inFlightMountsByDoc.set(doc, (inFlightMountsByDoc.get(doc) ?? 0) + 1);
  const newMedia = createMediaDomElement(doc, resourceUrl, mediaType, effectiveStyle);
  mediaOwnerGen.set(newMedia, gen);

  try {
    const durationMs = Math.max(0, settings.transitionDurationMs ?? 700);
    const shouldAnimate = !doc.hidden && durationMs > 0;
    const transitionValue = shouldAnimate ? `opacity ${durationMs}ms ease-in-out` : "none";

    newMedia.classList.add("better-bg-media-hidden");
    newMedia.setCssStyles({ transition: transitionValue });
    container.appendChild(newMedia);

    await waitForMediaReady(newMedia);
    if (isStale()) {
      if (mediaOwnerGen.get(newMedia) === gen) {
        disposeMediaElement(newMedia);
      }
      return;
    }

    applyMediaGeometry(newMedia, container, effectiveStyle);

    if (newMedia instanceof HTMLVideoElement) {
      if (doc.hidden && settings.pauseVideoWhenHidden) {
        newMedia.pause();
      } else {
        newMedia.play().catch(() => {});
      }
    }

    if (!doc.hidden && durationMs > 0) {
      await waitForNextFrame(doc);
      if (isStale()) {
        if (mediaOwnerGen.get(newMedia) === gen) {
          disposeMediaElement(newMedia);
        }
        return;
      }
    }

    cancelMediaRemoval(newMedia);
    newMedia.classList.remove("better-bg-media-hidden");
    newMedia.classList.add("better-bg-media-visible");

    const animateOut = !doc.hidden && durationMs > 0;
    const allMedias = Array.from(container.querySelectorAll<MediaElement>(".better-bg-media"));
    for (const oldEl of allMedias) {
      if (oldEl === newMedia) continue;
      if (!animateOut) {
        disposeMediaElement(oldEl);
      } else {
        oldEl.setCssStyles({ transition: `opacity ${durationMs}ms ease-in-out` });
        oldEl.classList.remove("better-bg-media-visible");
        oldEl.classList.add("better-bg-media-hidden");
        scheduleMediaRemoval(docWin, oldEl, durationMs + 150);
      }
    }
  } finally {
    inFlightMountsByDoc.set(doc, Math.max(0, (inFlightMountsByDoc.get(doc) ?? 1) - 1));
  }
}

export function cleanupWindowDom(doc: Document): void {
  mountGenerationByDoc.set(doc, (mountGenerationByDoc.get(doc) ?? 0) + 1);
  const container = doc.getElementById(CONTAINER_ID);
  if (container) {
    const medias = Array.from(container.querySelectorAll<MediaElement>(".better-bg-media"));
    for (const el of medias) {
      disposeMediaElement(el);
    }
    container.remove();
  }
  doc.getElementById(DYNAMIC_STYLE_ID)?.remove();
  doc.documentElement?.style.removeProperty("background-color");
  if (doc.body) {
    doc.body.classList.remove(
      "better-bg-active",
      "better-bg-behind",
      "better-bg-overlay",
      "better-bg-solid-embeds",
      "better-bg-translucent-embeds",
      "better-bg-readability-halo",
      "better-bg-readability-glass",
      "better-bg-readability-tint",
      "better-bg-translucent-sidebars",
      "better-bg-live-settings"
    );
    doc.body.style.removeProperty("background-color");
  }
}
