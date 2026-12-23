import { useEffect, useRef, useState } from "react";
import { TestCase } from "src/types/types";
import { MAX_TEST_CASES } from "src/data/constants";
import { selectIsRunningHere, useCFStore } from "src/zustand/useCFStore";
import { CircleX, Plus, Copy, Check, RotateCcw, Terminal, LoaderCircle } from "lucide-react";
import TestCaseNotAccess from "./TestCaseNotAccess";
import { useTestCases } from "src/utils/hooks/useTestCases";
import { isOutputMatching } from "src/utils/outputMatch";
import { browserAPI } from "src/utils/browser/browserDetect";
import FeedbackCard from "src/components/feedback/FeedbackCard";

// The text of a run error that names its title, in the order of the check.
const ERROR_MARKER_TO_TITLE_MAP = {
  "Compilation Error": "Compilation Error",
  "Time Limit": "Time Limit Exceeded",
  "Memory Limit": "Memory Limit Exceeded",
  "Runtime Error": "Runtime Error",
  "Rate Limit Exceeded": "Rate Limit Exceeded",
  "Network Error": "Network Error",
  "No code provided": "No code provided",
  "Internal Error": "Internal Error",
  "Execution Timed Out": "Execution Timed Out",
};

const TestCases = () => {
  const [selectedTab, setSelectedTab] = useState<number>(0);
  const currentSlug = useCFStore((state) => state.currentSlug);
  const testCases = useCFStore((state) => state.testCases);
  const setTestCases = useCFStore((state) => state.setTestCases);
  const isRunning = useCFStore(selectIsRunningHere);
  const [copied, setCopied] = useState<{
    input: boolean;
    expectedOutput: boolean;
    output: boolean;
  }>({ input: false, expectedOutput: false, output: false });

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const outputRef = useRef<HTMLTextAreaElement>(null);
  const { requestTestCases } = useTestCases();
  const { testCases: problemTestCases, ErrorMessage: errorMessage } = testCases;
  const caseCount = problemTestCases.length;
  const {
    Input: selectedInput = "",
    ExpectedOutput: selectedExpectedOutput = "",
    Output: selectedOutput = "",
    TimeAndMemory: selectedTimeAndMemory,
  }: Partial<TestCase> = problemTestCases[selectedTab] ?? {};
  const { Time: selectedTime, Memory: selectedMemory } = selectedTimeAndMemory ?? {};
  const {
    input: isInputCopied,
    expectedOutput: isExpectedOutputCopied,
    output: isOutputCopied,
  } = copied;

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
      inputRef.current.style.height = inputRef.current.scrollHeight + "px";
    }
    if (outputRef.current) {
      outputRef.current.style.height = "auto";
      outputRef.current.style.height = outputRef.current.scrollHeight + "px";
    }
  }, [currentSlug, testCases, selectedTab]);

  const isAllTestCasesPassed = () => {
    if (!selectedOutput) {
      return false;
    }
    return (
      caseCount > 0 &&
      problemTestCases.every(({ Output, ExpectedOutput }) =>
        isOutputMatching(Output, ExpectedOutput)
      )
    );
  };

  /**
   * Returns the border of a text box of one test: its output against the expected output.
   */
  const getInputBorderColor = ({ Output, ExpectedOutput }: Partial<TestCase>) => {
    if (!Output) {
      return "border-gray-300 dark:border-gray-700";
    }
    return isOutputMatching(Output, ExpectedOutput)
      ? "border-green-500 dark:border-green-500"
      : "border-red-500 dark:border-red-500";
  };

  const getStatusMessage = () => {
    const runUsage = selectedTimeAndMemory && (
      <div className="text-xs text-gray-500">
        Used: {selectedTime} s, {selectedMemory} MB
      </div>
    );
    if (isAllTestCasesPassed()) {
      return (
        <div className="flex items-center gap-2">
          <div className="text-base font-medium text-green-500">Accepted</div>
          {runUsage}
        </div>
      );
    }
    if (errorMessage) {
      const [, errorTitle = "Wrong Answer"] =
        Object.entries(ERROR_MARKER_TO_TITLE_MAP).find(([marker]) =>
          errorMessage.includes(marker)
        ) ?? [];
      return <div className="text-base font-medium text-red-500">{errorTitle}</div>;
    }
    if (selectedOutput) {
      return (
        <div className="flex items-center gap-2">
          <div className="text-base font-medium text-red-500">Wrong Answer</div>
          {runUsage}
        </div>
      );
    }
    return;
  };

  const getTabStyle = (index: number) => {
    const baseStyle =
      "w-24 px-2 py-1 text-base font-medium rounded-lg transition-colors duration-200 border-b-2";

    const selectedStyle = selectedTab === index ? "bg-gray-300 dark:bg-zinc-800" : "bg-transparent";

    let borderStyle = "border-transparent";
    const { Output = "", ExpectedOutput = "" } = problemTestCases[index] ?? {};
    if (Output) {
      borderStyle = isOutputMatching(Output, ExpectedOutput)
        ? "border-green-500"
        : "border-red-500";
    }

    return `${baseStyle} ${selectedStyle} ${borderStyle} text-gray-700 dark:text-gray-300`;
  };

  const handleCopy = async (text: string, type: "input" | "expectedOutput" | "output") => {
    await navigator.clipboard.writeText(text);
    setCopied((prev) => ({ ...prev, [type]: true }));
    setTimeout(() => setCopied((prev) => ({ ...prev, [type]: false })), 2000);
  };

  useEffect(() => {
    if (selectedTab >= caseCount) {
      setSelectedTab(Math.max(0, caseCount - 1));
    }
  }, [caseCount]);

  const handleInputChange = (index: number, newInput: string) => {
    if (isRunning) {
      return;
    }
    const updatedTestCases = [...problemTestCases];
    updatedTestCases[index].Input = newInput;
    setTestCases({ ...testCases, testCases: updatedTestCases });
  };

  const handleExpectedOutputChange = (index: number, newOutput: string) => {
    if (isRunning) {
      return;
    }
    const updatedTestCases = [...problemTestCases];
    updatedTestCases[index].ExpectedOutput = newOutput;
    setTestCases({ ...testCases, testCases: updatedTestCases });
  };

  const addTestCase = () => {
    if (caseCount < MAX_TEST_CASES) {
      const newTestCase: TestCase = {
        Input: "",
        ExpectedOutput: "",
        Testcase: caseCount + 1,
        TimeAndMemory: { Time: "", Memory: "" },
        Output: "",
      };

      setTestCases({
        testCases: [
          ...problemTestCases.map((testCase) => ({ ...testCase, Output: "" })),
          newTestCase,
        ],
        ErrorMessage: "",
      });
      setSelectedTab(caseCount);
    }
  };

  const removeTestCase = (index: number) => {
    const updatedTestCases = problemTestCases.filter((_, caseIndex) => caseIndex !== index);
    setTestCases({ ...testCases, testCases: updatedTestCases });

    setSelectedTab((prev) => Math.max(0, prev > index ? prev - 1 : prev));
  };

  const resetTestCases = () => {
    requestTestCases();
    setSelectedTab(0);
  };

  return (
    <>
      {!currentSlug ? (
        <TestCaseNotAccess />
      ) : (
        <div className="w-full dark:bg-[#111111] p-4 rounded-md overflow-auto">
          <div className="w-full flex flex-col gap-2 border-b border-gray-200 dark:border-zinc-700 text-xl text-black dark:text-white py-2 px-2">
            <h2 className="flex justify-between items-center font-[600]">
              <div className="flex items-center justify-center gap-2">
                {isRunning ? (
                  <LoaderCircle className="animate-spin w-4 h-4" />
                ) : (
                  <Terminal size={20} color="#227935" />
                )}
                Test Cases
              </div>
              <div className="flex gap-2">
                <button
                  onClick={resetTestCases}
                  className={`text-gray-500 hover:text-gray-600 ${isRunning ? "opacity-50 cursor-not-allowed" : ""}`}
                  title="Reset test cases"
                  disabled={isRunning}
                >
                  <RotateCcw size={20} />
                </button>
                <button
                  onClick={addTestCase}
                  className={`text-gray-500 hover:text-gray-600 ${
                    caseCount >= MAX_TEST_CASES || isRunning ? "cursor-not-allowed opacity-50" : ""
                  }`}
                  disabled={caseCount >= MAX_TEST_CASES || isRunning}
                  title="Add test case"
                >
                  <Plus size={20} />
                </button>
              </div>
            </h2>
            {getStatusMessage()}
          </div>

          <FeedbackCard />

          <div className="flex gap-2 mb-2 pr-3 py-3 overflow-x-auto whitespace-nowrap">
            {problemTestCases.map((_, index) => (
              <div key={index} className="relative group">
                <button
                  onClick={() => setSelectedTab(index)}
                  className={`w-24 px-2 py-1 text-base font-medium rounded-lg transition-colors duration-200 border-b-2 ${getTabStyle(index)}`}
                >
                  Case {index + 1}
                </button>
                <button
                  onClick={() => removeTestCase(index)}
                  className={`absolute hidden group-hover:flex -top-1.5 -right-1.5 text-xs text-gray-400 hover:text-gray-600 rounded-full w-4 h-4 items-center justify-center ${isRunning ? "opacity-50 cursor-not-allowed" : ""}`}
                  disabled={isRunning}
                >
                  <CircleX />
                </button>
              </div>
            ))}
          </div>

          {caseCount > 0 && selectedTab < caseCount && (
            <div className="flex flex-col p-2">
              <div>
                <div className="relative">
                  <label className="text-sm text-gray-700 dark:text-gray-300">
                    <h2 className="text-base font-[600] pb-1">Input</h2>
                    <textarea
                      ref={inputRef}
                      value={selectedInput}
                      onChange={(e) => handleInputChange(selectedTab, e.target.value)}
                      className={`mono-font w-full p-2 border rounded-md bg-white dark:bg-zinc-800 text-gray-900 dark:text-white transition-colors duration-200 ${getInputBorderColor(
                        {
                          Output: selectedOutput,
                          ExpectedOutput: selectedExpectedOutput,
                        }
                      )}`}
                    />
                  </label>
                  <button
                    onClick={() => handleCopy(selectedInput, "input")}
                    className="absolute top-8 right-2 text-gray-400 hover:text-gray-600"
                  >
                    {isInputCopied ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>

                <div className="relative mt-4">
                  <label className="text-sm text-gray-700 dark:text-gray-300">
                    <h2 className="text-base font-[600] pb-1">Expected Output</h2>
                    <textarea
                      ref={outputRef}
                      value={selectedExpectedOutput}
                      onChange={(e) => handleExpectedOutputChange(selectedTab, e.target.value)}
                      className={`mono-font w-full p-2 border rounded-md bg-white dark:bg-zinc-800 text-gray-900 dark:text-white transition-colors duration-200 ${getInputBorderColor(
                        {
                          Output: selectedOutput,
                          ExpectedOutput: selectedExpectedOutput,
                        }
                      )}`}
                    />
                  </label>
                  <button
                    onClick={() => handleCopy(selectedExpectedOutput, "expectedOutput")}
                    className="absolute top-8 right-2 text-gray-400 hover:text-gray-600"
                  >
                    {isExpectedOutputCopied ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>
              </div>

              {selectedOutput && (
                <div className="mt-4">
                  <h2 className="text-base font-[600] pb-1 text-zinc-500">Output</h2>
                  <div className="relative">
                    <div
                      className={`p-2 rounded-md whitespace-pre-wrap ${
                        isOutputMatching(selectedOutput, selectedExpectedOutput)
                          ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                          : "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300"
                      }`}
                    >
                      {selectedOutput}
                    </div>

                    <button
                      onClick={() => handleCopy(selectedOutput, "output")}
                      className="absolute top-2 right-2 text-gray-400 hover:text-gray-600"
                    >
                      {isOutputCopied ? <Check size={16} /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
};

export default TestCases;
