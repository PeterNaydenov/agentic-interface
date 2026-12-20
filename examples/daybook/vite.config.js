import { readFileSync } from 'node:fs'
import { publicIndex } from './agent/catalog.js'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import morphPlugin from '@peter.naydenov/vite-plugin-morph'
import pkg from './package.json' with { type: 'json' }
import { createDaybook } from './application.js'
import { cacheKnowledgeAssets, todoApi } from './server.js'
import { attachBridge, fileRevision } from './bridge.js'

const root = fileURLToPath(new URL('.', import.meta.url))
// Build-time output for any static server. Development serves the same
// projection on demand, without running any application command.
const fileName = '.well-known/agentic-interface.json'
function catalog() {
  return publicIndex(JSON.parse(readFileSync(root + 'agent/manifest.json', 'utf8')))
}

const discovery = {
  name: 'public-agent-index',
  async generateBundle() {
    this.emitFile({ type: 'asset', fileName, source: JSON.stringify(await catalog()) })
  },
  configurePreviewServer: cacheKnowledgeAssets,
  configureServer(server) {
    server.middlewares.use('/' + fileName, async (req, res, next) => {
      if (req.method !== 'GET' || req.url !== '/') return next()
      try {
        const index = await catalog()
        const tag = '"' + index.revision + '"'
        res.setHeader('ETag', tag)
        res.setHeader('Cache-Control', 'no-cache')
        if (req.headers['if-none-match'] === tag) return res.writeHead(304).end()
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(index))
      } catch (error) {
        next(error)
      }
    })
  }
}

function connect(server, revision) {
  const bridge = server.httpServer && process.getuid
    ? attachBridge(server.httpServer, { revision })
    : undefined
  if (bridge) server.middlewares.use(bridge.middleware)
  server.middlewares.use('/api/todos', todoApi(createDaybook(process.env.TODO_DATA || root + '.data/list.json'), bridge))
  return bridge
}

// Development publishes the source manifest. A connected tab that loaded
// older knowledge reloads itself and keeps its approved link.
function develop(server) {
  const bridge = connect(server, async () => (await catalog()).revision)
  server.watcher.on('change', (file) => {
    if (/agent[\\/](manifest|create)\.json$/.test(file)) bridge?.refresh()
  })
}

// Preview publishes the built index, which may differ from the source.
function preview(server) {
  const { root: base, build } = server.config
  connect(server, fileRevision(resolve(base, build.outDir, fileName)))
}

export default defineConfig({
  root,
  define: {
    __DAYBOOK_BUILD__: JSON.stringify('daybook-' + pkg.version),
    __DAYBOOK_VERSION__: JSON.stringify(pkg.version)
  },
  optimizeDeps: { include: ['@peter.naydenov/morph'] },
  build: { assetsInlineLimit: 0 },
  server: {
    // The app uses the guide presenter shipped with the repository's skill.
    fs: {
      allow: [root, fileURLToPath(new URL('../../skills/agentic-interface/assets/', import.meta.url))],
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/evidence.json', '**/.data/**']
    },
    host: '127.0.0.1',
    cors: false
  },
  preview: { host: '127.0.0.1', cors: false },
  plugins: [
    discovery,
    // Template indentation would otherwise become text nodes in every row.
    morphPlugin({ production: { removeHandshake: true }, template: { collapseWhitespace: true }, logLevel: 'silent' }),
    { name: 'local-todos', configureServer: develop, configurePreviewServer: preview }
  ]
})
