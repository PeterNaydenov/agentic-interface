import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createDaybook } from './server/store.js'
import { todoApi } from './server/api.js'
import { createBridge } from './server/agent-bridge.js'
import { agentKnowledge } from './server/agent-index.js'

const root = fileURLToPath(new URL('.', import.meta.url))
const port = 5174 // Another app uses 5173.

// The knowledge revision this server publishes. Approved tabs must match it.
let revision
const bridge = createBridge({ revision: () => revision })

// The same local JSON backend as the Morph version, mounted in dev and preview.
// The optional agent bridge shares its event stream for approval requests.
function backend(server) {
  const file = process.env.TODO_DATA || root + '.data/list.json'
  server.middlewares.use('/api/todos', todoApi(createDaybook(file), bridge))
  server.middlewares.use('/api/agent', bridge.middleware)
  if (server.httpServer) bridge.start(server.httpServer)
}

export default defineConfig({
  root,
  build: { assetsInlineLimit: 0 },
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.data/**', 'evidence.json', 'tests/**'] },
    host: '127.0.0.1',
    port,
    strictPort: true,
    cors: false
  },
  preview: { host: '127.0.0.1', port, strictPort: true, cors: false },
  plugins: [
    react(),
    agentKnowledge({ dir: root + 'agent', onRevision: (value) => { revision = value } }),
    { name: 'local-todos', configureServer: backend, configurePreviewServer: backend }
  ]
})
