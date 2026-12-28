import { useRef, useEffect, useState } from "react";
import { toast } from "sonner";
import { selectIsRunningHere, useCFStore } from "src/zustand/useCFStore";
import { formatCode, getSlug } from "src/utils/helper";
import { useCodePersistence } from "src/utils/hooks/useCodePersistence";
import TopBar from "./editor/TopBar";
import TestCases from "./testcases/TestCases";
import { ResizablePanel } from "src/components/global/ResizablePanel";
import { useCodeExecution } from "src/utils/hooks/useCodeExecution";
import { useCodeManagement } from "src/utils/hooks/useCodeManagement";
import { useTestCases } from "src/utils/hooks/useTestCases";
import { useTabEvents } from "src/utils/hooks/useTabEvents";
import CodeforcesSubmitService from "src/utils/services/codeforces-submit-service";
import ProblemStorageService from "src/utils/services/problem-storage-service";
import { loadCodeWithCursor, readCodeOfProblem } from "src/utils/codeHandlers";
import {
  accessRestrictionMessage,
  runOnOtherProblemMessage,
  shortcutAccessRestrictionMessage,
} from "src/data/constants";
import CodeEditor from "./editor/CodeEditor";
import FeedbackForm from "src/components/feedback/FeedbackForm";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { browserAPI } from "src/utils/browser/browserDetect";

interface MainProps {
  showOptions: boolean;
  setShowOptions: (show: boolean) => void;
  theme: string;
}

