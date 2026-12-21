/// <reference types="vite/client" />

/**
 * Переменные окружения, которые реально читает фронтенд.
 * Объявлены явно, чтобы `import.meta.env` не тянул за собой `any` из
 * стандартного index-signature определения Vite.
 */
interface ImportMetaEnv {
  readonly VITE_PROXY_TARGET?: string
  readonly VITE_DEV_HOST?: string
  readonly VITE_USE_POLLING?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
