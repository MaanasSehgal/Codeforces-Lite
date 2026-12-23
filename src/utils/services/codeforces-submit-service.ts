import { toast } from "sonner";
import {
  editorNotLoadedMessage,
  isProduction,
  UNKNOWN_PAGE_READER_VALUE,
} from "src/data/constants";
import { getProblemName } from "src/utils/dom/getProblemName";
import { getProblemUrl } from "src/utils/dom/getProblemUrl";
import { getUserId } from "src/utils/dom/getUserId";
import RunSubmitAnalyticsService, {
  USAGE_EVENT_KINDS,
  USAGE_EVENT_STATUSES,
} from "src/utils/services/run-submit-analytics-service";
import FeedbackPromptService from "src/utils/services/feedback-prompt-service";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { browserAPI } from "src/utils/browser/browserDetect";
import { getLanguageLabel, selectLanguageInTab } from "src/utils/languages";

// Reported back by the injected function, which runs in the Codeforces page where sonner
// does not exist, so the panel raises the toast for whatever the page found missing.
type SubmissionOutcome =
  "submitted" | "fileInputMissing" | "submitButtonMissing" | "injectionFailed";

const submissionFailureMessages: Record<Exclude<SubmissionOutcome, "submitted">, string> = {
  fileInputMissing: "Couldn't find the Codeforces file upload field on this page",
  submitButtonMissing: "Couldn't find the Codeforces submit button on this page",
  injectionFailed: "Couldn't reach the Codeforces tab to submit. Reload the problem page.",
};

/**
 * Submits the editor code to Codeforces through the active tab and records the submit.
 */
class CodeforcesSubmitService {
  /**
   * Submits the editor code under the chosen language and records the submit. Shows a toast and
   * sends no record when the page lacks the upload field or the submit button.
   */
  async handleSubmission(
    editor: monaco.editor.IStandaloneCodeEditor | null,
    setIsSubmitting: (isSubmitting: boolean) => void,
    language: string
  ) {
    if (!editor) {
      toast(editorNotLoadedMessage);
      return;
    }

    const problemUrl = await getProblemUrl();
    const problemName = await getProblemName();
    problemName;
    problemUrl;
    const userId = await getUserId();

    if (userId === UNKNOWN_PAGE_READER_VALUE) {
      toast.error("Please login to Codeforces to submit code");
      return;
    }

    setIsSubmitting(true);
    const editorValue = editor.getValue();
    let [tab] = await browserAPI.tabs.query({ active: true, currentWindow: true });

    // Submit only under the editor's language, never under whatever the page had selected.
    const selectedLanguageName = await selectLanguageInTab(tab.id!, language);
    if (!selectedLanguageName) {
      toast.error(
        `Codeforces does not offer ${getLanguageLabel(language)} for this problem. Pick another language.`
      );
      setIsSubmitting(false);
      return;
    }

    // Record the submit before the click, so a closed panel still counts it.
    const submitRecord = isProduction
      ? await RunSubmitAnalyticsService.startUsageRecord(USAGE_EVENT_KINDS.CODEFORCES_SUBMISSION, {
          handle: userId,
          language,
          problemUrl,
          problemName,
          code: editorValue,
        })
      : null;

    const submissionOutcome = await new Promise<SubmissionOutcome>((resolve) => {
      browserAPI.scripting.executeScript(
        {
          target: { tabId: tab.id! },
          func: function (codeToSubmit) {
            return new Promise<SubmissionOutcome>((resolveInner) => {
              const blob = new Blob([codeToSubmit], { type: "text/plain" });
              const file = new File([blob], "solution.txt", { type: "text/plain" });
              const dataTransfer = new DataTransfer();
              dataTransfer.items.add(file);

              const fileInput = document.querySelector(
                'input[type="file"][name="sourceFile"]'
              ) as HTMLInputElement | null;
              if (!fileInput) {
                resolveInner("fileInputMissing");
                return;
              }

              fileInput.files = dataTransfer.files;
              fileInput.dispatchEvent(new Event("change", { bubbles: true }));

              setTimeout(() => {
                const submitButton = document.querySelector(
                  "#sidebarSubmitButton"
                ) as HTMLInputElement | null;
                if (!submitButton) {
                  resolveInner("submitButtonMissing");
                  return;
                }
                submitButton.click();
                resolveInner("submitted");
              }, 200);
            });
          },
          args: [editorValue],
        },
        // An uninjectable tab leaves the results array empty, and reading through it would
        // throw here and leave the promise pending, which locks the submit button forever.
        (injectionResults) => {
          const reportedOutcome = injectionResults?.[0]?.result as SubmissionOutcome | undefined;
          resolve(reportedOutcome ?? "injectionFailed");
        }
      );
    });

    if (submissionOutcome !== "submitted") {
      toast.error(submissionFailureMessages[submissionOutcome]);
      if (submitRecord) {
        void RunSubmitAnalyticsService.discardUsageRecord(submitRecord);
      }
      setIsSubmitting(false);
      return;
    }

    // Send the submit without a wait: the button never waits for the usage API.
    if (submitRecord) {
      void RunSubmitAnalyticsService.finishUsageRecord(
        submitRecord,
        USAGE_EVENT_STATUSES.SUBMITTED
      );
    }
    if (isProduction) {
      void FeedbackPromptService.recordFeedbackUse(userId);
    }

    setIsSubmitting(false);
  }
}

export default new CodeforcesSubmitService();
