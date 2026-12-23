/**
 * @fileoverview Lets `node --test` load a module that imports through the `src/...` and `themes/...`
 * aliases of the bundler. Import it before a dynamic import of the module, for example
 * `import "./support/srcAlias.ts";`.
 */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import typescript from "typescript";

const REPOSITORY_URL = new URL("../../", import.meta.url);
const SOURCE_URL_PREFIX = new URL("src/", REPOSITORY_URL).href;
const THEMES_URL_PREFIX = new URL("themes/", REPOSITORY_URL).href;
const BROWSER_STAND_IN_URL =
  "data:text/javascript,export default null; export const initVimMode = () => null;";

registerHooks({
  resolve: (specifier, resolveContext, nextResolve) => {
    if (specifier.startsWith("themes/")) {
      return { url: new URL(specifier, REPOSITORY_URL).href, shortCircuit: true };
    }
    // The editor and its fonts need a browser, and no test here opens one.
    if (specifier.startsWith("monaco-") || specifier.endsWith(".woff2")) {
      return { url: BROWSER_STAND_IN_URL, shortCircuit: true };
    }
    if (specifier.startsWith("src/")) {
      return nextResolve(new URL(`${specifier}.ts`, REPOSITORY_URL).href, resolveContext);
    }
    // A source file names its neighbours without an extension.
    const { parentURL = "" } = resolveContext;
    const isSourceNeighbour = parentURL.startsWith(SOURCE_URL_PREFIX) && specifier.startsWith(".");
    return nextResolve(isSourceNeighbour ? `${specifier}.ts` : specifier, resolveContext);
  },
  load: (url, loadContext, nextLoad) => {
    if (url.startsWith(THEMES_URL_PREFIX)) {
      const source = `export default ${readFileSync(fileURLToPath(url), "utf8")}`;
      return { format: "module", source, shortCircuit: true };
    }
    if (!url.startsWith(SOURCE_URL_PREFIX)) {
      return nextLoad(url, loadContext);
    }
    // The TypeScript compiler drops the imports that only name a type, which Node cannot load.
    const { outputText } = typescript.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: {
        module: typescript.ModuleKind.ESNext,
        target: typescript.ScriptTarget.ES2022,
      },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
