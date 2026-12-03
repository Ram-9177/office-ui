import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { apiUrl } from './src/env.ts';

export default defineConfig(({ command, mode }) => {
  // `npm run dev` and the tests are served by Vite itself. Everything else is a build: what ships.
  const devServer = command === 'serve';
  // Read here, a build with no API address stops at once with a sentence, not as a blank page later.
  const api = apiUrl(loadEnv(mode, process.cwd(), 'VITE_'), devServer);

  return {
    plugins: [react(), tailwindcss()],
    define: { __OFFICE_DEV_SERVER__: JSON.stringify(devServer) },
    server: {
      // Under the dev server the web app calls /api on its own address, and Vite passes the call on
      // to office-server. The browser never calls another site, so nothing is opened up for it.
      proxy: {
        '/api': {
          target: api,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['tests/**/*.test.{ts,tsx}'],
      setupFiles: ['tests/setup.ts'],
    },
  };
});
