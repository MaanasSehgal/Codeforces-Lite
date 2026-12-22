import { handleSaveTemplate } from "src/utils/localStorageHelper";
import { readTemplate } from "src/utils/storage/templateStorage";
import { LANGUAGE_OPTIONS, resolveMonacoLanguage } from "src/utils/languages";
import { useEffect, useRef, useState } from "react";
import { SettingsProps } from "src/types/types";
import Footer from "src/components/global/Footer";
import SettingsTopBar from "./ui/SettingsTopBar";
import Options from "./ui/Options";
import LearnCpCard from "src/components/global/LearnCpCard";
import CodeEditor from "src/components/main/editor/CodeEditor";
import { useCFStore } from "src/zustand/useCFStore";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { browserAPI } from "src/utils/browser/browserDetect";
import { Save } from "lucide-react";
// import ApiSettings from "src/components/global/ApiSettings";

const Settings: React.FC<SettingsProps> = ({ setShowOptions, theme, setTheme }) => {
  const monacoInstanceRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [changeUI, setChangeUI] = useState(localStorage.getItem("changeUI") || "true");
  const { language, fontSize } = useCFStore();
  const [templateLanguage, setTemplateLanguage] = useState(language);

  /**
   * Shows the template of the picked language in the template editor.
   */
  const handleTemplateLanguageChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const { value: pickedLanguage } = event.target;
    setTemplateLanguage(pickedLanguage);
    const templateEditor = monacoInstanceRef.current;
    const templateModel = templateEditor?.getModel();
    if (!templateEditor || !templateModel) {
      return;
    }
    monaco.editor.setModelLanguage(templateModel, resolveMonacoLanguage(pickedLanguage));
    templateEditor.setValue(readTemplate(pickedLanguage));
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
    browserAPI.storage.local.set({ theme: theme });
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    browserAPI.storage.local.set({ changeUI: changeUI });
    localStorage.setItem("changeUI", changeUI);
  }, [changeUI]);

  return (
    <>
      <div className="Settings-container w-full h-full flex flex-col items-center justify-center dark:bg-[#111111]">
        <SettingsTopBar theme={theme} setShowOptions={setShowOptions} />

        <div className="w-full h-full overflow-y-auto px-4">
          <LearnCpCard className="mx-auto mt-4 w-full max-w-3xl" />
          <Options
            theme={theme}
            setTheme={setTheme}
            changeUI={changeUI}
            setChangeUI={setChangeUI}
          />
          {/* <ApiSettings /> */}
          <div className="mx-auto w-full max-w-3xl flex flex-col items-center gap-2 border-t-2 border-zinc-800">
            <div className="flex w-full flex-col gap-2 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-semibold text-gray-800 dark:text-white">
                  Default template
                </p>
                <div className="flex items-center gap-2">
                  <select
                    value={templateLanguage}
                    onChange={handleTemplateLanguageChange}
                    aria-label="Template language"
                    className="rounded-lg bg-gray-200 px-2 py-1 text-[13px] text-gray-700 shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-500 dark:bg-[#2a2a2a] dark:text-zinc-100"
                  >
                    {LANGUAGE_OPTIONS.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => handleSaveTemplate(monacoInstanceRef.current, templateLanguage)}
                    aria-label="Save template"
                    className="flex items-center gap-1 rounded-lg bg-gray-200 px-2.5 py-1 text-[13px] font-semibold text-[#22c55e] shadow-sm transition-all duration-150 hover:bg-gray-300 active:scale-95 dark:bg-[#2a2a2a] dark:hover:bg-[#3a3a3a]"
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
