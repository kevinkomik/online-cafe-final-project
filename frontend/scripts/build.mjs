import fs from 'node:fs'
import path from 'node:path'
import { register } from 'node:module'

/*
 * Production build entry point.
 *
 * This environment cannot spawn child processes, while Vite normally uses
 * esbuild (a child process) for JSX compilation, define replacement and config
 * bundling. `esbuild-loader.mjs` redirects Vite's internal `esbuild` imports to
 * an in-process JavaScript shim (Babel for JSX), and the Vite config is imported
 * directly instead of being bundled. Everything else is the standard Vite 6
 * pipeline, producing `dist/` that Django serves.
 */

// Vite on Windows probes network drives via `net use` on the first realpath
// call. Child processes are unavailable here, so take Vite's built-in EISDIR
// fallback branch instead (the network-drive map is not needed locally).
const realpathNative = fs.realpathSync.native
let probePatched = false
function patchedRealpathNative(target, ...rest) {
  if (!probePatched && path.resolve(String(target)) === path.resolve(process.cwd())) {
    probePatched = true
    throw new Error('EISDIR: illegal operation on a directory, realpath')
  }
  return realpathNative.call(fs.realpathSync, target, ...rest)
}
patchedRealpathNative.native = patchedRealpathNative
fs.realpathSync.native = patchedRealpathNative

// Заглушка esbuild нужна только там, где нельзя запускать дочерние процессы
// (ограниченная среда разработки). В CI и в обычном окружении esbuild работает
// сам, поэтому сборка идёт штатным путём: USE_REAL_ESBUILD=1.
const useRealEsbuild = process.env.USE_REAL_ESBUILD === '1'

if (!useRealEsbuild) {
  register('./esbuild-loader.mjs', import.meta.url)
}

const { build } = await import('vite')
// Node 22.18+/23.6+ исполняет .ts напрямую (type stripping), поэтому конфиг
// импортируется как есть — без промежуточной транспиляции.
const { default: config } = await import('../vite.config.ts')

try {
  await build({ ...config, configFile: false })
  console.log('\n✓ Сборка завершена — файлы в frontend/dist/')
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
