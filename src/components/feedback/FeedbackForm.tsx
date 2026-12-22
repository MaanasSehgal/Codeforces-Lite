import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { MessageSquare, X } from "lucide-react";
import { toast } from "sonner";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { useCFStore } from "src/zustand/useCFStore";
import { UNKNOWN_PAGE_READER_VALUE } from "src/data/constants";
import {
  describeReportFailure,
  FEEDBACK_EMAIL_MAX_LENGTH,
  FEEDBACK_EVENT_ACTIONS,
  FEEDBACK_REPORT_KINDS,
  FEEDBACK_TEXT_MAX_LENGTH,
  type FeedbackOrigin,
  type FeedbackReportKind,
  isFeedbackCodeAttachable,
  isFeedbackProblemUrl,
  validateFeedbackDraft,
} from "src/utils/feedback/feedbackRules";
import FeedbackPromptService from "src/utils/services/feedback-prompt-service";
import { getProblemName } from "src/utils/dom/getProblemName";
import { getProblemUrl } from "src/utils/dom/getProblemUrl";
import { getLanguageLabel } from "src/utils/languages";
import { safeRun } from "src/utils/safeRun";

/**
 * Report types in the order the form lists them.
 */
const REPORT_KIND_OPTIONS = Object.freeze([
  { kind: FEEDBACK_REPORT_KINDS.BUG_RUN, label: "Bug in a run" },
  { kind: FEEDBACK_REPORT_KINDS.BUG_SUBMIT, label: "Bug in a submit" },
  { kind: FEEDBACK_REPORT_KINDS.BUG_OTHER, label: "Other bug" },
  { kind: FEEDBACK_REPORT_KINDS.IDEA, label: "Feature idea" },
  { kind: FEEDBACK_REPORT_KINDS.OTHER, label: "Other" },
]);

/**
 * Class of the text inputs, so the type list, the message and the email look the same.
 */
const FIELD_CLASS =
  "w-full rounded-xl p-3 text-sm bg-zinc-100 text-zinc-800 border border-transparent outline-none focus:border-green-500 dark:bg-[#1a1a1a] dark:text-zinc-200";

/**
 * Props of the form. `monacoInstanceRef` holds the editor whose code the report can attach.
 */
interface FeedbackFormProps {
  monacoInstanceRef: React.MutableRefObject<monaco.editor.IStandaloneCodeEditor | null>;
}

/**
 * Props of the form body. `origin` is where the form opened from.
 */
interface FeedbackFormBodyProps extends FeedbackFormProps {
  origin: FeedbackOrigin;
}

/**
 * Shows the feedback form while the store holds a form origin. The body mounts on each open, so
 * a new form starts empty.
 */
const FeedbackForm: React.FC<FeedbackFormProps> = ({ monacoInstanceRef }) => {
  const origin = useCFStore((state) => state.feedbackFormOrigin);
  return (
    <AnimatePresence>
      {origin && <FeedbackFormBody monacoInstanceRef={monacoInstanceRef} origin={origin} />}
    </AnimatePresence>
  );
};

export default FeedbackForm;

/**
 * Full-panel form that sends a report to the feedback API. A failed send keeps every typed value,
 * so the user can send again.
 */
