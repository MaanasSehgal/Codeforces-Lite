// isFirefox and browserAPI come from content.js, which the manifest loads first.
const currentURL = window.location.href;
let styleElement;
let customStyleElement;

// The browser PDF viewer is not a Codeforces page, so the dark theme never applies to it.
const isNonHtmlDocument = document.contentType !== "text/html";

/**
 * Selectors of the Codeforces header logo, never a file name: sponsors change the file.
 * - HEADER: the logo link inside the page header. It wins when present.
 * - LOOSE: any image titled or named Codeforces. It is the fallback for other headers.
 */
const DARK_LOGO_HEADER_SELECTOR = '#header a[href="/"] img';
const DARK_LOGO_LOOSE_SELECTOR = 'img[title="Codeforces"], img[alt="Codeforces"]';

/** Channel value (0 to 255) of the logo text on the dark header. */
const DARK_LOGO_TEXT_LIGHTNESS = 240;

/** Colors with a chroma below this value count as white, gray or black. */
const DARK_LOGO_CHROMA_RANGE = 80;

/** Largest logo, in pixels, that the pixel conversion accepts. A larger image keeps the real logo. */
const DARK_LOGO_MAX_PIXELS = 1000000;

/**
 * The dark logo on the page, or undefined when it is off.
 * - source: the real logo, hidden while the copy shows.
 * - overlay: the copy. Undefined while it builds.
 * - cleanups: functions that stop what keeps the copy aligned.
 */
let darkLogo;

/** Counts every removal. A build that started before a removal must not mount its copy. */
let darkLogoRunId = 0;

