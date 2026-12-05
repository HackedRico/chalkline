import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  use: { baseURL: 'http://localhost:5173' },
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