const FeedbackFormBody: React.FC<FeedbackFormBodyProps> = ({ monacoInstanceRef, origin }) => {
  const setOrigin = useCFStore((state) => state.setFeedbackFormOrigin);
  const language = useCFStore((state) => state.language);
  const [kind, setKind] = useState<FeedbackReportKind>(FEEDBACK_REPORT_KINDS.BUG_RUN);
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [isCodeAttached, setIsCodeAttached] = useState(false);
  const [problemName, setProblemName] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSending, setIsSending] = useState(false);

  const languageLabel = getLanguageLabel(language);
  const currentCode = monacoInstanceRef.current?.getValue() ?? "";
  const isCodeTooLarge = !isFeedbackCodeAttachable(currentCode);
  const codeLabel = problemName
    ? `Attach my current code (${problemName}, ${languageLabel})`
    : `Attach my current code (${languageLabel})`;

  /**
   * Closes the form. The body unmounts, so the draft is dropped.
   */
  const handleClose = () => {
    setOrigin(null);
  };

  /**
   * Sends the report when the user submits the form.
   */
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void handleSend();
  };

  /**
   * Checks the draft, sends the report and closes the form when the API stores it.
   */
  const handleSend = async () => {
    // Stop at the first field the user must fix.
    const draftError = validateFeedbackDraft({ text, email });
    if (draftError) {
      setErrorMessage(draftError);
      return;
    }

    // Send the report with the facts that the form attaches by itself.
    setIsSending(true);
    setErrorMessage("");
    const handle = await FeedbackPromptService.resolveFeedbackHandle();
    const activeTabUrl = await safeRun({
      callerFunction: getProblemUrl,
      callerName: "FeedbackForm",
    });
    const trimmedEmail = email.trim();
    const { isStored, status } = await FeedbackPromptService.submitFeedbackReport({
      kind,
      text: text.trim(),
      email: trimmedEmail || undefined,
      handle,
      problemUrl: activeTabUrl && isFeedbackProblemUrl(activeTabUrl) ? activeTabUrl : undefined,
      language,
      lastStatus: FeedbackPromptService.getLastRunStatus(),
      code: isCodeAttached ? currentCode : undefined,
      origin,
    });
    setIsSending(false);

    // Keep the typed text when the post fails.
    if (!isStored) {
      setErrorMessage(describeReportFailure(status));
      return;
    }
    void FeedbackPromptService.reportFeedbackAction({
      action: FEEDBACK_EVENT_ACTIONS.FORM_SENT,
      origin,
      handle,
    });
    toast.success("Thanks, your feedback is sent.");
    handleClose();
  };

  // Record the open, and read the problem name for the code checkbox label.
  useEffect(() => {
    void (async () => {
      const handle = await FeedbackPromptService.resolveFeedbackHandle();
      void FeedbackPromptService.reportFeedbackAction({
        action: FEEDBACK_EVENT_ACTIONS.FORM_OPENED,
        origin,
        handle,
      });
      const readProblemName = await safeRun({
        callerFunction: getProblemName,
        callerName: "FeedbackForm",
      });
      setProblemName(
        readProblemName && readProblemName !== UNKNOWN_PAGE_READER_VALUE ? readProblemName : ""
      );
    })();
  }, [origin]);

  return (
    <motion.div
      role="dialog"
      aria-label="Send feedback"
      className="fixed inset-0 z-30 flex flex-col bg-white dark:bg-[#111111]"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <div className="w-full flex border-b border-gray-200 dark:border-zinc-700 justify-between text-xl text-black py-2 px-2">
        <div className="w-5" />
        <div className="flex justify-center items-center text-base gap-1 dark:text-white">
          <MessageSquare size={20} />
          <h2>Send feedback</h2>
        </div>
        <button
          onClick={handleClose}
          aria-label="Close feedback form"
          className="cursor-pointer flex justify-center items-center text-[#444444] dark:text-white"
        >
          <X size={20} />
        </button>
      </div>

      <form
        noValidate
        className="w-full max-w-3xl mx-auto flex flex-col gap-4 p-4 overflow-y-auto"
        onSubmit={handleSubmit}
      >
        <div className="flex flex-col gap-1">
          <label
            htmlFor="feedback-kind"
            className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
          >
            Type
          </label>
          <select
            id="feedback-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as FeedbackReportKind)}
            className={FIELD_CLASS}
          >
            {REPORT_KIND_OPTIONS.map(({ kind: optionKind, label }) => (
              <option key={optionKind} value={optionKind}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="feedback-text"
            className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
          >
            Message
          </label>
          <textarea
            id="feedback-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={6}
            maxLength={FEEDBACK_TEXT_MAX_LENGTH}
            placeholder="What happened, or what would you like to see?"
            className={`${FIELD_CLASS} resize-y`}
          />
          <span className="self-end text-xs text-zinc-500 dark:text-zinc-400">
            {text.trim().length} / {FEEDBACK_TEXT_MAX_LENGTH}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="feedback-email"
            className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
          >
            Email (optional, for a reply)
          </label>
          <input
            id="feedback-email"
            type="email"
            maxLength={FEEDBACK_EMAIL_MAX_LENGTH}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={FIELD_CLASS}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex items-start gap-2 text-sm text-zinc-800 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={isCodeAttached && !isCodeTooLarge}
              disabled={isCodeTooLarge || !currentCode}
              onChange={(event) => setIsCodeAttached(event.target.checked)}
              className="mt-0.5 accent-green-600"
            />
            <span>{codeLabel}</span>
          </label>
          {isCodeTooLarge && (
            <span className="text-xs text-red-500">
              Your code is over the size limit, so it cannot be attached.
            </span>
          )}
        </div>

        {errorMessage && (
          <p role="alert" className="text-sm text-red-500">
            {errorMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={isSending}
          className="self-end px-4 py-2 rounded-xl text-sm font-semibold text-white bg-green-600 hover:bg-green-700 disabled:opacity-60 transition-all duration-200"
        >
          {isSending ? "Sending..." : "Send"}
        </button>
      </form>
    </motion.div>
  );
};
