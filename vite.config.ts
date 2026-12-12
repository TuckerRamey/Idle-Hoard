import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// base './' keeps every asset path relative, so the same build works on
// GitHub Pages (/Idle-Hoard/), from a file:// folder, and inside a Tauri window.
export default defineConfig(({ mode }) => ({
  base: './',
  // for the desktop app's `npm run desktop`: keep Tauri's output visible, use the port it expects, and don't watch the Rust side
  clearScreen: false,
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  // `npm run build:single` inlines everything into one HTML file (handy for quick previews).
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    // art stays as separate files, so each picture is only fetched when the scene first needs it
    assetsInlineLimit: mode === 'single' ? 100_000_000 : 0,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
}));
