import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api/ai-convert': {
        target: 'https://router.bynara.id/v1/chat/completions',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/ai-convert/, '')
      }
    }
  },
  test: {
    // Most tests are plain functions and run in Node. A test file opts into another environment with a
    // docblock on its first line: `// @vitest-environment edge-runtime` for Convex backend tests, and
    // `// @vitest-environment jsdom` for React tests.
    // convex-test must be bundled with Vitest's transform, or its import.meta.glob handling breaks.
    server: { deps: { inline: ['convex-test'] } },
  },
})
