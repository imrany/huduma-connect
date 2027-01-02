import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {legacyCssCompatPlugin} from './vite-plugins/legacyCssCompat';

export default defineConfig({
  plugins: [react(), tailwindcss(), legacyCssCompatPlugin()],
  build: {
    target: ['es2018', 'chrome70', 'safari13', 'firefox78'],
    cssTarget: 'chrome70',
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true as const,
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
