module.exports = {
  setupFiles: ["<rootDir>/jest-watch-guard.cjs"],
  testEnvironment: "node",
  // Tests currently exercise compiled TypeScript through JavaScript.
  // Discover TS tests too instead of silently skipping future unsupported tests.
  testMatch: ["<rootDir>/tests/**/*.test.[jt]s", "<rootDir>/tests/**/*.test.[jt]sx"],
  watchPathIgnorePatterns: ["<rootDir>/dist/", "<rootDir>/\\.auth-test-dist/"],
  testPathIgnorePatterns: ["/node_modules/", "/dist/", "/\\.auth-test-dist/"],
};
