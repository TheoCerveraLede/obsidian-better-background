// src/wallpaperDom.js
import { Platform } from "obsidian";

const CONTAINER_ID = "better-bg-container";
const DYNAMIC_STYLE_ID = "better-bg-dynamic-styles";

export function waitForMediaReady(element, timeoutMs = 2500) {
  if (element instanceof HTMLImageElement) {
    if (element.complete && element.naturalWidth > 0) {
      return Promise.resolve();
    }
  } else if (element instanceof HTMLVideoElement) {
    if (element.videoWidth > 0) {
      return Promise.resolve();
    }
  }

  return Promise.race([
    new Promise((resolve) => {
      const eventName = element instanceof HTMLImageElement ? "load" : "loadedmetadata";
      element.addEventListener(eventName, () => resolve(), { once: true });
      element.addEventListener("error", () => resolve(), { once: true });
    }),
    new Promise((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}

export function computeEffectiveStyle(slot, settings) {
  const base = settings.useGlobalStyle ? settings.globalStyle : slot;
  return {
    opacity: base.opacity ?? 18,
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

export function applyBodyClassesAndDynamicCss(doc, settings) {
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

  let styleEl = doc.getElementById(DYNAMIC_STYLE_ID);
  if (!settings.enabled) {
    styleEl?.remove();
    clearCustomVars(doc, settings.customTransparentVars);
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

  // Optional custom base color behind wallpaper (set on both html and body)
  if (isBehind && settings.customBaseColor && settings.customBaseColor.trim() !== "") {
    const customCol = settings.customBaseColor.trim();
    doc.documentElement?.style.setProperty("background-color", customCol, "important");
    body.style.setProperty("background-color", customCol, "important");
  } else {
    doc.documentElement?.style.removeProperty("background-color");
    body.style.removeProperty("background-color");
  }

  // Dynamic CSS variables for glass card, sidebars, embeds, and modal styles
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

  // Modal styling — targets Obsidian's actual .modal-bg element!
  const { effect, blurRadius, dimOpacity, dimColor, disableModalBg } = settings.modalStyle;
  let modalCss = "";
  if (isBehind) {
    if (disableModalBg || effect === "none") {
      modalCss = `.modal-container .modal-bg { background: transparent !important; backdrop-filter: none !important; opacity: 0 !important; }`;
    } else if (effect) {
      const dimRgb = dimColor === "white" ? "255, 255, 255" : "0, 0, 0";
      const effectiveDim = (settings.translucentSettingsModal ?? true)
        ? Math.min(dimOpacity ?? 0.45, 0.3)
        : (dimOpacity ?? 0.45);
      const modalBg = effect.includes("dim") ? `rgba(${dimRgb}, ${effectiveDim})` : "transparent";
      const modalBackdrop = effect.includes("blur") ? `blur(${blurRadius ?? 6}px)` : "none";
      modalCss = `
        .modal-container .modal-bg {
          background-color: ${modalBg} !important;
          backdrop-filter: ${modalBackdrop} !important;
          -webkit-backdrop-filter: ${modalBackdrop} !important;
          opacity: 1 !important;
        }
      `;
    }
  }

  let customVarsCss = "";
  if (isBehind && Array.isArray(settings.customTransparentVars)) {
    const varLines = settings.customTransparentVars
      .map((item) => item?.attribute?.trim())
      .filter((attr) => attr && attr.startsWith("--") && /^--[a-zA-Z0-9_-]+$/.test(attr))
      .map((attr) => `${attr}: transparent !important;`);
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
    ${customVarsCss}
    ${modalCss}
  `;
}

export function clearCustomVars(doc, varsList) {
  const el = doc.body;
  if (!el || !Array.isArray(varsList)) return;
  for (const item of varsList) {
    const attr = item?.attribute?.trim();
    if (attr && attr.startsWith("--")) {
      el.style.removeProperty(attr);
    }
  }
}

export function ensureContainer(doc, settings, effectiveStyle) {
  let container = doc.getElementById(CONTAINER_ID);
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

export function updateContainerStyles(container, settings, effectiveStyle) {
  if (!container) return;

  const isBehind = settings.renderMode === "behind-content";
  // Key fix: opacity is NEVER locked to 100% — user has full 0..100% control in behind-content mode!
  const opacityFraction = Math.max(0, Math.min(1, (effectiveStyle.opacity ?? 18) / 100));
  const zIndex = isBehind ? "0" : `${effectiveStyle.overlayZIndex ?? 5}`;

  const width = Platform.isMobileApp
    ? settings.mobileBackgroundWidth || "100vw"
    : "100vw";
  const height = Platform.isMobileApp
    ? settings.mobileBackgroundHeight || "100vh"
    : "100vh";

  Object.assign(container.style, {
    width,
    height,
    opacity: settings.enabled ? `${opacityFraction}` : "0",
    zIndex,
    mixBlendMode: effectiveStyle.blendMode || "normal",
    filter: `blur(${effectiveStyle.blurRadius ?? 0}px) brightness(${effectiveStyle.brightness ?? 100}%) contrast(${effectiveStyle.contrast ?? 100}%) saturate(${effectiveStyle.saturation ?? 100}%)`,
  });
}

export function applyMediaGeometry(mediaEl, container, effectiveStyle) {
  if (!mediaEl || !container) return;

  if (!effectiveStyle.reposition) {
    Object.assign(mediaEl.style, {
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

  const containerWidth = container.clientWidth || window.innerWidth || 1920;
  const containerHeight = container.clientHeight || window.innerHeight || 1080;
  const isImage = mediaEl.tagName === "IMG";
  const naturalWidth = (isImage ? mediaEl.naturalWidth : mediaEl.videoWidth) || containerWidth;
  const naturalHeight = (isImage ? mediaEl.naturalHeight : mediaEl.videoHeight) || containerHeight;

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

  Object.assign(mediaEl.style, {
    position: "absolute",
    width: `${scaledWidth}px`,
    height: `${scaledHeight}px`,
    objectFit: "cover",
    left: `${containerWidth / 2 - scaledWidth / 2 + offsetX}px`,
    top: `${containerHeight / 2 - scaledHeight / 2 + offsetY}px`,
  });
}

export function createMediaDomElement(doc, resourceUrl, mediaType, effectiveStyle) {
  const isVideo = mediaType === "video";
  const el = isVideo ? doc.createElement("video") : doc.createElement("img");
  el.className = "better-bg-media";
  el.dataset.srcUrl = resourceUrl;
  el.src = resourceUrl;

  if (isVideo) {
    el.autoplay = true;
    el.loop = true;
    el.muted = true;
    el.playsInline = true;
    el.playbackRate = effectiveStyle.playbackSpeed ?? 1;
  } else {
    el.decoding = "async";
  }

  return el;
}

export async function mountOrCrossfadeMedia(doc, resourceUrl, mediaType, settings, effectiveStyle) {
  applyBodyClassesAndDynamicCss(doc, settings);

  if (!settings.enabled || !resourceUrl) {
    const existing = doc.getElementById(CONTAINER_ID);
    if (existing) existing.classList.add("better-bg-hidden");
    return;
  }

  const container = ensureContainer(doc, settings, effectiveStyle);
  container.classList.remove("better-bg-hidden");
  const currentMedia = container.querySelector(".better-bg-media:last-of-type");

  // If same resource is already mounted, just update styles/geometry in place!
  if (currentMedia && currentMedia.dataset.srcUrl === resourceUrl) {
    if (currentMedia.tagName === "VIDEO") {
      currentMedia.playbackRate = effectiveStyle.playbackSpeed ?? 1;
    }
    applyMediaGeometry(currentMedia, container, effectiveStyle);
    return;
  }

  const newMedia = createMediaDomElement(doc, resourceUrl, mediaType, effectiveStyle);
  const durationMs = Math.max(0, settings.transitionDurationMs ?? 700);

  newMedia.classList.add("better-bg-media-hidden");
  newMedia.style.transition = durationMs > 0 ? `opacity ${durationMs}ms ease-in-out` : "none";
  container.appendChild(newMedia);

  await waitForMediaReady(newMedia);
  applyMediaGeometry(newMedia, container, effectiveStyle);

  if (newMedia.tagName === "VIDEO") {
    newMedia.play().catch(() => {});
  }

  // Trigger smooth crossfade
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  newMedia.classList.remove("better-bg-media-hidden");
  newMedia.classList.add("better-bg-media-visible");

  const allMedias = Array.from(container.querySelectorAll(".better-bg-media"));
  for (const oldEl of allMedias) {
    if (oldEl === newMedia) continue;
    oldEl.style.transition = durationMs > 0 ? `opacity ${durationMs}ms ease-in-out` : "none";
    oldEl.classList.remove("better-bg-media-visible");
    oldEl.classList.add("better-bg-media-hidden");
    window.setTimeout(() => {
      if (oldEl.tagName === "VIDEO") {
        oldEl.pause();
        oldEl.removeAttribute("src");
      }
      oldEl.remove();
    }, durationMs + 150);
  }
}

export function cleanupWindowDom(doc, settings) {
  doc.getElementById(CONTAINER_ID)?.remove();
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
  if (settings?.customTransparentVars) {
    clearCustomVars(doc, settings.customTransparentVars);
  }
}
