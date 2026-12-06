import { defineConfig } from '@playwright/test'

const SOFTWARE_WEBGL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const API_URL = 'http://localhost:8010'
const WEB_URL = 'http://localhost:5183'

export default defineConfig({
  testDir: '.',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: WEB_URL,
    launchOptions: { args: SOFTWARE_WEBGL },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'rm -f e2e.db && uv run fastapi dev app/main.py --port 8010',
      cwd: '../api',
      env: {
        DATABASE_URL: 'sqlite:///./e2e.db',
        BUILDINGS_REPLAY_DIR: 'app/buildings/fixtures',
      },
      url: `${API_URL}/docs`,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5183 --strictPort --bypass-lock',
      cwd: '../web',
      env: { API_URL },
      url: WEB_URL,
      reuseExistingServer: false,
    },
  ],
})
