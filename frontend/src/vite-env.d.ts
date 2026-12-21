/// <reference types="vite/client" />

/**
 * Переменные окружения, которые реально читает фронтенд.
 * Объявлены явно, чтобы `import.meta.env` не тянул за собой `any` из
 * стандартного index-signature определения Vite.
 */
interface ImportMetaEnv {
  /** Адрес API, если фронтенд открыт не с того хоста, что бэкенд. */
  readonly VITE_API_URL?: string
  readonly VITE_PROXY_TARGET?: string
  readonly VITE_DEV_HOST?: string
  readonly VITE_USE_POLLING?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
