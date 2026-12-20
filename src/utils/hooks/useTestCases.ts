import { useCFStore } from "src/zustand/useCFStore";
import { getSavedTestCases } from "src/utils/storage/codeStorage";
import { TestCaseArray } from "src/types/types";
import { browserAPI } from "src/utils/browser/browserDetect";
import { getSlug } from "src/utils/helper";

export const useTestCases = () => {
  const setTestCases = useCFStore((state) => state.setTestCases);

  const requestTestCases = () => {
    try {
      browserAPI.runtime.sendMessage({ requestTestCases: true }).catch((error) => {
        console.error("Error requesting test cases:", error);
      });
    } catch (error) {
      console.error("Error sending message:", error);
    }
  };

  /**
   * Asks the page for the samples of a problem with none saved. The panel shows no cases
   * until they arrive, so the previous problem's cases never sit under the new problem.
   */
  const requestSamplesOfNewProblem = () => {
    setTestCases({ ErrorMessage: "", testCases: [] });
    requestTestCases();
  };

  const loadTestCases = ({ slug }: { slug: string }) => {
    const oldTestCase: TestCaseArray = getSavedTestCases(slug) || {
      ErrorMessage: "",
      testCases: [],
    };

    if (!oldTestCase.testCases || oldTestCase.testCases.length === 0) {
      requestSamplesOfNewProblem();
      return;
    }

    const allEmpty = oldTestCase.testCases.every(
      (testCase) => !testCase.Input.trim() && !testCase.ExpectedOutput.trim()
    );

    if (allEmpty) {
      requestSamplesOfNewProblem();
      return;
    }

    setTestCases(oldTestCase);
  };

  const setupTestCaseListener = () => {
    const messageListener = (message: any) => {
      const { testCase: samples, url: samplesUrl = "" } = message ?? {};
      const samplesSlug = getSlug(samplesUrl);
      // Samples arrive late, so keep only the samples of the problem that is open now.
      if (samples && samplesSlug && samplesSlug === useCFStore.getState().currentSlug) {
        setTestCases({ ErrorMessage: "", testCases: samples });
      }
    };

    try {
      browserAPI.runtime.onMessage.addListener(messageListener);

      return () => {
        try {
          browserAPI.runtime.onMessage.removeListener(messageListener);
        } catch (error) {
          console.error("Error removing message listener:", error);
        }
      };
    } catch (error) {
      console.error("Error setting up message listener:", error);
      return () => {};
    }
  };

  return {
    loadTestCases,
    requestTestCases,
    setupTestCaseListener,
  };
};
