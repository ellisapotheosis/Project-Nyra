module.exports = {
  // TypeScript 7 emits CommonJS via tsc; ts-jest expects the TS 5 compiler API.
  testEnvironment: 'node',
  roots: ['<rootDir>/.test-build/tests', '<rootDir>/.test-build/src'],
  testMatch: ['**/__tests__/**/*.js', '**/?(*.)+(spec|test).js'],
  collectCoverageFrom: [
    '.test-build/src/**/*.js',
    '!.test-build/src/types/**',
    '!.test-build/src/server.js',
  ],
  coverageThreshold: {
    global: {
      branches: 90,
      functions: 90,
      lines: 90,
      statements: 90,
    },
  },
  coverageDirectory: 'coverage',
  verbose: true,
  setupFilesAfterEnv: ['<rootDir>/.test-build/tests/setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/.test-build/src/$1',
  },
};
