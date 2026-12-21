import { X } from "lucide-react";
import { useCFStore } from "src/zustand/useCFStore";
import { FEEDBACK_EVENT_ACTIONS, FEEDBACK_ORIGINS } from "src/utils/feedback/feedbackRules";
import FeedbackPromptService from "src/utils/services/feedback-prompt-service";

/**
 * Asks the user for a Chrome Web Store rating or a report. It sits in the test case area under
 * the verdict line, so it never moves or covers the editor or the run and submit buttons. Renders
 * nothing until a run makes the card due.
 */
const FeedbackCard = () => {
  const isVisible = useCFStore((state) => state.isFeedbackCardVisible);
  const setIsVisible = useCFStore((state) => state.setIsFeedbackCardVisible);
  const setFeedbackFormOrigin = useCFStore((state) => state.setFeedbackFormOrigin);

  /**
   * Opens the reviews page and answers the prompt.
   */
  const handleRateClick = () => {
    setIsVisible(false);
    void FeedbackPromptService.openStoreReviewPage(FEEDBACK_ORIGINS.PROMPT);
  };

  /**
   * Opens the feedback form from the card.
   */
  const handleReportClick = () => {
    setIsVisible(false);
    setFeedbackFormOrigin(FEEDBACK_ORIGINS.PROMPT);
  };

  /**
   * Hides the card and records the action. "Not now" snoozes it. "Don't ask again" ends the prompt.
   */
  const handleDismiss = async (
    action: typeof FEEDBACK_EVENT_ACTIONS.SNOOZED | typeof FEEDBACK_EVENT_ACTIONS.NEVER
  ) => {
    setIsVisible(false);
    await FeedbackPromptService.reportFeedbackAction({
      action,
      origin: FEEDBACK_ORIGINS.PROMPT,
      handle: await FeedbackPromptService.resolveFeedbackHandle(),
    });
  };

  if (!isVisible) {
    return null;
  }

  return (
    <section aria-label="Feedback" className="w-full pt-3 dark:bg-[#111111]">
      <div className="relative w-full p-3 rounded-2xl shadow-sm bg-zinc-100 dark:bg-[#1a1a1a]">
        <button
          onClick={() => handleDismiss(FEEDBACK_EVENT_ACTIONS.SNOOZED)}
          aria-label="Not now"
          title="Not now"
          className="absolute top-2 right-2 w-7 h-7 rounded-lg flex justify-center items-center text-zinc-500 hover:bg-gray-300 dark:text-zinc-400 dark:hover:bg-[#3a3a3a] transition-all duration-200"
        >
          <X size={16} />
        </button>
        <p className="pr-8 text-base font-medium text-zinc-800 dark:text-zinc-200">
          Enjoying Codeforces Lite?
        </p>
        <p className="pr-8 mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
          A rating helps other coders find it.
        </p>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            onClick={handleRateClick}
            className="px-3 py-1.5 rounded-xl text-sm font-semibold text-white bg-green-600 hover:bg-green-700 transition-all duration-200"
          >
            Rate on Chrome Web Store
          </button>
          <button
            onClick={handleReportClick}
            className="px-3 py-1.5 rounded-xl text-sm font-medium text-zinc-800 bg-gray-200 hover:bg-gray-300 dark:text-zinc-200 dark:bg-[#2a2a2a] dark:hover:bg-[#3a3a3a] transition-all duration-200"
          >
            Report an issue or idea
          </button>
        </div>
        <button
          onClick={() => handleDismiss(FEEDBACK_EVENT_ACTIONS.NEVER)}
          className="mt-2 text-xs text-zinc-500 underline hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          Don't ask again
        </button>
      </div>
    </section>
  );
};

export default FeedbackCard;
