import { ArrowUpRight } from "lucide-react";
import { LEARN_CP_SHEET_URL } from "src/data/constants";

/**
 * Path of the learning logo inside the extension.
 */
const LEARN_CP_LOGO_PATH = "/assets/icons/learn-cp-logo.png";

/**
 * Invites the user to free resources that teach competitive programming from first principles.
 * The link opens in a new tab with the Codeforces Lite referral code.
 *
 * @param {string} [className] - Extra classes for the outer card, such as its width.
 */
const LearnCpCard: React.FC<{ className?: string }> = ({ className = "" }) => {
  return (
    <div
      className={`rounded-2xl bg-[linear-gradient(90deg,#3B82F6,#22D3EE,#22C55E,#22D3EE,#3B82F6)] bg-[length:200%_100%] p-px shadow-lg shadow-cyan-500/10 animate-gradient-flow motion-reduce:animate-none ${className}`}
    >
      <div className="flex flex-col gap-3 rounded-[15px] bg-white p-4 dark:bg-[#141414]">
        <div className="flex items-start gap-3">
          <img
            src={LEARN_CP_LOGO_PATH}
            alt=""
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 rounded-xl"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[15px] font-semibold leading-snug text-gray-900 dark:text-white">
              Learn competitive programming from first principles
            </p>
            <p className="text-[13px] leading-snug text-gray-600 dark:text-gray-400">
              A free, structured problem sheet that builds your skills one idea at a time.
            </p>
          </div>
        </div>
        <a
          href={LEARN_CP_SHEET_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="Affiliate link"
          className="group flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-500 to-cyan-500 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-500/20 transition-transform duration-150 hover:brightness-110 active:scale-[0.97]"
        >
          Explore resources
          <ArrowUpRight
            size={16}
            className="transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          />
        </a>
      </div>
    </div>
  );
};

export default LearnCpCard;
