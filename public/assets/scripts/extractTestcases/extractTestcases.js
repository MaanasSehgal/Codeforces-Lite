// isFirefox and browserAPI come from the entry script: serviceWorker.js on Chrome,
// browserDetect.js on Firefox.
const extractTestCases = async (tab) => {
  try {
    const match = tab.url.match(
      /\/problemset\/problem\/([0-9]+)\/([^\/]+)|\/contest\/([0-9]+)\/problem\/([^\/]+)|\/gym\/([0-9]+)\/problem\/([^\/]+)/
    );
    if (!match) {
      return;
    }

    const [result] = await browserAPI.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const sampleTests = document.querySelectorAll(".sample-test");
        const testCases = [];
        let caseNumber = 1;

        sampleTests.forEach((sampleTestDiv) => {
          const inputs = sampleTestDiv.querySelectorAll(".input pre");
          const outputs = sampleTestDiv.querySelectorAll(".output pre");

          if (inputs.length !== outputs.length) {
            return;
          }

          inputs.forEach((inputElement, index) => {
            const inputValue = inputElement.innerText.trim();
            const outputValue = outputs[index].innerText.trim();
            testCases.push({
              Testcase: caseNumber++,
              Input: inputValue,
              ExpectedOutput: outputValue,
              Output: "",
            });
          });
        });

        return testCases;
      },
    });

    if (result && result.result) {
      // The URL names the problem, so the panel can drop samples of a tab the user left.
      browserAPI.runtime.sendMessage({ testCase: result.result, url: tab.url }).catch((err) => {
        console.log("Error sending test cases:", err);
      });
    }
  } catch (error) {
    console.error("Error extracting test cases:", error);
  }
};

browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.requestTestCases) {
    // The service worker has no window, so its current window can be another than the panel's.
    const { windowId } = message;
    const panelWindow = windowId === undefined ? { currentWindow: true } : { windowId };
    browserAPI.tabs.query({ active: true, ...panelWindow }, (tabs) => {
      const activeTab = tabs[0];
      if (activeTab) {
        extractTestCases(activeTab);
        sendResponse({ status: "extracting" });
      }
    });
    return true;
  }
});
