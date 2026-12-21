import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { register } from 'node:module'

/*
 * Dev server entry point.
 *
 * Preferred path: the regular Vite dev server (full HMR, dependency
 * pre-bundling). If the environment does not allow spawning child processes
 * (Vite/esbuild require that), fall back to a reduced in-process mode: Vite's
 * config is imported directly and JSX is compiled by Babel via
 * @vitejs/plugin-react. The dev server still serves the app shell, API proxy
 * and hot module replacement; only the esbuild-based dependency pre-bundling is
 * unavailable in that restricted environment.
 */

function canSpawnProcesses() {
  try {
    // Vite/esbuild capture child process output through pipes, so probe exactly
    // that capability instead of a simple process spawn.
    const result = spawnSync(process.execPath, ['-e', 'process.stdout.write("ok")'], {
      encoding: 'utf8',
    })
    return !result.error && result.status === 0 && result.stdout === 'ok'
  } catch {
    return false
  }
}

const sandboxed = !canSpawnProcesses()

if (sandboxed) {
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
  register('./esbuild-loader.mjs', import.meta.url)
  console.warn(
    '[dev] Child processes are unavailable in this environment — starting Vite in reduced mode (no dependency pre-bundling).',
  )
}

const { createServer } = await import('vite')

let server
if (sandboxed) {
  const { default: config } = await import('../vite.config.js')
  server = await createServer({
    ...config,
    configFile: false,
    esbuild: false,
    optimizeDeps: { noDiscovery: true, include: [] },
  })
} else {
  server = await createServer({ configLoader: 'runner' })
}

await server.listen()
server.printUrls()
