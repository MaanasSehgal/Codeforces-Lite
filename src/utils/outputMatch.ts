/**
 * Returns true when a program printed the expected output. White space at the end of a line and
 * empty lines at both ends do not count, as with the usual Codeforces checkers. A missing text
 * matches only another missing text.
 */
export const isOutputMatching = (output?: string, expectedOutput?: string) => {
  if (output === expectedOutput) {
    return true;
  }
  if (typeof output !== "string" || typeof expectedOutput !== "string") {
    return false;
  }
  return removeOuterWhitespace(output) === removeOuterWhitespace(expectedOutput);
};

/**
 * Returns the text without the white space at the end of each line and at both ends.
 */
const removeOuterWhitespace = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
