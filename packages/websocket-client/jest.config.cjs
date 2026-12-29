module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/**/*.test.cjs"],
  moduleFileExtensions: ["js", "cjs", "ts", "tsx", "json", "node"],
  transform: { "^.+\\.tsx?$": "<rootDir>/jest-transformer.cjs" },
};
