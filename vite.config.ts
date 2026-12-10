import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type ProxyOptions} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'notification.wav',
        ],
        manifest: {
          id: '/',
          name: 'Huduma Hub',
          short_name: 'Huduma Hub',
          description:
            'Real-time citizen service rooms and private Huduma Centre department channels with offline-first support.',
          theme_color: '#FFFFFF',
          background_color: '#FFFFFF',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2,wav}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      ...(() => {
        const proxyTarget = (
          process.env.RUST_SERVER_URL ||
          process.env.API_PROXY_TARGET ||
          ''
        ).trim();
        if (!proxyTarget) return {};
        const isLocalProxy = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(
          proxyTarget,
        );
        const proxy: Record<string, ProxyOptions> = {
          '/api': {
            target: proxyTarget,
            changeOrigin: !isLocalProxy,
            xfwd: true,
            configure: (proxyServer) => {
              proxyServer.on('proxyReq', (proxyReq, req) => {
                const hostHeader = req.headers.host;
                if (hostHeader && !proxyReq.getHeader('x-forwarded-host')) {
                  proxyReq.setHeader('x-forwarded-host', hostHeader);
                }
              });
            },
          },
          '/ws': {
            target: proxyTarget,
            ws: true,
            changeOrigin: !isLocalProxy,
            xfwd: true,
            configure: (proxyServer) => {
              proxyServer.on('proxyReqWs', (proxyReq, req) => {
                const hostHeader = req.headers.host;
                if (hostHeader && !proxyReq.getHeader('x-forwarded-host')) {
                  proxyReq.setHeader('x-forwarded-host', hostHeader);
                }
              });
            },
          },
        };
        return {proxy};
      })(),
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
