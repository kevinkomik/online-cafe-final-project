import { transformAsync } from '@babel/core'
import presetReact from '@babel/preset-react'
import presetTypeScript from '@babel/preset-typescript'

/**
 * A small, in-process stand-in for the `esbuild` package, used only by the
 * production build script (see esbuild-loader.mjs). Vite uses esbuild for two
 * things during `vite build` in this project:
 *   - compiling JSX (loader: jsx/tsx),
 *   - replacing configured `define` constants in CommonJS modules.
 * Both are implemented here on top of Babel and a token-aware replacer so the
 * build never has to spawn the esbuild binary (unavailable in this sandbox).
 */

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function replaceDefines(code, define) {
  if (!define || typeof define !== 'object') return code
  let output = code
  // Replace longer keys first ("process.env.NODE_ENV" before "process.env").
  const keys = Object.keys(define).sort((a, b) => b.length - a.length)
  for (const key of keys) {
    const value = define[key]
    if (typeof value !== 'string') continue
    const pattern = new RegExp(`(?<![\\w$.])${escapeRegExp(key)}(?![\\w$])`, 'g')
    output = output.replace(pattern, value)
  }
  return output
}

function emptyMap(sourcefile) {
  return JSON.stringify({
    version: 3,
    sources: sourcefile ? [sourcefile] : [],
    sourcesContent: [],
    names: [],
    mappings: '',
  })
}

export async function transform(input, options = {}) {
  const loader = options.loader ?? 'js'
  const filename = options.sourcefile || options.filename || 'input.js'
  let code = replaceDefines(input, options.define)

  const isTypeScript = loader === 'ts' || loader === 'tsx'
  const isJsx = loader === 'jsx' || loader === 'tsx'
  if (isJsx || isTypeScript) {
    const presets = []
    // TypeScript-синтаксис (`import type`, аннотации) Babel сам не разбирает —
    // без этого пресета сборка падает на первом же .ts/.tsx файле
    if (isTypeScript) {
      presets.push([presetTypeScript, { isTSX: isJsx, allExtensions: true }])
    }
    if (isJsx) {
      presets.push([
        presetReact,
        {
          runtime: 'automatic',
          development: Boolean(options.jsxDev),
          importSource: options.jsxImportSource || 'react',
        },
      ])
    }

    const result = await transformAsync(code, {
      filename,
      babelrc: false,
      configFile: false,
      sourceMaps: true,
      presets,
    })
    code = result?.code ?? code
    return {
      code,
      map: result?.map ? JSON.stringify(result.map) : emptyMap(filename),
      warnings: [],
    }
  }

  return { code, map: emptyMap(filename), warnings: [] }
}

export function transformSync(_input, _options = {}) {
  throw new Error('transformSync is not supported by the in-process esbuild shim')
}

export async function build() {
  throw new Error('esbuild.build() is not available in this build (only transform is supported)')
}

/**
 * Vite's dev-time dependency pre-bundler creates an esbuild context even when
 * there is nothing to bundle. A no-op context object is enough for the reduced
 * dev mode (see scripts/dev.mjs): the server starts and serves the app shell,
 * but dependencies are not pre-bundled.
 */
export async function context(options = {}) {
  const entryPoints = Array.isArray(options.entryPoints) ? options.entryPoints : []
  const outdir = String(options.outdir ?? '').replace(/\\/g, '/')
  const flattenId = (id) =>
    id
      .replace(/[/:]/g, '_')
      .replace(/\./g, '__')
      .replace(/\s*>\s*/g, '___')
      .replace(/#/g, '____')

  const emptyResult = {
    outputFiles: [],
    metafile: { inputs: {}, outputs: {} },
  }

  const fakeOutputs = (entries) => {
    const outputs = {}
    for (const entry of entries) {
      const file = outdir ? `${outdir}/${flattenId(entry)}.js` : `${flattenId(entry)}.js`
      outputs[file] = { imports: [], exports: [], entryPoint: entry, inputs: {} }
      outputs[`${file}.map`] = { imports: [], exports: [], inputs: {} }
    }
    return { outputFiles: [], metafile: { inputs: {}, outputs } }
  }

  return {
    rebuild: async () => {
      const result = fakeOutputs(entryPoints)
      return result ?? emptyResult
    },
    cancel: () => Promise.resolve(),
    dispose: () => Promise.resolve(),
    watch: () => Promise.resolve(),
    onEnd: () => {},
  }
}

export async function formatMessages(messages = []) {
  return messages.map((message) => `error: ${message.text ?? message}`)
}

export async function analyzeMetafile() {
  return ''
}

export async function initialize() {
  return undefined
}

export function stop() {
  return Promise.resolve()
}

export const version = '0.25.12-shim'

const esbuildShim = {
  transform,
  transformSync,
  build,
  context,
  formatMessages,
  analyzeMetafile,
  initialize,
  stop,
  version,
}

export default esbuildShim
