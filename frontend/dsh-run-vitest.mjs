/**
 * ВРЕМЕННЫЙ загрузчик тестов для запуска на хосте внутри песочницы DSH.
 * В репозиторий не входит, удаляется после прогона.
 *
 * Почему так: песочница DSH запрещает именованные каналы, поэтому
 * 1) Vite не может выполнить `net use` (windowsSafeRealPathSync) — spawn кидает
 *    EPERM синхронно; подменяем exec/spawn на мягкую ошибку;
 * 2) esbuild не может поднять свой сервис — поэтому esbuild выключен, а типы
 *    срезает Babel (чистый JS, ничего не порождает);
 * 3) пул воркеров — threads: fork использует IPC-канал (тоже именованный канал).
 * Ни один из этих обходов не меняет проверяемый код.
 */
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'

const require = createRequire(import.meta.url)
const cp = require('node:child_process')

const originalExec = cp.exec
cp.exec = function patchedExec(command, ...rest) {
  try {
    return originalExec.call(cp, command, ...rest)
  } catch (error) {
    const callback = rest.find((arg) => typeof arg === 'function')
    if (typeof callback === 'function') process.nextTick(() => callback(error, '', ''))
    return new EventEmitter()
  }
}

const originalSpawn = cp.spawn
cp.spawn = function patchedSpawn(...args) {
  try {
    return originalSpawn.apply(cp, args)
  } catch (error) {
    const child = new EventEmitter()
    child.kill = () => {}
    child.stdin = child.stdout = child.stderr = null
    process.nextTick(() => child.emit('error', error))
    return child
  }
}

const babel = await import('@babel/core')
const { default: react } = await import('@vitejs/plugin-react')
console.log('STAGE imports ok')
process.on('unhandledRejection', (reason) => console.error('UNHANDLED_REJECTION', reason))
process.on('uncaughtException', (error) => console.error('UNCAUGHT_EXCEPTION', error))
process.on('exit', (code) => console.error('PROCESS_EXIT', code))
const originalExit = process.exit.bind(process)
process.exit = (code) => {
  console.error('PROCESS_EXIT_CALLED', code, new Error('exit trace').stack)
  return originalExit(code)
}

const tsStrip = {
  name: 'sandbox-ts-strip',
  enforce: 'pre',
  async transform(code, id) {
    const file = id.split('?')[0]
    if (!/\.[cm]?tsx?$/.test(file)) return null
    if (file.includes('/node_modules/') || file.includes('\\node_modules\\')) return null
    const result = await babel.transformAsync(code, {
      filename: file,
      babelrc: false,
      configFile: false,
      sourceMaps: true,
      presets: [
        [
          '@babel/preset-typescript',
          { isTSX: file.endsWith('.tsx'), allExtensions: true, allowDeclareFields: true },
        ],
      ],
    })
    if (!result?.code) return null
    return { code: result.code, map: result.map ?? null }
  },
}

const { startVitest } = await import('vitest/node')

const vitest = await startVitest(
  'test',
  [],
  {
    config: false,
    root: process.cwd(),
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['node_modules/**', 'dist/**', 'e2e/**'],
    restoreMocks: true,
    clearMocks: true,
    pool: 'threads',
    reporters: ['dot'],
    environmentOptions: { jsdom: { url: 'http://localhost:5173/' } },
  },
  { esbuild: false, plugins: [tsStrip, react()] },
).catch((error) => {
  console.error('START_VITEST_FAILED', error)
  return null
})

if (!vitest) {
  process.exit(1)
}
console.log('include =', JSON.stringify(vitest.config.include))
console.log('files =', vitest.state.getFiles().length)
console.log('failed =', vitest.state.getCountOfFailedTests())
console.log('errors =', vitest.state.getUnhandledErrors().length)
await vitest.close()
process.exit(vitest.state.getCountOfFailedTests() > 0 ? 1 : 0)
