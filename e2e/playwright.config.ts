import { defineConfig } from '@playwright/test'

const SOFTWARE_WEBGL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

export default defineConfig({
  testDir: '.',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: 'http://localhost:5173',
    launchOptions: { args: SOFTWARE_WEBGL },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'rm -f e2e.db && uv run fastapi dev app/main.py',
      cwd: '../api',
      env: {
        DATABASE_URL: 'sqlite:///./e2e.db',
        BUILDINGS_REPLAY_DIR: 'app/buildings/fixtures',
      },
      url: 'http://localhost:8000/docs',
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev',
      cwd: '../web',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
    },
  ],
})
