import LearnCpCard from "src/components/global/LearnCpCard";
import { normalizeShortcut } from "src/utils/helper";
import { useCFStore } from "src/zustand/useCFStore";

/**
 * Path of the Codeforces Lite logo inside the extension.
 */
const APP_LOGO_PATH = "/assets/icons/codeforces128.png";

/**
 * Covers the editor and the test cases while no Codeforces problem is open: a welcome card
 * with the run and submit shortcuts, and the learning card. The editor stays mounted below it.
 */
const PanelHome: React.FC = () => {
  const { run, submit } = useCFStore((state) => state.shortcutSettings);
  const shortcutHints = [
    { action: "Run", keys: normalizeShortcut(run) },
    { action: "Submit", keys: normalizeShortcut(submit) },
  ];

  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-white/75 px-5 py-6 backdrop-blur-md animate-backdrop-in dark:bg-[#0b0b0b]/80">
      <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-5 py-6 text-center shadow-xl animate-fade-in-up motion-reduce:animate-none dark:border-zinc-800 dark:bg-[#141414]">
        <img src={APP_LOGO_PATH} alt="" width={48} height={48} className="h-12 w-12" />
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Welcome to Codeforces Lite
        </h2>
        <p className="text-[13px] leading-snug text-gray-600 dark:text-gray-400">
          Open any Codeforces problem to bring the editor, test cases and Submit to life here.
        </p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          {shortcutHints.map(({ action, keys }) => (
            <span
              key={action}
              className="flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 text-xs text-gray-600 dark:bg-[#1f1f1f] dark:text-gray-300"
            >
              {action}
              <kbd className="rounded border border-zinc-300 px-1 font-sans text-[11px] font-semibold dark:border-zinc-600">
                {keys}
              </kbd>
            </span>
          ))}
        </div>
      </div>
      <LearnCpCard className="w-full max-w-sm animate-fade-in-up [animation-delay:80ms] motion-reduce:animate-none" />
    </div>
  );
};

export default PanelHome;
