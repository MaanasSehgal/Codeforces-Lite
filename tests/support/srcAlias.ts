/**
 * @fileoverview Lets `node --test` load a module that imports through the `src/...` alias of the
 * bundler. Import it before a dynamic import of the module, for example
 * `import "./support/srcAlias.ts";`.
 */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import typescript from "typescript";

const REPOSITORY_URL = new URL("../../", import.meta.url);
const SOURCE_URL_PREFIX = new URL("src/", REPOSITORY_URL).href;

registerHooks({
  resolve: (specifier, resolveContext, nextResolve) =>
    specifier.startsWith("src/")
      ? nextResolve(new URL(`${specifier}.ts`, REPOSITORY_URL).href, resolveContext)
      : nextResolve(specifier, resolveContext),
  load: (url, loadContext, nextLoad) => {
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
