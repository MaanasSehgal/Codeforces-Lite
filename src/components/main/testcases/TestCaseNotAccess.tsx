import { ExternalLink, FileWarning } from "lucide-react";

const TestCaseNotAccess: React.FC = () => {
  return (
    <div className="flex justify-center items-center h-full rounded-lg">
      <div className="text-center h-full flex flex-col justify-center items-center">
        <div className="flex flex-col items-center justify-center gap-2 h-full">
          <FileWarning size={48} className="text-yellow-500" />
          <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-200">
            No Problem Selected
          </h1>
          <p className="text-gray-600 dark:text-gray-400 max-w-md flex flex-col items-center">
            <a
              href="https://codeforces.com/problemset"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-blue-500 hover:text-blue-600 mt-2"
            >
              Go to Problemset <ExternalLink size={14} />
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};

export default TestCaseNotAccess;
