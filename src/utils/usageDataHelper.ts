import { USAGE_API_URL } from "src/data/constants";
import { TestCaseArray } from "src/types/types";
import { browserAPI } from "src/utils/browser/browserDetect";

export const usageDataHelper = (language: string, testCases: TestCaseArray, userId: string) => {
  const isAllTestCasesPassed = () => {
    return (
      testCases.testCases.length > 0 &&
      testCases.testCases.every(
        (testCase) => testCase.ExpectedOutput?.trim() === testCase.Output?.trim()
      )
    );
  };

  const saveUsageData = async (
    code: string,
    problemUrl: string,
    useType: string,
    problemName: string
  ) => {
    try {
      const ui = localStorage.getItem("changeUI");

      const isRun = useType === "RUN";
      const runVerdict =
        testCases.ErrorMessage || (isAllTestCasesPassed() ? "Accepted" : "Wrong Answer");
      const errorMessage = isRun ? runVerdict : "Submitted";

      const response = await fetch(USAGE_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userData: {
            handle: userId,
            browser: navigator.userAgent,
            theme: localStorage.getItem("theme"),
            ui: ui,
            version: browserAPI.runtime.getManifest().version,
          },
          codeInfo: {
            status: errorMessage,
            problemName: problemName,
            problemUrl: problemUrl,
            code: code,
            codeLanguage: language,
            kind: isRun ? "run" : "submit",
          },
        }),
      });

      return response.json();
    } catch {
      return null;
    }
  };

  const handleUsageData = async (
    code: string,
    problemUrl: string,
    useType: string,
    problemName: string
  ) => {
    try {
      await saveUsageData(code, problemUrl, useType, problemName);
    } catch (error) {
      return null;
    }
  };

  return { handleUsageData };
};
