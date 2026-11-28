module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/unit'],
  // image requires (e.g. src/showdown/catalog.ts art) resolve to a stub string in tests
  moduleNameMapper: { '\\.(png|webp|jpe?g)$': '<rootDir>/tests/assetStub.js' },
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: { module: 'commonjs', esModuleInterop: true, resolveJsonModule: true, strict: true, target: 'es2020', types: ['jest', 'node'], isolatedModules: true, rootDir: '.' } }] },
};
