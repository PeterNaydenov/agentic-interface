// Build-time packaging of the reviewed agent knowledge. No AI service runs here.
// - virtual:daybook-agent: manifest, detail files and index revision for the lazy runtime.
// - /.well-known/agentic-interface.json: the public index, served in dev and
//   preview and emitted by the build.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve as resolvePath } from 'node:path'
import { publicIndex, resolve } from '../agent/project.js'

const WELL_KNOWN = '/.well-known/agentic-interface.json'
const VIRTUAL = 'virtual:daybook-agent'

export function loadKnowledge(dir) {
  const read = (file) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const manifest = read('manifest.json')
  const files = {}
  for (const { file } of manifest.entries) if (file) files[file] = read(file)
  const index = publicIndex(manifest, resolve(manifest, files))
  // Content revision of the projection, excluding the revision itself.
  index.revision = createHash('sha256').update(JSON.stringify(index)).digest('hex')
  return { manifest, files, index }
}

function serveIndex(res, req, body, revision) {
  const etag = '"' + revision + '"'
  res.setHeader('ETag', etag)
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.headers['if-none-match'] === etag) {
    res.statusCode = 304
    return res.end()
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(req.method === 'HEAD' ? undefined : body)
}

export function agentKnowledge({ dir, onRevision }) {
  let outDir
  let current
  const refresh = () => {
    current = loadKnowledge(dir)
    onRevision?.(current.index.revision)
    return current
  }
  return {
    name: 'daybook-agent-knowledge',
    configResolved(config) {
      outDir = resolvePath(config.root, config.build.outDir)
    },
    resolveId(id) {
      if (id === VIRTUAL) return '\0' + VIRTUAL
    },
    load(id) {
      if (id !== '\0' + VIRTUAL) return
      for (const file of ['manifest.json', ...Object.keys(refresh().files)]) this.addWatchFile(join(dir, file))
      const { manifest, files, index } = current
      return 'export const manifest = ' + JSON.stringify(manifest) +
        '\nexport const files = ' + JSON.stringify(files) +
        '\nexport const revision = ' + JSON.stringify(index.revision)
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: WELL_KNOWN.slice(1), source: JSON.stringify(refresh().index) })
    },
    configureServer(server) {
      refresh()
      server.watcher.add(dir)
      server.watcher.on('change', (file) => file.startsWith(dir) && refresh())
      server.middlewares.use(WELL_KNOWN, (req, res, next) => {
        if (!['GET', 'HEAD'].includes(req.method) || (req.url !== '/' && req.url !== '')) return next()
        const { index } = refresh()
        serveIndex(res, req, JSON.stringify(index), index.revision)
      })
    },
    configurePreviewServer(server) {
      // Serve the emitted file itself, so preview proves what the build ships.
      const file = join(outDir, WELL_KNOWN)
      server.middlewares.use(WELL_KNOWN, (req, res, next) => {
        if (!['GET', 'HEAD'].includes(req.method) || !existsSync(file)) return next()
        const body = readFileSync(file, 'utf8')
        const revision = JSON.parse(body).revision
        onRevision?.(revision)
        serveIndex(res, req, body, revision)
      })
      if (existsSync(file)) onRevision?.(JSON.parse(readFileSync(file, 'utf8')).revision)
    }
  }
}
