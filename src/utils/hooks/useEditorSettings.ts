import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { EditorSettingsTypes, IVimEditor } from "src/types/types";
import { DEFAULT_EDITOR_SETTINGS } from "src/data/constants";
import { initVimMode } from "monaco-vim";
import { applyEditorFontFamily } from "src/utils/editorFonts";

export const useEditorSettings = (
  editorSettings: EditorSettingsTypes,
  setEditorSettings: (settings: EditorSettingsTypes) => void
) => {
  const getEditorSettings = (): EditorSettingsTypes => {
    const storedSettings = localStorage.getItem("editorSettings");
    if (storedSettings) {
      try {
        return JSON.parse(storedSettings);
      } catch {
        console.error("Failed to parse editor settings");
      }
    }
    return DEFAULT_EDITOR_SETTINGS;
  };

  const handleToggle = (setting: keyof EditorSettingsTypes) => {
    if (typeof editorSettings[setting] === "boolean") {
      setEditorSettings({
        ...editorSettings,
        [setting]: !editorSettings[setting as keyof EditorSettingsTypes],
      });
    }
  };

  const saveEditorSettings = () => {
    localStorage.setItem("editorSettings", JSON.stringify(editorSettings));
    applyEditorSettings();
  };

  const applyEditorSettings = (): void => {
    if (!monaco) {
      return;
    }
    const {
      theme,
      indentSize,
      fontFamily,
      lineWrapping,
      minimap,
      lineNumbers,
      autoSuggestions,
      cursorSmoothCaretAnimation,
      cursorStyle,
      keyBinding,
    } = editorSettings;

    // Apply the theme, indent and font, which Monaco shares across editors and models.
    monaco.editor.setTheme(theme);
    monaco.editor.getModels().forEach((model) => {
      model.updateOptions({ indentSize, tabSize: indentSize });
    });
    void applyEditorFontFamily(fontFamily);

    // Apply the per-editor options and the Vim mode.
    monaco.editor.getEditors().forEach((editor) => {
      editor.updateOptions({
        wordWrap: lineWrapping ? "on" : "off",
        minimap: {
          enabled: minimap,
        },
        lineNumbers,
        quickSuggestions: autoSuggestions,
        suggestOnTriggerCharacters: autoSuggestions,
        cursorSmoothCaretAnimation,
        cursorStyle: cursorStyle || "line",
      });

      const vimEditor = editor as IVimEditor;

      if (keyBinding == "vim") {
        if (!vimEditor.vimMode) {
          vimEditor.vimMode = initVimMode(editor, vimEditor.vimStatusRef.current);
        }
      } else {
        if (vimEditor.vimMode) {
          vimEditor.vimMode.dispose();
          vimEditor.vimMode = null;
        }
      }
    });
  };

  return {
    getEditorSettings,
    handleToggle,
    saveEditorSettings,
  };
};
