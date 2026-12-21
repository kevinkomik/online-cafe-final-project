import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const shimUrl = pathToFileURL(require.resolve('./esbuild-shim.mjs')).href

/**
 * Node ESM resolve hook: Vite imports the `esbuild` package internally and
 * expects a child-process service. This build environment cannot spawn child
 * processes, so those imports are redirected to a pure-JavaScript,
 * in-process implementation with the same API surface for the operations Vite
 * needs during a production build (JSX transform + define replacement).
 */
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'esbuild') {
    return { url: shimUrl, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}
