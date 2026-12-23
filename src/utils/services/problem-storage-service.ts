import { toast } from "sonner";
import type { TestCaseArray } from "src/types/types";
import {
  getSavedCode,
  getTotalCodeSize,
  saveCode,
  saveTestCases,
  SaveOutcome,
} from "src/utils/storage/codeStorage";
import { SINGLE_CODE_LIMIT_BYTES } from "src/data/constants";
import { isUntouchedTemplate } from "src/utils/codeHandlers";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";

/**
 * Saves the editor code and the test cases of a problem to browser storage, and tells the user
 * once when a save is refused.
 */
class ProblemStorageService {
  /**
   * Slugs whose save failure has already been reported, so the autosave debounce does not
   * raise a toast every keystroke. A slug leaves the set once it saves again, so freeing
   * space or shrinking the file re-arms the warning.
   */
  #slugsWithReportedFailure = new Set<string>();

  /**
   * The editor code as this panel last loaded or saved it. Code that still equals it holds no edit
   * of this panel.
   */
  #lastSyncedCode: string | null = null;

  /**
   * Remembers the code that the editor just loaded for the open problem.
   */
  rememberLoadedCode(editor: monaco.editor.IStandaloneCodeEditor | null) {
    this.#lastSyncedCode = editor?.getValue() ?? null;
  }

  /**
   * Returns true when another window saved newer code for the open problem and this panel holds no
   * edit that the newer code would replace. A saved template that nobody edited is not newer code.
   */
  hasNewerSavedCode(slug: string, editor: monaco.editor.IStandaloneCodeEditor | null) {
    const code = editor?.getValue();
    const { code: savedCode = "" } = getSavedCode(slug) ?? {};
    return code === this.#lastSyncedCode && savedCode !== code && !isUntouchedTemplate(savedCode);
  }

  /**
   * Reads the editor and persists it against `slug`. Synchronous on purpose: the save
   * paths run from tab events and from page teardown, and an `await` in either creates
   * a window where a second event interleaves and writes one problem's code under
   * another problem's slug.
   * Code without an edit of this panel never replaces other saved code: the panel of another
   * window saved that later.
   */
  saveCodeForSlug(
    slug: string | null,
    editor: monaco.editor.IStandaloneCodeEditor | null
  ): SaveOutcome {
    if (!slug || !editor) {
      return { status: "saved" };
    }

    const code = editor.getValue();
    // The editor is empty until the first load, and an empty save would replace real code.
    if (!code && this.#lastSyncedCode === null) {
      return { status: "saved" };
    }
    if (code === this.#lastSyncedCode && (getSavedCode(slug)?.code ?? code) !== code) {
      return { status: "saved" };
    }

    const position = editor.getPosition();
    const cursorOffset = position ? editor.getModel()?.getOffsetAt(position) : undefined;

    const saveOutcome = saveCode(slug, code, cursorOffset);
    this.#reportOutcome(slug, saveOutcome);
    if (saveOutcome.status === "saved") {
      this.#lastSyncedCode = code;
    }
    return saveOutcome;
  }

  /**
   * Saves the test cases of a problem. Does nothing without a slug or without test cases.
   */
  saveTestCaseForSlug(slug: string | null, testCasesToSave: TestCaseArray) {
    if (!slug || !testCasesToSave?.testCases?.length) {
      return;
    }
    saveTestCases(slug, testCasesToSave);
  }

  /**
   * Returns the total size in bytes of the saved codes.
   */
  initializeStorage(): number {
    return getTotalCodeSize();
  }

  /**
   * A refused save is indistinguishable from the disappearing-code bug this whole path
   * exists to prevent, so the user is told once per problem which of the two limits
   * they hit and what to do about it.
   */
  #reportOutcome(slug: string, saveOutcome: SaveOutcome) {
    if (saveOutcome.status === "saved") {
      this.#slugsWithReportedFailure.delete(slug);
      return;
    }

    if (this.#slugsWithReportedFailure.has(slug)) {
      return;
    }
    this.#slugsWithReportedFailure.add(slug);

    if (saveOutcome.status === "storage-full") {
      toast.error(
        "Browser storage is full, so this code could not be saved. Delete saved codes from Settings to free up space.",
        { duration: 8000 }
      );
      return;
    }

    toast.error(
      `Code is too large to save (${this.#convertToMegabytes(saveOutcome.size)}MB, limit ${this.#convertToMegabytes(SINGLE_CODE_LIMIT_BYTES)}MB). It will not be restored later.`,
      { duration: 8000 }
    );
  }

  /**
   * Returns a byte count as megabytes with one decimal.
   */
  #convertToMegabytes(byteCount: number): string {
    return (byteCount / (1024 * 1024)).toFixed(1);
  }
}

export default new ProblemStorageService();
