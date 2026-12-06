import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'server',
  compressHTML: true,
  adapter: cloudflare(),
  security: { checkOrigin: true },
  vite: {
    plugins: [tailwindcss()],
    // Never inline scripts: the Content-Security-Policy allows script-src 'self' only.
    build: { assetsInlineLimit: 0 },
  },
});
