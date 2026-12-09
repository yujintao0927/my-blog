import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => {
  const { ADMIN_API_ORIGIN } = loadEnv(mode, process.cwd(), 'ADMIN_');
  return {
    base: './',
    server: {
      fs: { allow: [process.cwd(), resolve('../assets')] },
      proxy: ADMIN_API_ORIGIN ? { '/api/v1': { target: ADMIN_API_ORIGIN, changeOrigin: true } } : undefined
    }
  };
});
