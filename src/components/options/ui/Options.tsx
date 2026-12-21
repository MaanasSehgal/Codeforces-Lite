import {
  CircleCheck,
  CircleX,
  Code,
  Moon,
  Settings,
  SunMedium,
  Trash2,
  Keyboard,
  MessageSquare,
  Star,
} from "lucide-react";
import { OptionsProps } from "src/types/types";
import Option from "./Option";
import { useCFStore } from "src/zustand/useCFStore";
import { useEffect, useState } from "react";
import ThemeCustomizer from "./ThemeCustomizer";
import { toast } from "sonner";
import EditorSettings from "./EditorSettings";
import ShortcutSettingsComponent from "./ShortcutSettings";
import { deleteCodesFromLocalStorage } from "src/utils/localStorageHelper";
import { FEEDBACK_ORIGINS } from "src/utils/feedback/feedbackRules";
import FeedbackPromptService from "src/utils/services/feedback-prompt-service";

const Options = ({ theme, setTheme, changeUI, setChangeUI }: OptionsProps) => {
  const buttonClass =
    "w-9 h-9 rounded-xl bg-gray-200 dark:bg-[#2a2a2a] hover:bg-gray-300 dark:hover:bg-[#3a3a3a] transition-all duration-200 flex justify-center items-center shadow-sm";

  const currentUrl = useCFStore((state) => state.currentUrl);
  const setFeedbackFormOrigin = useCFStore((state) => state.setFeedbackFormOrigin);
  const [isThemeCustomizerOpen, setIsThemeCustomizerOpen] = useState(false);
  const [isEditorSettingsOpen, setIsEditorSettingsOpen] = useState(false);
  const [isShortcutSettingsOpen, setIsShortcutSettingsOpen] = useState(false);

  const handlOpenThemeCustomizer = () => {
    if (!currentUrl || (currentUrl && !currentUrl.includes("codeforces.com"))) {
      toast.error("You can only customize the theme while on Codeforces.");
      return;
    }
    setIsThemeCustomizerOpen(true);
  };

  // Deleting saved codes is irreversible, so the toast still requires an explicit
  // click on "Delete" rather than firing on the initial button press.
  const handleDeleteSavedCodesClick = () => {
    toast("Delete all saved codes?", {
      description: "This removes every saved code from local storage permanently.",
      action: {
        label: "Delete",
        onClick: deleteCodesFromLocalStorage,
      },
      duration: 8000,
    });
  };

  useEffect(() => {
    if (
      isThemeCustomizerOpen &&
      (!currentUrl || (currentUrl && !currentUrl.includes("codeforces.com")))
    ) {
      toast.error("You can only customize the theme while on Codeforces.");
      setIsThemeCustomizerOpen(false);
    }
  }, [currentUrl]);

  return (
    <>
      <ThemeCustomizer
        isOpen={isThemeCustomizerOpen}
        onClose={() => setIsThemeCustomizerOpen(false)}
        theme={theme}
      />
      <EditorSettings
        isOpen={isEditorSettingsOpen}
        onClose={() => setIsEditorSettingsOpen(false)}
      />
      <ShortcutSettingsComponent
        isOpen={isShortcutSettingsOpen}
        onClose={() => setIsShortcutSettingsOpen(false)}
      />

      <div className="w-full py-4 max-w-3xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Option title="Appearance">
            <div className="flex items-center gap-2">
              {theme === "dark" && (
                <button
                  onClick={() => handlOpenThemeCustomizer()}
                  className={buttonClass}
                  title="Advanced theme settings"
                  aria-label="Theme settings"
                >
                  <Settings size={20} color="#ffffff" />
                </button>
              )}

              <button
                onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                className={buttonClass}
                aria-label="Toggle theme"
              >
                {theme === "light" ? (
                  <Moon size={20} color="#111111" />
                ) : (
                  <SunMedium size={20} color="#ffffff" />
                )}
              </button>
            </div>
          </Option>
          <Option title="Editor Settings">
            <button
              onClick={() => setIsEditorSettingsOpen(true)}
              className={buttonClass}
              title="Editor settings"
            >
              <Code color={theme === "light" ? "#111111" : "#ffffff"} />
            </button>
          </Option>
          <Option title="Shortcut Settings">
            <button
              onClick={() => setIsShortcutSettingsOpen(true)}
              className={buttonClass}
              title="Shortcut settings"
            >
              <Keyboard color={theme === "light" ? "#111111" : "#ffffff"} />
            </button>
          </Option>

          <Option title="Change UI">
            <button
              onClick={() => setChangeUI(changeUI === "true" ? "false" : "true")}
              className={buttonClass}
              aria-label="Toggle UI mode"
            >
              {changeUI === "true" ? (
                <CircleCheck size={20} color="#22c55e" />
              ) : (
                <CircleX size={20} color="#ef4444" />
              )}
            </button>
          </Option>

          <Option title="Send feedback">
            <button
              onClick={() => setFeedbackFormOrigin(FEEDBACK_ORIGINS.SETTINGS)}
              className={buttonClass}
              title="Send feedback"
              aria-label="Send feedback"
            >
              <MessageSquare color={theme === "light" ? "#111111" : "#ffffff"} size={20} />
            </button>
          </Option>

          <Option title="Rate on Chrome Web Store">
            <button
              onClick={() =>
                void FeedbackPromptService.openStoreReviewPage(FEEDBACK_ORIGINS.SETTINGS)
              }
              className={buttonClass}
              title="Rate on Chrome Web Store"
              aria-label="Rate on Chrome Web Store"
            >
              <Star color="#eab308" size={20} />
            </button>
          </Option>

          <Option title="Delete Saved Codes">
            <button
              onClick={handleDeleteSavedCodesClick}
              className={`${buttonClass} hover:bg-red-100 dark:hover:bg-red-900/30`}
              aria-label="Delete saved codes"
            >
              <Trash2 size={20} color="#ef4444" />
            </button>
          </Option>
        </div>
      </div>
    </>
  );
};

export default Options;
