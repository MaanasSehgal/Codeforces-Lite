import {
  Code,
  LayoutPanelTop,
  Moon,
  Settings,
  SunMedium,
  Trash2,
  Keyboard,
  MessageSquare,
  Star,
} from "lucide-react";
import { OptionsProps } from "src/types/types";
import { useCFStore } from "src/zustand/useCFStore";
import { ReactNode, useEffect, useState } from "react";
import ThemeCustomizer from "./ThemeCustomizer";
import { toast } from "sonner";
import EditorSettings from "./EditorSettings";
import ShortcutSettingsComponent from "./ShortcutSettings";
import { deleteCodesFromLocalStorage } from "src/utils/localStorageHelper";
import { getSavedCodeCount } from "src/utils/storage/codeStorage";
import { FEEDBACK_ORIGINS } from "src/utils/feedback/feedbackRules";
import FeedbackPromptService from "src/utils/services/feedback-prompt-service";

/**
 * One settings action: its icon, its label, and the state that colours it.
 * - isActive: the setting it toggles is on.
 * - isDanger: the action deletes data.
 */
type SettingPillProps = {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  isActive?: boolean;
  isDanger?: boolean;
};

/**
 * Shows the settings actions in groups (appearance, editor, support) and the panels they open.
 */
const Options = ({ theme, setTheme, changeUI, setChangeUI }: OptionsProps) => {
  const currentUrl = useCFStore((state) => state.currentUrl);
  const setFeedbackFormOrigin = useCFStore((state) => state.setFeedbackFormOrigin);
  const [isThemeCustomizerOpen, setIsThemeCustomizerOpen] = useState(false);
  const [isEditorSettingsOpen, setIsEditorSettingsOpen] = useState(false);
  const [isShortcutSettingsOpen, setIsShortcutSettingsOpen] = useState(false);

  const handlOpenThemeCustomizer = () => {
    if (theme === "light") {
      toast.error("Theme colors work in dark mode. Turn on Dark mode first.");
      return;
    }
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

  // Group the settings by purpose; every action shows its icon and a label.
  const iconColor = theme === "light" ? "#111111" : "#ffffff";
  const isPageTweaksOn = changeUI === "true";
  const settingGroups: { title: string; actions: SettingPillProps[] }[] = [
    {
      title: "Appearance",
      actions: [
        {
          label: "Dark mode",
          icon:
            theme === "light" ? (
              <Moon size={16} color={iconColor} />
            ) : (
              <SunMedium size={16} color={iconColor} />
            ),
          onClick: () => setTheme(theme === "light" ? "dark" : "light"),
          isActive: theme === "dark",
        },
        {
          label: "Theme colors",
          icon: <Settings size={16} color={iconColor} />,
          onClick: handlOpenThemeCustomizer,
        },
        {
          label: "Restyle Codeforces",
          icon: <LayoutPanelTop size={16} color={isPageTweaksOn ? "#22c55e" : "#9ca3af"} />,
          onClick: () => setChangeUI(isPageTweaksOn ? "false" : "true"),
          isActive: isPageTweaksOn,
        },
      ],
    },
    {
      title: "Editor",
      actions: [
        {
          label: "Editor settings",
          icon: <Code size={16} color={iconColor} />,
          onClick: () => setIsEditorSettingsOpen(true),
        },
        {
          label: "Keyboard shortcuts",
          icon: <Keyboard size={16} color={iconColor} />,
          onClick: () => setIsShortcutSettingsOpen(true),
        },
        {
          label: `Delete saved code (${getSavedCodeCount()})`,
          icon: <Trash2 size={16} color="#ef4444" />,
          onClick: handleDeleteSavedCodesClick,
          isDanger: true,
        },
      ],
    },
    {
      title: "Support",
      actions: [
        {
          label: "Send feedback",
          icon: <MessageSquare size={16} color={iconColor} />,
          onClick: () => setFeedbackFormOrigin(FEEDBACK_ORIGINS.SETTINGS),
        },
        {
          label: "Rate extension",
          icon: <Star size={16} color="#eab308" />,
          onClick: () => void FeedbackPromptService.openStoreReviewPage(FEEDBACK_ORIGINS.SETTINGS),
        },
      ],
    },
  ];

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

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 py-3">
        {settingGroups.map(({ title, actions }) => (
          <section
            key={title}
            className="rounded-2xl bg-zinc-100 p-2.5 shadow-sm dark:bg-[#1a1a1a]"
          >
            <h3 className="mb-1.5 px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              {title}
            </h3>
            <div className="flex flex-wrap gap-2">
              {actions.map((action) => (
                <SettingPill key={action.label} {...action} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
};

export default Options;

/**
 * Shows one settings action as a labelled button that presses in on click.
 */
const SettingPill = ({
  label,
  icon,
  onClick,
  isActive = false,
  isDanger = false,
}: SettingPillProps) => {
  let toneClass = "border-transparent hover:bg-zinc-200 dark:hover:bg-[#2e2e2e]";
  if (isDanger) {
    toneClass = "border-transparent hover:bg-red-100 dark:hover:bg-red-900/30";
  } else if (isActive) {
    toneClass = "border-green-500/40 hover:bg-zinc-200 dark:hover:bg-[#2e2e2e]";
  }

  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 shadow-sm transition-all duration-150 active:scale-95 dark:bg-[#242424] dark:text-zinc-100 ${toneClass}`}
    >
      {icon}
      {label}
    </button>
  );
};
