import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import vueDevTools from 'vite-plugin-vue-devtools'

// Vite does not put .env files into process.env for this config, so load them here. A variable set
// in the terminal (the root `npm run dev` sets one) wins over the file.
const env = loadEnv('development', fileURLToPath(new URL('./', import.meta.url)), 'API_')

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    vueDevTools(),
  ],
  server: {
    proxy: {
      // /api/posts -> http://localhost:8080/posts (avoids CORS in dev). Set API_PROXY_TARGET to
      // use another server; the root `npm run dev` does, because it runs the API on another port.
      '/api': {
        target: env.API_PROXY_TARGET ?? 'http://localhost:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
