import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  webServer: {
    command:
      'APP_MOCK=1 APP_EVENT_CAPTURE=1 APP_AUTH_MODE=development APP_BIND_ADDR=127.0.0.1 APP_DATA_DIR=$(mktemp -d) APP_PORT=18189 go run .',
    url: 'http://127.0.0.1:18189/healthz',
  },
  use: {
    baseURL: 'http://127.0.0.1:18189',
    browserName: 'chromium',
    launchOptions: {
      executablePath: existsSync('/usr/bin/chromium')
        ? '/usr/bin/chromium'
        : undefined,
    },
  },
})
