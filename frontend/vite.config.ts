import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.tsx'],
    // Running all 18 files' worth of jsdom environments at once (one per
    // CPU core by default, 18 on this machine) intermittently made a
    // different file time out each run under load. Tried raising
    // testTimeout first, but that pads over the real cause; capping
    // concurrency instead fixed it at the original default 5000ms timeout,
    // confirmed clean across 4 consecutive full-suite runs (see
    // docs/architecture/08-decision-log.md). Kept as the honest fix.
    maxWorkers: 2,
  },
})
