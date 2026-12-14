import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { DEFAULT_EDITOR_FONT_FAMILY } from "src/data/constants";
import jetBrainsMonoRegular from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2";
import jetBrainsMonoBold from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2";
import firaCodeRegular from "@fontsource/fira-code/files/fira-code-latin-400-normal.woff2";
import firaCodeBold from "@fontsource/fira-code/files/fira-code-latin-700-normal.woff2";
import cascadiaCodeRegular from "@fontsource/cascadia-code/files/cascadia-code-latin-400-normal.woff2";
import cascadiaCodeBold from "@fontsource/cascadia-code/files/cascadia-code-latin-700-normal.woff2";
import sourceCodeProRegular from "@fontsource/source-code-pro/files/source-code-pro-latin-400-normal.woff2";
import sourceCodeProBold from "@fontsource/source-code-pro/files/source-code-pro-latin-700-normal.woff2";
import robotoMonoRegular from "@fontsource/roboto-mono/files/roboto-mono-latin-400-normal.woff2";
import robotoMonoBold from "@fontsource/roboto-mono/files/roboto-mono-latin-700-normal.woff2";
import ubuntuMonoRegular from "@fontsource/ubuntu-mono/files/ubuntu-mono-latin-400-normal.woff2";
import ubuntuMonoBold from "@fontsource/ubuntu-mono/files/ubuntu-mono-latin-700-normal.woff2";

const fontFamilyToLoadPromiseMap = new Map<string, Promise<void>>();
let latestRequestedFontFamily = DEFAULT_EDITOR_FONT_FAMILY;

/**
 * Fonts the editor offers, in menu order.
 * - value: the key kept in the `fontFamily` editor setting.
 * - label: the menu text.
 * - family: the CSS font family name. Empty for the platform font.
 * - regularUrl, boldUrl: the bundled font files, Latin subset, weights 400 and 700.
 */
export const EDITOR_FONT_FAMILY_OPTIONS = Object.freeze([
  {
    value: DEFAULT_EDITOR_FONT_FAMILY,
    label: "Editor default",
    family: "",
    regularUrl: "",
    boldUrl: "",
  },
  {
    value: "jetbrains-mono",
    label: "JetBrains Mono",
    family: "JetBrains Mono",
    regularUrl: jetBrainsMonoRegular,
    boldUrl: jetBrainsMonoBold,
  },
  {
    value: "fira-code",
    label: "Fira Code",
    family: "Fira Code",
    regularUrl: firaCodeRegular,
    boldUrl: firaCodeBold,
  },
  {
    value: "cascadia-code",
    label: "Cascadia Code",
    family: "Cascadia Code",
    regularUrl: cascadiaCodeRegular,
    boldUrl: cascadiaCodeBold,
  },
  {
    value: "source-code-pro",
    label: "Source Code Pro",
    family: "Source Code Pro",
    regularUrl: sourceCodeProRegular,
    boldUrl: sourceCodeProBold,
  },
  {
    value: "roboto-mono",
    label: "Roboto Mono",
    family: "Roboto Mono",
    regularUrl: robotoMonoRegular,
    boldUrl: robotoMonoBold,
  },
  {
    value: "ubuntu-mono",
    label: "Ubuntu Mono",
    family: "Ubuntu Mono",
    regularUrl: ubuntuMonoRegular,
    boldUrl: ubuntuMonoBold,
  },
]);

/**
 * Returns the stored editor font when the editor still offers it, else the default.
 * Settings saved before the font setting existed have no `fontFamily`.
 *
 * @param {string | undefined} storedFontFamily - The `fontFamily` value of the editor settings.
 */
export const resolveEditorFontFamily = (storedFontFamily: string | undefined): string =>
  EDITOR_FONT_FAMILY_OPTIONS.some(({ value }) => value === storedFontFamily)
    ? (storedFontFamily as string)
    : DEFAULT_EDITOR_FONT_FAMILY;

/**
 * Returns the Monaco `fontFamily` option for an editor font.
 * Monaco adds the platform font after a custom family, so a font that fails to load falls back to it.
 *
 * @param {string | undefined} storedFontFamily - The `fontFamily` value of the editor settings.
 */
export const getEditorFontStack = (storedFontFamily: string | undefined): string => {
  const { family } = selectEditorFontOption(storedFontFamily);
  return family ? `"${family}"` : monaco.editor.EditorOptions.fontFamily.defaultValue;
};

/**
 * Shows the chosen font in every open editor once its files load.
 * Measures the text again after the load, so the cursor stays on the characters.
 *
 * @param {string | undefined} storedFontFamily - The `fontFamily` value of the editor settings.
 */
export const applyEditorFontFamily = async (
  storedFontFamily: string | undefined
): Promise<void> => {
  // Load the files of the newest pick.
  const fontFamily = resolveEditorFontFamily(storedFontFamily);
  latestRequestedFontFamily = fontFamily;
  await loadEditorFontFiles(fontFamily);

  // Skip a font that a newer pick replaced while its files loaded.
  if (fontFamily !== latestRequestedFontFamily) {
    return;
  }

  // Show the font in every editor.
  const fontStack = getEditorFontStack(fontFamily);
  monaco.editor.getEditors().forEach((editor) => {
    editor.updateOptions({ fontFamily: fontStack });
  });
  monaco.editor.remeasureFonts();
};

/**
 * Returns the menu option of an editor font. Returns the default option for an unknown key.
 */
const selectEditorFontOption = (storedFontFamily: string | undefined) => {
  const fontFamily = resolveEditorFontFamily(storedFontFamily);
  return (
    EDITOR_FONT_FAMILY_OPTIONS.find(({ value }) => value === fontFamily) ??
    EDITOR_FONT_FAMILY_OPTIONS[0]
  );
};

/**
 * Loads the bundled files of an editor font, once per session.
 * Resolves also when a file fails to load: the editor then shows the platform font.
 */
const loadEditorFontFiles = (fontFamily: string): Promise<void> => {
  // The platform font has no files to load.
  const { family, regularUrl, boldUrl } = selectEditorFontOption(fontFamily);
  if (!family) {
    return Promise.resolve();
  }

  // Reuse the load of an earlier pick.
  const existingLoadPromise = fontFamilyToLoadPromiseMap.get(fontFamily);
  if (existingLoadPromise) {
    return existingLoadPromise;
  }

  // Register both weights and wait for both files.
  const fontFaces = [
    new FontFace(family, `url(${regularUrl}) format("woff2")`, { weight: "400" }),
    new FontFace(family, `url(${boldUrl}) format("woff2")`, { weight: "700" }),
  ];
  const loadPromise = Promise.all(
    fontFaces.map(async (fontFace) => {
      document.fonts.add(fontFace);
      await fontFace.load();
    })
  )
    .then(() => undefined)
    .catch((error) => {
      console.error(`Failed to load the editor font ${family}`, error);
    });
  fontFamilyToLoadPromiseMap.set(fontFamily, loadPromise);
  return loadPromise;
};
