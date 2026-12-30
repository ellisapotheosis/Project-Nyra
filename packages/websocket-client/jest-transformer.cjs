const ts = require("typescript");

module.exports = {
  process(source, filename) {
    const { outputText, sourceMapText } = ts.transpileModule(source, {
      fileName: filename,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        sourceMap: true,
        inlineSources: true,
        jsx: ts.JsxEmit.React,
      },
    });
    return { code: outputText, map: sourceMapText };
  },
};
