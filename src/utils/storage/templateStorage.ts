import { readSavedTemplates, resolveTemplate } from "src/data/defaultTemplates";

/**
 * Local storage key of the saved templates, as JSON keyed by editor language.
 */
const TEMPLATES_STORAGE_KEY = "templateByLanguage";

/**
 * Local storage key of the single template saved before templates were kept per language.
 */
const LEGACY_TEMPLATE_STORAGE_KEY = "template";

/**
 * Returns the template of a language: the one the user saved, else the default.
 *
 * @param {string} language - An editor language value, such as `cpp`.
 */
export const readTemplate = (language: string) => resolveTemplate(readStoredTemplates(), language);

/**
 * Saves the template of one language. The single template saved before moves into the map with
 * the first save, and its old key goes.
 *
 * @param {string} language - An editor language value, such as `cpp`.
 * @param {string} template - The template code, with an optional `$0` caret marker.
 */
export const saveTemplate = (language: string, template: string) => {
  const savedTemplates = { ...readStoredTemplates(), [language]: template };
  localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(savedTemplates));
  localStorage.removeItem(LEGACY_TEMPLATE_STORAGE_KEY);
};

/**
 * Removes the saved template of one language, so the language has its default again.
 *
 * @param {string} language - An editor language value, such as `cpp`.
 */
export const resetTemplate = (language: string) => {
  const savedTemplates = readStoredTemplates();
  delete savedTemplates[language];
  localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(savedTemplates));
  localStorage.removeItem(LEGACY_TEMPLATE_STORAGE_KEY);
};

/**
 * Reads the saved templates. The old single template belongs to the language the user had
 * picked, or to C++.
 */
const readStoredTemplates = () =>
  readSavedTemplates(
    localStorage.getItem(TEMPLATES_STORAGE_KEY),
    localStorage.getItem(LEGACY_TEMPLATE_STORAGE_KEY),
    localStorage.getItem("preferredLanguage") || "cpp"
  );
