import { useCFStore } from "src/zustand/useCFStore";
import { getSavedTestCases } from "src/utils/storage/codeStorage";
import { TestCaseArray } from "src/types/types";
import { browserAPI } from "src/utils/browser/browserDetect";
import { getActiveTab } from "src/utils/browser/getActiveTab";
import { getSlug } from "src/utils/helper";

export const useTestCases = () => {
  const setTestCases = useCFStore((state) => state.setTestCases);
  const setAwaitedSamplesSlug = useCFStore((state) => state.setAwaitedSamplesSlug);

  /**
   * Asks the page for the samples of the open problem. Only that problem takes the answer,
   * and only while no other problem was loaded since the request. The request names the window of
   * this panel, because the service worker would read the window that has focus.
   */
  const requestTestCases = async () => {
    setAwaitedSamplesSlug(useCFStore.getState().currentSlug);
    try {
      const activeTab = await getActiveTab();
      await browserAPI.runtime.sendMessage({
        requestTestCases: true,
        windowId: activeTab?.windowId,
      });
    } catch (error) {
      console.error("Error requesting test cases:", error);
    }
  };

  /**
   * Asks the page for the samples of a problem with none saved. The panel shows no cases
   * until they arrive, so the previous problem's cases never sit under the new problem.
   */
  const requestSamplesOfNewProblem = () => {
    setTestCases({ ErrorMessage: "", testCases: [] });
    void requestTestCases();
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

    // Saved cases win over samples that an earlier request may still bring.
    setAwaitedSamplesSlug(null);
    setTestCases(oldTestCase);
  };

  /**
   * Listens for samples from the page. Samples show only on the open problem, and only when
   * that problem asked for them and still waits.
   *
   * @returns The function that removes the listener.
   */
  const setupTestCaseListener = () => {
    const messageListener = (message: any) => {
      const { testCase: samples, url: samplesUrl = "" } = message ?? {};
      const samplesSlug = getSlug(samplesUrl);
      const { currentSlug, awaitedSamplesSlug } = useCFStore.getState();

      // Drop samples that no open request of the open problem waits for.
      if (
        !samples ||
        !samplesSlug ||
        samplesSlug !== awaitedSamplesSlug ||
        samplesSlug !== currentSlug
      ) {
        return;
      }

      // Show the samples and close the request.
      setAwaitedSamplesSlug(null);
      setTestCases({ ErrorMessage: "", testCases: samples });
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
