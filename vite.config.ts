import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 部署到 GitHub Pages 时，可通过 VITE_BASE 指定仓库子路径，例如：
//   VITE_BASE=/shujie/ npm run build
// 也可在 vite build 时使用 `--base=/shujie/`。
export default defineConfig({
  plugins: [react()],
  base: (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITE_BASE || './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
});
