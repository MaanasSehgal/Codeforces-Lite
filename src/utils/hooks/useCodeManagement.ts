import { toast } from "sonner";
import { useCFStore } from "src/zustand/useCFStore";
import { selectLanguageInTab, resolveMonacoLanguage } from "src/utils/languages";
import {
  isUntouchedTemplate,
  loadCodeWithCursor,
  readTemplateWithCursor,
} from "src/utils/codeHandlers";
import ProblemStorageService from "src/utils/services/problem-storage-service";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { browserAPI } from "src/utils/browser/browserDetect";

const EXTENSION_MAP: Record<string, string> = {
  cpp: "cpp",
  c: "c",
  python: "py",
  pypy: "py",
  java: "java",
  javascript: "js",
  kotlin: "kt",
  go: "go",
  rust: "rs",
  ruby: "rb",
};

export const useCodeManagement = (
  monacoInstanceRef: React.MutableRefObject<monaco.editor.IStandaloneCodeEditor | null>
) => {
  const language = useCFStore((state) => state.language);
  const setLanguage = useCFStore((state) => state.setLanguage);
  const setFontSize = useCFStore((state) => state.setFontSize);
  const currentSlug = useCFStore((state) => state.currentSlug);

  const handleResetCode = () => {
    if (!currentSlug) {
      return;
    }
    const { code, cursorOffset } = readTemplateWithCursor(useCFStore.getState().language);
    loadCodeWithCursor(monacoInstanceRef.current, code, cursorOffset);
  };

  const handleLanguageChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedLanguage = e.target.value;
    setLanguage(selectedLanguage);
    localStorage.setItem("preferredLanguage", selectedLanguage);

    // Only the panel editor changes: the settings page picks the language of its template itself.
    const editor = monacoInstanceRef.current;
    const model = editor?.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, resolveMonacoLanguage(selectedLanguage));
    }

    // Show the template of the new language, unless the user already wrote code.
    if (currentSlug && editor && isUntouchedTemplate(editor.getValue())) {
      const { code, cursorOffset } = readTemplateWithCursor(selectedLanguage);
      loadCodeWithCursor(editor, code, cursorOffset);
      ProblemStorageService.rememberLoadedCode(editor);
    }

    // Keep the Codeforces submit form on the same language; submit selects it again anyway.
    const [tab] = await browserAPI.tabs.query({ active: true, currentWindow: true });
    const tabId = tab?.id;
    if (tabId) {
      void selectLanguageInTab(tabId, selectedLanguage);
    }
  };

  const handleFontSizeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedFontSize = parseInt(e.target.value, 10);
    setFontSize(selectedFontSize);
    localStorage.setItem("preferredFontSize", selectedFontSize.toString());
    if (monaco) {
      monaco.editor.getEditors().forEach((editor) => {
        editor.updateOptions({
          fontSize: selectedFontSize,
        });
      });
    }
  };

  const handleRedirectToLatestSubmission = async () => {
    if (!currentSlug) {
      return;
    }
    let [tab] = await browserAPI.tabs.query({ active: true, currentWindow: true });

    browserAPI.scripting.executeScript(
      {
        target: { tabId: tab.id! },
        func: () => {
          const submissionAnchor = document.querySelector(
            ".roundbox.sidebox .rtable tbody tr td a"
          ) as HTMLAnchorElement | null;
          if (!submissionAnchor) {
            return "noSubmissionFound";
          }
          window.location.href = submissionAnchor.href;
          return "redirected";
        },
      },
      (injectionResults) => {
        if (browserAPI.runtime.lastError) {
          console.error(browserAPI.runtime.lastError.message);
          return;
        }
        // The injected function runs in the Codeforces page and has no sonner, so it
        // reports the empty-list case back here for the toast.
        if (injectionResults?.[0]?.result === "noSubmissionFound") {
          toast.error("No submission found for this problem");
        }
      }
    );
  };

  const handleDownloadCode = () => {
    if (!currentSlug) {
      toast.error("Open a problem to download code");
      return;
    }
    const code = monacoInstanceRef.current?.getValue();
    if (!code) {
      toast.error("No code to download");
      return;
    }

    const extension = EXTENSION_MAP[language] || "txt";
    // Sanitize slug or fallback to problem
    const filename = `${currentSlug}.${extension}`;

    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  };

  return {
    handleResetCode,
    handleLanguageChange,
    handleFontSizeChange,
    handleRedirectToLatestSubmission,
    handleDownloadCode,
  };
};
