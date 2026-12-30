// Never load compiled test subjects after a failed watch compilation.
if (process.env.NYRA_AUTH_WATCH_COMPILE_FAILED === "1") {
  throw new Error("Auth TypeScript compilation failed; fix the compiler errors before running tests.");
}
