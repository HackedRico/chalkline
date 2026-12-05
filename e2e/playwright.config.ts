import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  use: { baseURL: 'http://localhost:5173' },
  webServer: [
    {
      command: 'uv run fastapi dev app/main.py',
      cwd: '../api',
      env: { DATABASE_URL: 'sqlite:///./e2e.db' },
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
