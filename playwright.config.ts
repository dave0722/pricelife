import { defineConfig, devices } from '@playwright/test';
const PORT = Number(process.env.E2E_PORT || 8091);
export default defineConfig({
  testDir: './qa/e2e',
  // never against live: throws if dist-e2e references the live Supabase project (qa/e2e-guard.ts, src/showdown/config.ts)
  globalSetup: './qa/e2e-guard.ts',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: Number(process.env.E2E_WORKERS || 3),
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'qa/results/e2e-results.json' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    launchOptions: { executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
    trace: 'off',
  },
  projects: [
    { name: 'phone-390', use: {} },
    // Mobile emulation of the web build: real device profiles (touch, UA, DPR, viewport).
    { name: 'pixel-7', testMatch: /(daily|core|web-smoke|prod|nav|timer|road-back)\.spec\.ts/, use: { ...devices['Pixel 7'], launchOptions: { executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } } },
    { name: 'iphone-14', testMatch: /(daily|core|web-smoke|prod|nav|timer|road-back)\.spec\.ts/, use: { ...devices['iPhone 14'], launchOptions: {} } },
    // Small Android phone (360x640 @2) and a tablet (Galaxy Tab S4 profile, 712x1138): the core flows must fit and work.
    { name: 'android-small', testMatch: /(daily|core|prod|web-smoke|nav|timer)\.spec\.ts/, use: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent } },
    { name: 'tablet', testMatch: /(daily|core|prod|web-smoke|nav|timer)\.spec\.ts/, use: { ...devices['Galaxy Tab S4'], launchOptions: { executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } } },
    // Desktop browser window (David asked for desktop coverage of the question clock).
    { name: 'desktop', testMatch: /timer\.spec\.ts/, use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: { command: `node qa/serve.mjs dist-e2e ${PORT}`, port: PORT, reuseExistingServer: true },
});
