import { handleSaveTemplate } from "src/utils/localStorageHelper";
import { readTemplate, resetTemplate, saveTemplate } from "src/utils/storage/templateStorage";
import { LANGUAGE_OPTIONS, resolveMonacoLanguage } from "src/utils/languages";
import { useEffect, useRef, useState } from "react";
import { SettingsProps } from "src/types/types";
import Footer from "src/components/global/Footer";
import SettingsTopBar from "./ui/SettingsTopBar";
import Options from "./ui/Options";
import CodeEditor from "src/components/main/editor/CodeEditor";
import { useCFStore } from "src/zustand/useCFStore";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { browserAPI } from "src/utils/browser/browserDetect";
import { RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";

const Settings: React.FC<SettingsProps> = ({ setShowOptions, theme, setTheme }) => {
  const monacoInstanceRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [changeUI, setChangeUI] = useState(localStorage.getItem("changeUI") || "true");
  const { language, fontSize } = useCFStore();
  const [templateLanguage, setTemplateLanguage] = useState(language);

  /**
   * Shows a language and its template in the template editor.
   */
  const showTemplate = (pickedLanguage: string, template: string) => {
    setTemplateLanguage(pickedLanguage);
    const templateEditor = monacoInstanceRef.current;
    const templateModel = templateEditor?.getModel();
    if (!templateEditor || !templateModel) {
      return;
    }
    monaco.editor.setModelLanguage(templateModel, resolveMonacoLanguage(pickedLanguage));
    templateEditor.setValue(template);
  };

  /**
   * Gives the language its default template again. The toast can bring the replaced one back.
   */
  const handleResetTemplate = () => {
    const replacedTemplate = monacoInstanceRef.current?.getValue();
    if (replacedTemplate === undefined) {
      return;
    }
    resetTemplate(templateLanguage);
    showTemplate(templateLanguage, readTemplate(templateLanguage));
    toast.success("Template reset to the default", {
      action: {
        label: "Undo",
        onClick: () => {
          saveTemplate(templateLanguage, replacedTemplate);
          showTemplate(templateLanguage, replacedTemplate);
        },
      },
      duration: 8000,
    });
  };

  useEffect(() => {
    const defaultThemeSettings = localStorage.getItem("defaultThemeSettings");
    if (!defaultThemeSettings) {
      const initialSettings = {
        brightness: 100,
        contrast: 100,
        sepia: 0,
        grayscale: 0,
      };
      localStorage.setItem("defaultThemeSettings", JSON.stringify(initialSettings));
      browserAPI.storage.local.set({ defaultThemeSettings: initialSettings });
    }

    const themeCustomSettings = localStorage.getItem("themeCustomSettings");
    if (!themeCustomSettings) {
      const initialSettings = JSON.parse(defaultThemeSettings || "{}");
      localStorage.setItem("themeCustomSettings", JSON.stringify(initialSettings));
      browserAPI.storage.local.set({ themeCustomSettings: initialSettings });
    }
  }, []);

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    browserAPI.storage.local.set({ theme });
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    browserAPI.storage.local.set({ changeUI });
    localStorage.setItem("changeUI", changeUI);
  }, [changeUI]);

  return (
    <>
      <div className="Settings-container w-full h-full flex flex-col items-center justify-center dark:bg-[#111111]">
        <SettingsTopBar theme={theme} setShowOptions={setShowOptions} />

        <div className="w-full h-full overflow-y-auto px-4">
          <Options
            theme={theme}
            setTheme={setTheme}
            changeUI={changeUI}
            setChangeUI={setChangeUI}
          />
          <div className="mx-auto w-full max-w-3xl flex flex-col items-center gap-2 border-t-2 border-zinc-800">
            <div className="flex w-full flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-base font-semibold text-gray-800 dark:text-white">
                  Default template
                </p>
                <div className="flex items-center gap-1.5">
                  {/* As wide as its longest language, so the buttons beside it stay in place. */}
                  <select
                    value={templateLanguage}
                    onChange={({ target: { value } }) => showTemplate(value, readTemplate(value))}
                    aria-label="Template language"
                    className="min-w-24 rounded-lg bg-gray-200 px-2 py-1 text-[13px] text-gray-700 shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-500 dark:bg-[#2a2a2a] dark:text-zinc-100"
                  >
                    {LANGUAGE_OPTIONS.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleResetTemplate}
                    aria-label="Reset to the default template"
                    title="Reset to the default template"
                    className="flex items-center gap-1 rounded-lg bg-gray-200 px-2 py-1 text-[13px] font-semibold text-gray-700 shadow-sm transition-all duration-150 hover:bg-gray-300 active:scale-95 dark:bg-[#2a2a2a] dark:text-zinc-100 dark:hover:bg-[#3a3a3a]"
                  >
                    <RotateCcw size={14} />
                    Reset
                  </button>
                  <button
                    onClick={() => handleSaveTemplate(monacoInstanceRef.current, templateLanguage)}
                    aria-label="Save template"
                    className="flex items-center gap-1 rounded-lg bg-gray-200 px-2 py-1 text-[13px] font-semibold text-[#22c55e] shadow-sm transition-all duration-150 hover:bg-gray-300 active:scale-95 dark:bg-[#2a2a2a] dark:hover:bg-[#3a3a3a]"
                  >
                    <Save color="#22c55e" size={16} />
                    Save
                  </button>
                </div>
              </div>
              <p className="text-[13px] text-gray-600 dark:text-gray-400">
                Each language keeps its own template. Put{" "}
                <span className="rounded-md bg-gray-200 px-1.5 font-mono text-gray-800 dark:bg-[#2a2a2a] dark:text-gray-200">
                  $0
                </span>{" "}
                where the cursor should start.
              </p>
            </div>
            <div className="text-left mt-2 mb-20 w-full h-[28rem]">
              <CodeEditor
                monacoInstanceRef={monacoInstanceRef}
                language={templateLanguage}
                fontSize={fontSize}
                templateCode={readTemplate(templateLanguage)}
              />
            </div>
          </div>
          <Footer />
        </div>
      </div>
    </>
  );
};

export default Settings;
