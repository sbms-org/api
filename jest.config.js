/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',

  // Find tests in both src/ and tests/ directories
  testMatch: [
    '<rootDir>/src/**/*.test.ts',
    '<rootDir>/src/**/*.spec.ts',
    '<rootDir>/tests/**/*.test.ts',
    '<rootDir>/tests/**/*.spec.ts',
  ],

  // Transform TypeScript with ts-jest
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.json',
        diagnostics: {
          // Don't fail the test run on type errors — tsc --noEmit handles that
          warnOnly: true,
        },
      },
    ],
  },

  // Module name mapper for path aliases (extend if tsconfig paths are added)
  moduleNameMapper: {},

  // Collect coverage from source files
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/migrations/**',   // migrations are integration-tested, not unit-tested
    '!src/db/bootstrap-admin.ts',
    '!src/db/privileges.ts',
    '!src/index.ts',
  ],

  coverageThreshold: {
    global: {
      branches:   70,
      functions:  70,
      lines:      70,
      statements: 70,
    },
  },

  // Clear mocks between tests
  clearMocks: true,
  restoreMocks: true,

  // Longer timeout for integration tests that may require DB setup
  testTimeout: 30000,

  // Ignore compiled output
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],

  // Module file extensions
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
};
