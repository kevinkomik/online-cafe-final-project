import { setupServer } from 'msw/node'
import { handlers } from './handlers'

/**
 * Общий MSW-сервер для всех тестов. Жизненным циклом управляет
 * src/test/setup.js: listen() до тестов, resetHandlers() после каждого теста,
 * close() в самом конце.
 *
 * onUnhandledRequest: 'error' — незамоканный запрос валит тест, а не тихо
 * уходит в сеть.
 */
export const server = setupServer(...handlers)
