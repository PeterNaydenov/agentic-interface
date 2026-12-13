import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import morphPlugin from '@peter.naydenov/vite-plugin-morph'
import { todoApi } from './server.js'

const root = fileURLToPath(new URL('.', import.meta.url))
function connect(server) {
  server.middlewares.use('/api/todos', todoApi(process.env.TODO_DATA || root + '.data/list.json'))
}

export default defineConfig({
  root,
  server: { host: '127.0.0.1', cors: false },
  preview: { host: '127.0.0.1', cors: false },
  plugins: [
    morphPlugin({ production: { removeHandshake: true }, logLevel: 'silent' }),
    { name: 'local-todos', configureServer: connect, configurePreviewServer: connect }
  ]
})
