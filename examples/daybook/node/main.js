// The owner controls the child process pipes. No socket or browser by default.
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { createDaybook } from '../application.js'

export async function serve(session, input, output) {
  const lines = createInterface({ input, crlfDelay: Infinity })
  try {
    for await (const line of lines) {
      let value
      try {
        const call = JSON.parse(line)
        if (!Array.isArray(call) || typeof call[0] !== 'string' || !Object.hasOwn(session, call[0]))
          value = { status: 'failed', code: 'unsupported_method' }
        else value = await session[call[0]](...call.slice(1))
      } catch {
        value = { status: 'failed', code: 'invalid' }
      }
      if (!output.write(JSON.stringify(value) + '\n')) await once(output, 'drain')
      if (value.status === 'closed') break
    }
  } finally {
    lines.close()
    await session.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.env.TODO_DATA || fileURLToPath(new URL('.data/list.json', import.meta.url))
  const app = createDaybook(file)
  let web
  if (process.argv.includes('--web')) {
    const { startPreview } = await import('./preview.js')
    web = await startPreview(app)
    console.error('Daybook', web.resolvedUrls.local[0])
  }
  try {
    await serve(await app.provideAgent({ write: process.argv.includes('--write') }), process.stdin, process.stdout)
  } finally {
    await web?.close()
  }
}
