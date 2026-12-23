import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { TEMPLATE_CURSOR_MARKER } from "src/data/constants";
import { LANGUAGE_OPTIONS } from "src/utils/languages";
import { getSavedCode } from "src/utils/storage/codeStorage";
import { readTemplate } from "src/utils/storage/templateStorage";

/**
 * The options panel tells users to write "$0" where they want the caret in their
 * template, so in that one string the marker is authored intent and has to be parsed.
 * Saved problem code is different: it carries its caret as a separate offset, which is
 * what keeps a solution containing a literal "$0" from being mangled every time it loads.
 */
export const readTemplateWithCursor = (
  language: string
): { code: string; cursorOffset?: number } => {
  const template = readTemplate(language);
  const markerOffset = template.indexOf(TEMPLATE_CURSOR_MARKER);
  if (markerOffset === -1) {
    return { code: template };
  }

  // Every marker is removed, but only the first one places the caret. Removing the
  // later ones does not shift the first, so the offset stays valid.
  return {
    code: template.replaceAll(TEMPLATE_CURSOR_MARKER, ""),
    cursorOffset: markerOffset,
  };
};

/**
 * Returns true for code that holds no work of the user: it is blank, or equals the template of a
 * language.
 */
export const isUntouchedTemplate = (code: string) =>
  !code.trim() || LANGUAGE_OPTIONS.some(({ value }) => readTemplateWithCursor(value).code === code);

/**
 * Returns the code that a problem opens with: the saved code, or the template of the language when
 * the user has not written anything for the problem.
 */
export const readCodeOfProblem = (
  slug: string,
  language: string
): { code: string; cursorOffset?: number } => {
  const savedEntry = getSavedCode(slug);
  return savedEntry && !isUntouchedTemplate(savedEntry.code)
    ? savedEntry
    : readTemplateWithCursor(language);
};

/**
 * Replaces the editor contents and restores the caret to `cursorOffset`.
 * The caret is passed separately rather than marked inside `code`, so a solution that
 * legitimately contains "$0" is no longer mangled on load.
 */
export const loadCodeWithCursor = (
  editor: monaco.editor.IStandaloneCodeEditor | null,
  code: string,
  cursorOffset?: number
) => {
  if (!editor) {
    return;
  }

  editor.setValue(code);

  const model = editor.getModel();
  if (cursorOffset === undefined || !model) {
    return;
  }

  const clampedOffset = Math.min(Math.max(cursorOffset, 0), code.length);
  const position = model.getPositionAt(clampedOffset);

  editor.setPosition(position);
  editor.focus();
  editor.revealPositionInCenter(position);
};
