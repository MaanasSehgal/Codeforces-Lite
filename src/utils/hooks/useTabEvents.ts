import { useCFStore } from "src/zustand/useCFStore";
import { getSlug } from "src/utils/helper";
import { getSavedCode } from "src/utils/storage/codeStorage";
import ProblemStorageService from "src/utils/services/problem-storage-service";
import { loadCodeWithCursor, readTemplateWithCursor } from "src/utils/codeHandlers";
import { accessRestrictionMessage } from "src/data/constants";
import { useTestCases } from "./useTestCases";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { browserAPI } from "src/utils/browser/browserDetect";

const TAB_EVENT_TYPES = ["TAB_SWITCH", "TAB_UPDATED", "WINDOW_FOCUSED", "USER_RETURNED"];

/**
 * The window that this panel belongs to, which never changes. Null until the browser answers.
 */
let panelWindowId: number | null = null;
browserAPI.windows
  .getCurrent()
  .then(({ id }) => {
    panelWindowId = id ?? null;
  })
  .catch((error) => console.error("Failed to read the window of the panel:", error));

export const useTabEvents = () => {
  const setCurrentUrl = useCFStore((state) => state.setCurrentUrl);
  const setCurrentSlug = useCFStore((state) => state.setCurrentSlug);
  const { loadTestCases } = useTestCases();

  /**
   * Runs synchronously start to finish. The background worker fires several of these
   * message types for a single tab switch, so any suspension point here lets a second
   * event read a half-updated slug and save the visible editor under the previous
   * problem, which is what made one problem's code show up under another.
   */
  const handleTabEvents = (
    message: any,
    _sender: any,
    sendResponse: (response: any) => void,
    editor: monaco.editor.IStandaloneCodeEditor | null
  ) => {
    try {
      if (!TAB_EVENT_TYPES.includes(message?.type)) {
        sendResponse({ status: "error", message: "Unhandled message type" });
        return false;
      }

      // The tab events of every window reach every panel. A panel that follows the tab of another
      // window shows the code of the wrong problem and saves an old copy over newer code.
      const { url: newUrl, windowId = panelWindowId } = message;
      if (panelWindowId !== null && windowId !== panelWindowId) {
        sendResponse({ status: "success", message: "Tab event of another window" });
        return false;
      }

      setCurrentUrl(newUrl);

      // Read through the store rather than a captured value: this listener is
      // re-registered on render, so a closed-over slug can be a render behind.
      const previousSlug = useCFStore.getState().currentSlug;
      if (previousSlug) {
        // Isolated from the switch below. If persisting the outgoing problem
        // throws, the handler must still advance to the new one: bailing out
        // leaves the panel showing the previous problem's code while the user
        // is looking at a different tab.
        try {
          ProblemStorageService.saveCodeForSlug(previousSlug, editor);
          ProblemStorageService.saveTestCaseForSlug(previousSlug, useCFStore.getState().testCases);
        } catch (error) {
          console.error("Failed to save before tab switch:", error);
        }
      }

      const newSlug = getSlug(newUrl);
      setCurrentSlug(newSlug);

      // Refocusing the window fires these events with the problem unchanged.
      // Reloading in that case would overwrite whatever the user has typed since
      // the last save with the older stored copy. Code that another window saved later is the
      // exception: an edit of the old copy here would replace it.
      if (newSlug !== previousSlug) {
        if (newSlug) {
          // Falls back to the template when there is no saved entry, and also when the
          // saved entry is empty, which is what a problem opened and never typed in leaves.
          const savedEntry = getSavedCode(newSlug);
          const { code, cursorOffset } = savedEntry?.code ? savedEntry : readTemplateWithCursor();
          loadCodeWithCursor(editor, code, cursorOffset);
          ProblemStorageService.rememberLoadedCode(editor);
          loadTestCases({ slug: newSlug });
        } else {
          loadCodeWithCursor(editor, accessRestrictionMessage);
        }
      } else if (newSlug && ProblemStorageService.hasNewerSavedCode(newSlug, editor)) {
        const { code = "", cursorOffset } = getSavedCode(newSlug) ?? {};
        loadCodeWithCursor(editor, code, cursorOffset);
        ProblemStorageService.rememberLoadedCode(editor);
      }

      sendResponse({ status: "success", message: "Tab event handled successfully" });
    } catch (error) {
      sendResponse({ status: "error", message: "Error handling tab event" });
    }
    return false;
  };

  return { handleTabEvents };
};