const injectDarkModeCSS = () => {
  if (isNonHtmlDocument) {
    return;
  }

  styleElement = document.createElement("style");
  styleElement.textContent = `
            html {
                background-color: #000000 !important;
            }
                
            body {
                filter: invert(1) hue-rotate(160deg) !important;
            }

            /* for undo filter */
            img, picture, video, iframe, embed, object, canvas, .legendColorBox, #legend_unordered_list li svg, .login-google-icon, .welldone, #heatmap-tooltip, #cf-heatmap svg rect:not([fill="#ebedf0"]) {
                filter: invert(1) hue-rotate(-160deg) !important;
            }

            .problems .accepted-problem td.act {
                background-color: #44ff44 !important;
            }

            .problems .accepted-problem td.id {
                border-left: 6px solid #44ff44 !important;
            }

            .problems .rejected-problem td.act {
                background-color: #ffff00 !important
            }

            .problems .rejected-problem td.id {
                border-left: 6px solid #ffff00 !important;
            }

            .red-link {
                filter: invert(0.95) hue-rotate(-160deg) !important;
            }

            .tex-font-style-tt {
                font-weight: 600 !important;
            }

            .user-gray, .user-green, .user-cyan, .user-violet, .user-orange, .user-red, .user-legendary {
                filter: invert(0.95) hue-rotate(-160deg) !important;
            }

            .user-blue {
                filter: invert(0.2) !important;
                color: #0000ff !important;
            }

            .user-legendary span, .user-4000 span {
                filter: invert(0.95) hue-rotate(-160deg) !important;
            }

            table {
                filter: brightness(0.99) !important;
            }

            img[alt="ITMO University"], img.tex-formula, img.tex-graphics {
                filter: none !important;
            }

            .dark-mode-logo-source {
                opacity: 0 !important;
            }

            .dark-mode-logo-overlay {
                position: absolute !important;
                pointer-events: none !important;
                filter: none !important;
            }

            .login-button-custom {
                background-color: #423dc8 !important;
            }

            input, textarea, select {
                background-color: #dadadd !important;
                color: #000000 !important;
                border: none !important;
                border-radius: 4px !important;
                padding-top: 4px !important;
                padding-bottom: 4px !important;
            }

            button {
                background-color: #2a2a2a !important;
                color: #e0e0e0 !important;
                border-color: #555 !important;
            }

            a {
                color: #122A70 !important;
            }

            .menu-list-container a, .second-level-menu-list a {
                color: #000000 !important;
            }

            /* cf-heatmap */
            #cf-heatmap svg rect:not([fill="#ebedf0"]) {
                opacity: 1 !important;
            }

            #heatmap-tooltip > a {
                color: #197AF6 !important;
            }

            ::-webkit-scrollbar {
                background: #2a2a2a !important;
            }

            ::-webkit-scrollbar-track {
                background: #2a2a2a;
            }

            ::-webkit-scrollbar-thumb {
                background: #555;
            }

            ::selection {
                background-color: #bb86fc;
                color: #121212;
            }
        `;
  document.addEventListener("DOMContentLoaded", () => {
    document.head.appendChild(styleElement);
  });

  if (document.head) {
    document.head.appendChild(styleElement);
  } else {
    const observer = new MutationObserver(() => {
      if (document.head) {
        document.head.appendChild(styleElement);
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  }

  browserAPI.storage.local.get("themeCustomSettings", (result) => {
    if (result.themeCustomSettings) {
      applyCustomThemeSettings(result.themeCustomSettings);
    }
  });
};

const applyCustomThemeSettings = (settings) => {
  if (isNonHtmlDocument) {
    return;
  }

  if (customStyleElement) {
    customStyleElement.remove();
  }

  const { brightness, contrast, sepia, grayscale, invert } = settings;
  customStyleElement = document.createElement("style");
  customStyleElement.textContent = `
      html {
        filter: 
          brightness(${brightness}%) 
          contrast(${contrast}%) 
          sepia(${sepia}%) 
          grayscale(${grayscale}%)
          invert(${invert}%) !important;
      }
    `;

  if (document.head) {
    document.head.appendChild(customStyleElement);
  }
};

const sortToggleImgInvert = () => {
  if (!currentURL.includes("codeforces.com/problemset")) {
    return;
  }
  const anchorElements = document.querySelectorAll("a.non-decorated");

  anchorElements.forEach((anchor) => {
    const imgElements = anchor.querySelectorAll("img");
    if (imgElements && imgElements.length > 1) {
      imgElements[1].classList.add("custom-image");
    }
  });
};

const removeSortToggleImgInvert = () => {
  if (!currentURL.includes("codeforces.com/problemset")) {
    return;
  }
  const anchorElements = document.querySelectorAll("a.non-decorated");

  anchorElements.forEach((anchor) => {
    const imgElements = anchor.querySelectorAll("img");
    if (imgElements && imgElements.length > 1) {
      imgElements[1].classList.remove("custom-image");
    }
  });
};

/**
 * Converts one light mode logo pixel to a dark mode pixel on a transparent background.
 * White and gray pixels become light text. Their alpha is their darkness.
 * Colored pixels keep their color. Their alpha falls only where they blend toward white.
 *
 * @param {number} red
 * @param {number} green
 * @param {number} blue
 * @returns {number[]} The red, green, blue and alpha channels, each 0 to 255.
 */
const convertLogoPixel = (red, green, blue) => {
  // Weigh the pixel between white or gray text and a colored shape.
  const lowest = Math.min(red, green, blue);
  const chroma = Math.max(red, green, blue) - lowest;
  const neutralWeight = Math.max(0, 1 - chroma / DARK_LOGO_CHROMA_RANGE);
  const neutralAlpha = 1 - lowest / 255;
  const coloredAlpha = Math.min(1, chroma / DARK_LOGO_CHROMA_RANGE);
  const alpha = neutralWeight * neutralAlpha + (1 - neutralWeight) * coloredAlpha;

  // A pixel with no alpha has no color to keep.
  if (alpha === 0) {
    return [0, 0, 0, 0];
  }

  // Remove the white that the pixel blended with, then mix in the light text color.
  const [convertedRed, convertedGreen, convertedBlue] = [red, green, blue].map((channel) => {
    const coloredChannel = Math.min(255, Math.max(0, (channel - (1 - alpha) * 255) / alpha));
    return neutralWeight * DARK_LOGO_TEXT_LIGHTNESS + (1 - neutralWeight) * coloredChannel;
  });

  // Return the pixel with its alpha as a channel.
  return [convertedRed, convertedGreen, convertedBlue, alpha * 255];
};

/**
 * Builds the dark mode logo: the same picture with a transparent background and light text.
 * Colored pixels keep their light mode color exactly, because the result shows outside the filtered body.
 *
 * @param {string} sourceUrl - Logo image URL. Its server must allow cross-origin reads.
 * @returns {Promise<string>} A PNG data URL. Rejects when the image cannot load or read.
 */
const buildDarkLogoUrl = async (sourceUrl) => {
  // Load the image with cross-origin access so the canvas stays readable.
  const logoImage = new Image();
  logoImage.crossOrigin = "anonymous";
  logoImage.src = sourceUrl;
  await logoImage.decode();

  // Keep a very large image as it is.
  const { naturalWidth, naturalHeight } = logoImage;
  if (naturalWidth * naturalHeight > DARK_LOGO_MAX_PIXELS) {
    throw new Error("The Codeforces logo is too large to convert.");
  }

  // Draw the logo on white, the background that the light mode logo expects.
  const canvas = document.createElement("canvas");
  canvas.width = naturalWidth;
  canvas.height = naturalHeight;
  const canvasContext = canvas.getContext("2d");
  canvasContext.fillStyle = "#ffffff";
  canvasContext.fillRect(0, 0, naturalWidth, naturalHeight);
  canvasContext.drawImage(logoImage, 0, 0);

  // Convert every pixel.
  const logoPixels = canvasContext.getImageData(0, 0, naturalWidth, naturalHeight);
  const { data: channels } = logoPixels;
  for (let index = 0; index < channels.length; index += 4) {
    channels.set(convertLogoPixel(channels[index], channels[index + 1], channels[index + 2]), index);
  }
  canvasContext.putImageData(logoPixels, 0, 0);

  // Return the copy as an image URL.
  return canvas.toDataURL("image/png");
};

/**
 * Keeps the dark logo over the real logo. Rebuilds the copy when the page replaced the real logo.
 * Does nothing while the copy is off or still building.
 */
const alignDarkLogo = () => {
  // Skip while the copy is off or still building.
  if (!darkLogo?.overlay) {
    return;
  }

  // A replaced header leaves a detached logo, so the copy needs a new real logo.
  const { source, overlay } = darkLogo;
  if (!source.isConnected) {
    removeDarkModeLogo();
    applyDarkModeLogo();
    return;
  }

  // Cover the real logo in document coordinates.
  const { left, top, width, height } = source.getBoundingClientRect();
  Object.assign(overlay.style, {
    left: `${left + window.scrollX}px`,
    top: `${top + window.scrollY}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
};

/** Removes the dark logo, stops any build in progress and shows the real logo again. */
const removeDarkModeLogo = () => {
  // Stop any build in progress.
  darkLogoRunId += 1;
  if (!darkLogo) {
    return;
  }

  // Show the real logo and drop the copy.
  const { source, overlay, cleanups } = darkLogo;
  source.classList.remove("dark-mode-logo-source");
  overlay?.remove();
  cleanups.forEach((cleanup) => cleanup());
  darkLogo = undefined;
};

/**
 * Starts every trigger that keeps the copy over the real logo: layout size, page changes,
 * window size, web fonts and the real logo load.
 * Stores the functions that stop them in the dark logo state.
 */
const keepDarkLogoAligned = () => {
  const { source, cleanups } = darkLogo;
  const resizeObserver = new ResizeObserver(alignDarkLogo);
  resizeObserver.observe(source);
  resizeObserver.observe(document.body);
  const mutationObserver = new MutationObserver(alignDarkLogo);
  mutationObserver.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", alignDarkLogo);
  source.addEventListener("load", alignDarkLogo);
  document.fonts.ready.then(alignDarkLogo);
  cleanups.push(
    () => resizeObserver.disconnect(),
    () => mutationObserver.disconnect(),
    () => window.removeEventListener("resize", alignDarkLogo),
    () => source.removeEventListener("load", alignDarkLogo)
  );
};

/**
 * Shows the Codeforces header logo in its true colors on the dark header.
 * The real logo stays in the page, invisible, and a processed copy sits above the filtered body.
 * Does nothing when the dark style is not on the page or the page has no logo.
 * The real logo stays visible, with the page image filter, when the copy cannot be built.
 */
const applyDarkModeLogo = async () => {
  // A late DOM ready callback can arrive after the theme switched to light.
  if (isNonHtmlDocument || darkLogo || !styleElement?.isConnected) {
    return;
  }

  // Find the real logo.
  const logoSource = document.querySelector(DARK_LOGO_HEADER_SELECTOR) ?? document.querySelector(DARK_LOGO_LOOSE_SELECTOR);
  if (!logoSource) {
    return;
  }

  // Hide the real logo at once so it never shows with the page filter.
  const runId = darkLogoRunId;
  const { classList, currentSrc, src } = logoSource;
  darkLogo = { source: logoSource, overlay: undefined, cleanups: [] };
  classList.add("dark-mode-logo-source");

  // Swap in the copy once it is built.
  try {
    const darkLogoUrl = await buildDarkLogoUrl(currentSrc || src);

    // The theme switched off, or a newer build started, while this copy was building.
    if (runId !== darkLogoRunId) {
      return;
    }

    // Place the copy above the body, which holds the page filter.
    const overlay = document.createElement("img");
    overlay.className = "dark-mode-logo-overlay";
    overlay.alt = "";
    overlay.src = darkLogoUrl;
    darkLogo.overlay = overlay;
    document.documentElement.appendChild(overlay);

    // Keep the copy over the real logo when the page changes.
    keepDarkLogoAligned();
    alignDarkLogo();
  } catch (error) {
    // A newer run owns the state, so only the current run falls back to the real logo.
    if (runId === darkLogoRunId) {
      console.warn(error);
      removeDarkModeLogo();
    }
  }
};
