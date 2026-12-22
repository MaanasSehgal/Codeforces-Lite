import { create } from "zustand";
import { EditorSettingsTypes, TestCaseArray, ShortcutSettings } from "src/types/types";
import themesJSON from "../../themes/themelist.json";
import { DEFAULT_EDITOR_SETTINGS, DEFAULT_SHORTCUT_SETTINGS } from "src/data/constants";
import type { FeedbackOrigin } from "src/utils/feedback/feedbackRules";
import { resolveStoredFontSize, resolveStoredLanguage } from "src/utils/languages";
import RunnerOutageService from "src/utils/services/runner-outage-service";

interface CFStoreInterface {
  language: string;
  fontSize: number;
  currentUrl: string | null;
  currentSlug: string | null;
  totalSize: number;
  testCases: TestCaseArray;
  /** Slug of the problem whose run is in flight, or null when no run is in flight. */
  runningSlug: string | null;
  /** Slug of the problem that waits for its samples from the page, or null when none waits. */
  awaitedSamplesSlug: string | null;
  isSubmitting: boolean;
  apiKey: string;
  editorThemeList: Record<string, string>;
  editorSettings: EditorSettingsTypes;
  shortcutSettings: ShortcutSettings;
  isFeedbackCardVisible: boolean;
  feedbackFormOrigin: FeedbackOrigin | null;
  /** Time in milliseconds when a Run paused by a Judge0 outage is available again, or null when Run is not paused. */
  runnerDownUntilMs: number | null;

  // Actions
  setLanguage: (language: string) => void;
  setFontSize: (size: number) => void;
  setCurrentUrl: (url: string | null) => void;
  setCurrentSlug: (slug: string | null) => void;
  setTotalSize: (size: number) => void;
  setTestCases: (testCases: TestCaseArray) => void;
  setRunningSlug: (slug: string | null) => void;
  setAwaitedSamplesSlug: (slug: string | null) => void;
  setIsSubmitting: (submitting: boolean) => void;
  setApiKey: (key: string) => void;
  setEditorSettings: (editorSettings: EditorSettingsTypes) => void;
  setShortcutSettings: (shortcutSettings: ShortcutSettings) => void;
  setIsFeedbackCardVisible: (isVisible: boolean) => void;
  setFeedbackFormOrigin: (origin: FeedbackOrigin | null) => void;
  setRunnerDownUntilMs: (downUntilMs: number | null) => void;
}

/**
 * True while the open problem is the one with a run in flight.
 */
export const selectIsRunningHere = ({ runningSlug, currentSlug }: CFStoreInterface) =>
  runningSlug !== null && runningSlug === currentSlug;

export const useCFStore = create<CFStoreInterface>((set) => ({
  // Initial State
  language: resolveStoredLanguage(localStorage.getItem("preferredLanguage")),
  fontSize: resolveStoredFontSize(localStorage.getItem("preferredFontSize")),
  currentUrl: null,
  currentSlug: null,
  totalSize: 0,
  testCases: { ErrorMessage: "", testCases: [] },
  runningSlug: null,
  awaitedSamplesSlug: null,
  isSubmitting: false,
  apiKey: localStorage.getItem("judge0CEApiKey") || "",
  editorThemeList: themesJSON,
  editorSettings:
    JSON.parse(localStorage.getItem("editorSettings") ?? "null") ?? DEFAULT_EDITOR_SETTINGS,
  shortcutSettings:
    JSON.parse(localStorage.getItem("shortcutSettings") ?? "null") ?? DEFAULT_SHORTCUT_SETTINGS,
  isFeedbackCardVisible: false,
  feedbackFormOrigin: null,
  runnerDownUntilMs: RunnerOutageService.readRunnerDownUntilMs(),

  // Actions
  setLanguage: (language) => set({ language }),
  setFontSize: (size) => set({ fontSize: size }),
  setCurrentUrl: (url) => set({ currentUrl: url }),
  setCurrentSlug: (slug) => set({ currentSlug: slug }),
  setTotalSize: (size) => set({ totalSize: size }),
  setTestCases: (testCases) => set({ testCases }),
  setRunningSlug: (slug) => set({ runningSlug: slug }),
  setAwaitedSamplesSlug: (slug) => set({ awaitedSamplesSlug: slug }),
  setIsSubmitting: (submitting) => set({ isSubmitting: submitting }),
  setApiKey: (key) => set({ apiKey: key }),
  setEditorSettings: (editorSettings) => set({ editorSettings }),
  setShortcutSettings: (shortcutSettings) => set({ shortcutSettings }),
  setIsFeedbackCardVisible: (isFeedbackCardVisible) => set({ isFeedbackCardVisible }),
  setFeedbackFormOrigin: (feedbackFormOrigin) => set({ feedbackFormOrigin }),
  setRunnerDownUntilMs: (runnerDownUntilMs) => set({ runnerDownUntilMs }),
}));
