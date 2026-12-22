import { toast } from "sonner";
import { clearSavedCode } from "./storage/codeStorage";
import { saveTemplate } from "./storage/templateStorage";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";

export const deleteCodesFromLocalStorage = () => {
  try {
    clearSavedCode();
    toast.success("Codes deleted successfully!");
  } catch (error) {
    toast.error("Failed to delete codes! Please try again later.");
  }
};

/**
 * Saves the editor contents as the template of one language and confirms it with a toast.
 *
 * @param {monaco.editor.IStandaloneCodeEditor | null} editor - The template editor.
 * @param {string} language - An editor language value, such as `cpp`.
 */
export const handleSaveTemplate = (
  editor: monaco.editor.IStandaloneCodeEditor | null,
  language: string
) => {
  if (!editor) {
    toast.error("Editor not found!");
    return;
  }
  saveTemplate(language, editor.getValue());
  toast.success("Template saved");
};
