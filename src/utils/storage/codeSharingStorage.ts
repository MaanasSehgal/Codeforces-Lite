/**
 * Local storage key of the code sharing choice. It holds `"on"` only while the user shares.
 */
const CODE_SHARING_STORAGE_KEY = "codeSharing";

const CODE_SHARING_ON_VALUE = "on";

/**
 * Returns true when the user agreed to share the code and test cases of each run. A user who never
 * chose shares nothing.
 */
export const isCodeSharingOn = () =>
  localStorage.getItem(CODE_SHARING_STORAGE_KEY) === CODE_SHARING_ON_VALUE;

/**
 * Saves the choice of the user. The next run already follows it.
 *
 * @param {boolean} isOn - Pass true only after the user agreed to the consent text.
 */
export const saveCodeSharing = (isOn: boolean) => {
  if (isOn) {
    localStorage.setItem(CODE_SHARING_STORAGE_KEY, CODE_SHARING_ON_VALUE);
  } else {
    localStorage.removeItem(CODE_SHARING_STORAGE_KEY);
  }
};
