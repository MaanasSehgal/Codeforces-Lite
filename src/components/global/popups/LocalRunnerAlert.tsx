import React, { useEffect, useState } from "react";
import PopupModal from "./PopupModal";
import PopupBox from "./PopupBox";
import {
  checkLocalRunnerHealth,
  requestNativeMessagingPermission,
} from "../../../utils/execution/executeLocal";
import { LocalHealthResponse } from "../../../utils/execution/types";

interface LocalRunnerAlertProps {
  isOpen: boolean;
  setIsOpen: (v: boolean) => void;
}

const LocalRunnerAlert: React.FC<LocalRunnerAlertProps> = ({ isOpen, setIsOpen }) => {
  const [health, setHealth] = useState<LocalHealthResponse | null>(null);
  const [checking, setChecking] = useState(false);

  const runCheck = async () => {
    setChecking(true);
    const res = await checkLocalRunnerHealth();
    setHealth(res);
    setChecking(false);
  };

  useEffect(() => {
    if (isOpen) {
      void runCheck();
    }
  }, [isOpen]);

  const handleGrantPermission = async () => {
    await requestNativeMessagingPermission();
    await runCheck();
  };

  return (
    <PopupModal isOpen={isOpen} setIsOpen={setIsOpen}>
      <PopupBox
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        title="Local Runner Setup"
        customClass="font-bold text-xl text-gray-800 dark:text-gray-200"
        popupHeight="h-auto"
      >
        <div className="text-gray-700 dark:text-darkText-400 leading-relaxed text-sm space-y-3">
          {health?.status === "ok" ? (
            <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/30 text-green-600 dark:text-green-400">
              Local Runner is connected and ready to run in the background.
            </div>
          ) : health?.errorCode === "PERMISSION_DENIED" ? (
            <>
              <p>
                Codeforces-Lite needs permission to communicate with your background Local Runner.
                You only need to grant this once.
              </p>
              <button
                onClick={handleGrantPermission}
                className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-all"
              >
                Grant Background Runner Permission
              </button>
            </>
          ) : (
            <>
              <p>
                {health?.errorMessage ||
                  "The background Local Runner helper is not installed or registered for this browser yet."}
              </p>
              <ol className="list-decimal list-inside space-y-1.5">
                <li>
                  Download the one-click runner for your OS (<code>cf-local-runner-win-x64.exe</code> on Windows, or macOS/Linux binary) from{" "}
                  <a
                    href="https://github.com/MaanasSehgal/Codeforces-Lite/releases"
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-500 underline"
                  >
                    GitHub Releases
                  </a>
                  .
                </li>
                <li>Double-click it once to register (no Node.js or terminal needed).</li>
                <li>Click <strong>Test Connection</strong> below.</li>
              </ol>
            </>
          )}

          {health?.compilers && (!health.compilers.cpp || !health.compilers.python) && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
              <p className="font-semibold text-amber-600 dark:text-amber-400">
                Missing local compilers/runtimes:
              </p>
              {!health.compilers.cpp && (
                <p>
                  • C++ (<code>g++</code>) not found —{" "}
                  <a
                    href="https://code.visualstudio.com/docs/cpp/config-mingw"
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-500 underline"
                  >
                    Install C++ compiler
                  </a>
                </p>
              )}
              {!health.compilers.python && (
                <p>
                  • Python not found —{" "}
                  <a
                    href="https://www.python.org/downloads/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-500 underline"
                  >
                    Install Python
                  </a>
                </p>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              onClick={runCheck}
              disabled={checking}
              className="flex-1 px-4 py-2 text-sm font-medium text-gray-800 dark:text-gray-200 bg-gray-200 dark:bg-zinc-700 hover:bg-gray-300 dark:hover:bg-zinc-600 rounded-lg transition-all"
            >
              {checking ? "Checking..." : "Test Connection"}
            </button>
            <button
              onClick={() => setIsOpen(false)}
              className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 rounded-lg transition-all"
            >
              Close
            </button>
          </div>
        </div>
      </PopupBox>
    </PopupModal>
  );
};

export default LocalRunnerAlert;
