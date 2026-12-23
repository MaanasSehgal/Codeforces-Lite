import React, { useEffect, useRef } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/language/typescript/monaco.contribution";
import "monaco-editor/esm/vs/language/css/monaco.contribution";
import "monaco-editor/esm/vs/language/json/monaco.contribution";
import "monaco-editor/esm/vs/editor/contrib/find/browser/findController.js";
import { CodeEditorProps, EditorSettingsTypes, IVimEditor } from "src/types/types";
import themesJSON from "themes/themelist.json";
import { useEditorSettings } from "src/utils/hooks/useEditorSettings";
import { useCFStore } from "src/zustand/useCFStore";
import { initVimMode } from "monaco-vim";
import { resolveMonacoLanguage } from "src/utils/languages";
import { applyEditorFontFamily, getEditorFontStack } from "src/utils/editorFonts";

const editorStyle: React.CSSProperties = {
  height: "250px",
  width: "100%",
  flexGrow: 1,
};

const CodeEditor = ({
  monacoInstanceRef,
  language,
  fontSize,
  templateCode,
  onEditorReady,
}: CodeEditorProps) => {
  const editorSettings = useCFStore((state) => state.editorSettings);
  const setEditorSettings = useCFStore((state) => state.setEditorSettings);
  const { getEditorSettings } = useEditorSettings(editorSettings, setEditorSettings);
  const editorRef = useRef<HTMLDivElement>(null);
  const vimStatusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const loadThemes = async () => {
      for (const [themeKey, themeName] of Object.entries(themesJSON)) {
        try {
          const themeData = await import(`../../../../themes/${themeName}.json`);
          if (monaco) {
            monaco.editor.defineTheme(themeKey, themeData.default);
            // console.log(`Theme ${themeKey} loaded.`);
          }
        } catch (error) {
          // console.error(`Failed to load theme ${themeKey}:`, error);
        }
      }

      if (editorRef.current && !monacoInstanceRef.current) {
        const {
          theme,
          indentSize,
          lineWrapping,
          minimap,
          lineNumbers,
          autoSuggestions,
          cursorSmoothCaretAnimation,
          cursorStyle,
          fontFamily,
        }: EditorSettingsTypes = getEditorSettings();
        monacoInstanceRef.current = monaco.editor.create(editorRef.current, {
          language: resolveMonacoLanguage(language),
          theme,
          fontSize,
          fontFamily: getEditorFontStack(fontFamily),
          fontLigatures: true,
          tabSize: indentSize,
          detectIndentation: false,
          automaticLayout: true,
          readOnly: false,
          wordWrap: lineWrapping ? "on" : "off",
          minimap: {
            enabled: minimap,
          },
          lineNumbers,
          suggestOnTriggerCharacters: autoSuggestions,
          quickSuggestions: autoSuggestions,
          cursorSmoothCaretAnimation,
          cursorStyle: cursorStyle || "line",
        });

        // The options above set the indent for later models only.
        monacoInstanceRef.current.getModel()?.updateOptions({ indentSize, tabSize: indentSize });

        if (templateCode) {
          monacoInstanceRef.current.setValue(templateCode);
        }
        void applyEditorFontFamily(fontFamily);
      }

      if (!monacoInstanceRef.current) {
        return;
      }

      const vimEditor = monacoInstanceRef.current as IVimEditor;
      vimEditor.vimStatusRef = vimStatusRef;

      if (editorSettings.keyBinding == "vim") {
        vimEditor.vimMode = initVimMode(monacoInstanceRef.current, vimStatusRef.current);
      }

      onEditorReady?.();
    };

    loadThemes();

    return () => {
      if (monacoInstanceRef.current) {
        monacoInstanceRef.current.dispose();
        monacoInstanceRef.current = null;
      }
    };
  }, []);

  return (
    <div className={`flex flex-col h-full w-full`}>
      <div className="h-full w-full z-0" ref={editorRef} style={editorStyle}></div>
      <div ref={vimStatusRef} />
    </div>
  );
};

export default CodeEditor;
