// 构建脚本（替代 vite.config.ts 的配置加载）：
// 在当前受限环境中 esbuild 无法启动子进程来打包 vite.config.ts，
// 因此这里用纯 Node 生成一份等价配置，并调用 Vite 的 JS API。
// 用法：node scripts/build.mjs [--base=/repo/] [--outDir=dist]
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const args = process.argv.slice(2);
const getArg = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : undefined;
};
const base = getArg('base') ?? process.env.VITE_BASE ?? './';
const outDir = getArg('outDir') ?? 'dist';

await build({
  configFile: false,
  root: process.cwd(),
  base,
  plugins: [react()],
  build: {
    target: 'es2020',
    outDir,
    assetsDir: 'assets',
    sourcemap: false,
  },
});
console.log(`built to ${outDir} with base ${base}`);
