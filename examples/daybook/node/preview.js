// Optional companion UI for the same running application and store.
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { cacheKnowledgeAssets, todoApi } from '../server.js'
import { attachBridge, fileRevision } from '../bridge.js'

export function startPreview(app) {
  return preview({
    configFile: false,
    root: fileURLToPath(new URL('../', import.meta.url)),
    logLevel: 'silent',
    preview: { host: '127.0.0.1', port: 0, cors: false },
    plugins: [{
      name: 'daybook',
      configurePreviewServer(server) {
        cacheKnowledgeAssets(server)
        const index = fileURLToPath(new URL('../dist/.well-known/agentic-interface.json', import.meta.url))
        const bridge = process.getuid
          ? attachBridge(server.httpServer, { revision: fileRevision(index) })
          : undefined
        if (bridge) server.middlewares.use(bridge.middleware)
        server.middlewares.use('/api/todos', todoApi(app, bridge))
      }
    }]
  })
}
