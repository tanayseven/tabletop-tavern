import { svelte } from '@sveltejs/vite-plugin-svelte'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

/**
 * The website's landing page, built into `dist-site/`. `pnpm build:site` then
 * builds the game into `dist-site/play/`, and that whole directory is what
 * deploys to tabletoptavern.tanay.tech.
 *
 * Separate from vite.config.ts so the desktop app and itch.io, which ship
 * `dist/`, never carry the landing page.
 */
export default defineConfig({
  root: 'site',
  // The favicons are shared with the game.
  publicDir: '../public',
  plugins: [svelte()],
  // Absolute, unlike the game's './': this page is only ever served from the
  // domain root.
  base: '/',
  build: {
    outDir: '../dist-site',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      // The landing page, and the privacy policy at /privacy/.
      input: {
        main: resolve(import.meta.dirname, 'site/index.html'),
        privacy: resolve(import.meta.dirname, 'site/privacy/index.html'),
      },
    },
  },
})