const Main: React.FC<MainProps> = ({ showOptions, setShowOptions, theme }) => {
  const monacoInstanceRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  // Zustand store hooks
  const {
    language,
    fontSize,
    currentSlug,
    // totalSize,
    setCurrentSlug,
    setCurrentUrl,
    setTotalSize,
    testCases,
    runningSlug,
    isSubmitting,
    setIsSubmitting,
  } = useCFStore();

  // Custom hooks
  const { runCode } = useCodeExecution(monacoInstanceRef.current);
  const {
    handleResetCode,
    handleLanguageChange,
    handleFontSizeChange,
    handleRedirectToLatestSubmission,
  } = useCodeManagement(monacoInstanceRef);
  const { loadTestCases, setupTestCaseListener } = useTestCases();
  const { handleTabEvents } = useTabEvents();
  const [isFormating, setIsFormating] = useState(false);
  const [isEditorReady, setIsEditorReady] = useState(false);
  useCodePersistence(monacoInstanceRef, isEditorReady);
  const shortcutSettings = useCFStore((state: any) => state.shortcutSettings);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const isRunning = useCFStore(selectIsRunningHere);

  useEffect(() => {
    setTimeout(() => {
      setIsSubmitting(false);
    }, 3000);
  }, [isSubmitting, currentSlug]);

  useEffect(() => {
    const cleanup = setupTestCaseListener();
    const size = ProblemStorageService.initializeStorage();
    setTotalSize(size);
    return cleanup;
  }, []);

  // Runs off the editor's own ready signal rather than a timer. The old version
  // replaced the editor contents ~600ms after mount, which discarded anything typed
  // in the meantime.
  useEffect(() => {
    if (!isEditorReady) {
      return;
    }

    const loadCodeForActiveTab = async () => {
      const [tab] = await browserAPI.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url) {
        return;
      }

      const newSlug = getSlug(tab.url);
      setCurrentSlug(newSlug);
      setCurrentUrl(tab.url);

      if (!newSlug) {
        loadCodeWithCursor(monacoInstanceRef.current, accessRestrictionMessage);
        return;
      }

      const { code, cursorOffset } = readCodeOfProblem(newSlug, useCFStore.getState().language);
      loadCodeWithCursor(monacoInstanceRef.current, code, cursorOffset);
      ProblemStorageService.rememberLoadedCode(monacoInstanceRef.current);
      loadTestCases({ slug: newSlug });
    };

    loadCodeForActiveTab();
  }, [isEditorReady]);

  useEffect(() => {
    /**
     * Records a pressed key and runs the shortcut it completes. No shortcut runs before the editor
     * loads, on the settings screen or in the feedback form.
     */
    const handleKeyDown = (event: KeyboardEvent) => {
      const { feedbackFormOrigin } = useCFStore.getState();
      if (showOptions || feedbackFormOrigin || !monacoInstanceRef.current) {
        return;
      }
      pressedKeysRef.current.add(event.key);
      handleShortcutActions(event);
    };

    /**
     * Forgets the pressed keys on a key release, or when the panel loses focus.
     */
    const releasePressedKeys = () => {
      pressedKeysRef.current.clear();
    };

    /**
     * Runs the action of the configured shortcut that the pressed keys spell. The keys of a shortcut
     * never reach the focused field or button.
     */
    const handleShortcutActions = (event: KeyboardEvent) => {
      const { run, submit, reset, format } = shortcutSettings;
      const keysArray = Array.from(pressedKeysRef.current);
      const shortcutString = keysArray.join(" + ");
      const isConfiguredShortcut = [run, submit, reset, format].includes(shortcutString);
      if (!isConfiguredShortcut) {
        return;
      }

      // Stop the browser from also clicking the focused button or adding a newline.
      event.stopPropagation();
      event.preventDefault();

      // A held shortcut counts as one press, so it cannot submit the same code again and again.
      if (event.repeat) {
        return;
      }

      // currentSlug is null whenever the active tab isn't a Codeforces problem page, which is
      // also when the editor above is read-only. Shortcuts can't run against it, so tell the
      // user why instead of silently doing nothing.
      if (!currentSlug) {
        toast.error(shortcutAccessRestrictionMessage);
        return;
      }

      switch (shortcutString) {
        case run:
          if (runningSlug !== null) {
            // The same id keeps repeated presses from stacking toasts.
            if (!isRunning) {
              toast.error(runOnOtherProblemMessage, { id: "run-on-other-problem" });
            }
            return;
          }
          runCode();
          break;
        case submit:
          if (isSubmitting) {
            return;
          }
          CodeforcesSubmitService.handleSubmission(
            monacoInstanceRef.current,
            setIsSubmitting,
            language
          );
          break;
        case reset:
          handleResetCode();
          break;
        case format:
          if (isFormating) {
            return;
          }
          handleFormatCode();
          break;
      }
    };

    // Listen on the panel window, so a shortcut works wherever the focus is in the panel.
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("keyup", releasePressedKeys, { capture: true });
    window.addEventListener("blur", releasePressedKeys);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("keyup", releasePressedKeys, { capture: true });
      window.removeEventListener("blur", releasePressedKeys);
    };
  }, [showOptions, currentSlug, runCode]);

  useEffect(() => {
    if (monacoInstanceRef.current) {
      if (!currentSlug) {
        monacoInstanceRef.current.updateOptions({
          readOnly: true,
        });
      } else {
        monacoInstanceRef.current.updateOptions({
          readOnly: false,
        });
      }
    }
  }, [currentSlug, monacoInstanceRef.current]);

  useEffect(() => {
    const listener = (message: any, sender: any, sendResponse: (response: any) => void) => {
      return handleTabEvents(message, sender, sendResponse, monacoInstanceRef.current);
    };
    browserAPI.runtime.onMessage.addListener(listener);
    return () => {
      browserAPI.runtime.onMessage.removeListener(listener);
    };
  }, [currentSlug, testCases]);

  const handleFormatCode = () => {
    formatCode(monacoInstanceRef, language, setIsFormating);
  };

  return (
    <div className="flex flex-col w-full justify-start items-center h-full dark:bg-[#111111]">
      <TopBar
        theme={theme as "light" | "dark"}
        handleClick={() =>
          CodeforcesSubmitService.handleSubmission(
            monacoInstanceRef.current,
            setIsSubmitting,
            language
          )
        }
        setShowOptions={setShowOptions}
        language={language}
        handleLanguageChange={handleLanguageChange}
        fontSize={fontSize}
        handleFontSizeChange={handleFontSizeChange}
        handleResetCode={handleResetCode}
        handleRedirectToLatestSubmission={handleRedirectToLatestSubmission}
        currentSlug={currentSlug}
        isRunning={isRunning}
        isRunBusy={runningSlug !== null}
        isSubmitting={isSubmitting}
        runCode={runCode}
        testCases={testCases.testCases}
        isFormating={isFormating}
        handleFormatCode={handleFormatCode}
      />

      <div className="w-full h-[calc(100vh-88px)]">
        <ResizablePanel
          top={
            <CodeEditor
              monacoInstanceRef={monacoInstanceRef}
              language={language}
              fontSize={fontSize}
              onEditorReady={() => setIsEditorReady(true)}
            />
          }
          bottom={<TestCases />}
          initialHeight={70}
        />
      </div>
      <FeedbackForm monacoInstanceRef={monacoInstanceRef} />
    </div>
  );
};
export default Main;
