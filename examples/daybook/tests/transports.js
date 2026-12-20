// Optional development benchmark. External SDKs live in a separate temporary
// directory. Every client owns a child with the same private stdin/stdout pipes.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createDaybook } from '../application.js'

const sdk = process.env.BENCH_SDK && createRequire(resolve(process.env.BENCH_SDK, 'package.json'))
const load = (name) => import(sdk.resolve(name))
const weekly = 'todos.countDueThisWeek'
const complete = 'todos.setCompletedMany'
const count = ['read', weekly, {}]

function lines(input, output) {
  const reader = createInterface({ input, crlfDelay: Infinity })[Symbol.asyncIterator]()
  return {
    send(message) {
      output.write(message + '\n')
    },
    async receive() {
      const { value, done } = await reader.next()
      if (done) throw Error('Pipe closed')
      return value
    }
  }
}

async function worker(kind) {
  const app = createDaybook(process.env.TODO_DATA)
  if (kind === 'builder') {
    // Compare dispatchers over the very same pipe, without nesting sessions.
    const { serve } = await import('../node/main.js')
    const { weekly: countDue } = await import('../agent/weekly.js')
    const { createActions, defineAction } = await load('@agent-native/actions')
    const { z } = await load('zod')
    const actions = createActions({ actions: {
      [weekly]: defineAction({ description: 'Count open tasks due this week',
        schema: z.strictObject({}), run: () => countDue(app.items()) }),
      [complete]: defineAction({ description: 'Set completion for saved IDs',
        schema: z.strictObject({ ids: z.array(z.string().regex(/\S/)).min(1).max(100), completed: z.boolean() }),
        run: (input) => {
          const requestId = crypto.randomUUID()
          app.execute('setCompletedMany', input)
          const byId = new Map(app.items().map((row) => [row.id, row]))
          const verified = input.ids.every((id) => byId.get(id)?.completed === input.completed)
          return { requestId, id: complete, mode: 'direct', status: verified ? 'succeeded' : 'unknown',
            result: input, evidence: { saved: true, verified } }
        } })
    } })
    const call = (name, args) => actions.call(name, args)
    return serve({ read: call, run: call, close() {} }, process.stdin, process.stdout)
  }
  const session = await app.provideAgent({ write: true })
  const dispatch = (name, args) => name === weekly
    ? session.read(weekly, args) : session.run(name, args, 'direct')
  if (kind === 'capnweb') {
    const { RpcSession, RpcTarget } = await load('capnweb')
    class Tools extends RpcTarget {
      async invoke(name, args) { return dispatch(name, args) }
    }
    new RpcSession(lines(process.stdin, process.stdout), new Tools())
  } else {
    const { Server } = await load('@modelcontextprotocol/sdk/server/index.js')
    const { StdioServerTransport } = await load('@modelcontextprotocol/sdk/server/stdio.js')
    const { ListToolsRequestSchema, CallToolRequestSchema } = await load('@modelcontextprotocol/sdk/types.js')
    const server = new Server({ name: 'daybook-bench', version: '0.1.0' }, { capabilities: { tools: {} } })
    const tools = (await session.describe([weekly, complete])).map(({ id, input, summary }) =>
      ({ name: id, inputSchema: input, description: summary }))
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }))
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => ({
      content: [{ type: 'text', text: JSON.stringify(await dispatch(params.name, params.arguments)) }]
    }))
    await server.connect(new StdioServerTransport())
  }
}

async function client(kind, file, cleanup) {
  const env = { TODO_DATA: file, BENCH_SDK: process.env.BENCH_SDK }
  const args = [import.meta.filename, '--worker', kind]
  if (kind === 'mcp') {
    const { Client } = await load('@modelcontextprotocol/sdk/client/index.js')
    const { StdioClientTransport } = await load('@modelcontextprotocol/sdk/client/stdio.js')
    const client = new Client({ name: 'bench', version: '0.1.0' })
    cleanup.push(() => client.close())
    await client.connect(new StdioClientTransport({ command: process.execPath, args, env }))
    assert.equal((await client.listTools()).tools.length, 2)
    return async ([, name, input]) => {
      const reply = await client.callTool({ name, arguments: input })
      return JSON.parse(reply.content[0].text)
    }
  }
  const child = spawn(process.execPath, kind !== 'stdio' ? args :
    [resolve('node/main.js'), '--write'], { env, stdio: ['pipe', 'pipe', 'inherit'] })
  cleanup.push(async () => {
    if (child.exitCode !== null) return
    const exit = once(child, 'exit')
    child.stdin.end()
    await exit
  })
  const pipe = lines(child.stdout, child.stdin)
  if (kind === 'capnweb') {
    const { RpcSession } = await load('capnweb')
    const tools = new RpcSession(pipe).getRemoteMain()
    return async ([, name, input]) => await tools.invoke(name, input)
  }
  return async (args) => {
    pipe.send(JSON.stringify(args))
    return JSON.parse(await pipe.receive())
  }
}

function stats(samples) {
  const sorted = samples.toSorted((a, b) => a - b)
  const n = samples.length
  return { trials: n, medianMs: (sorted[n / 2 - 1] + sorted[n / 2]) / 2,
    p95Ms: sorted[Math.ceil(n * 0.95) - 1] }
}

async function compare() {
  const dir = mkdtempSync(resolve(tmpdir(), 'daybook-bench-'))
  const cleanup = []
  try {
    const seed = resolve(dir, 'seed.json')
    const fixture = createDaybook(seed)
    const ids = fixture.items().slice(0, 3).map((row) => row.id)
    const expected = await (await fixture.provideAgent()).read(weekly)
    const paths = []
    for (const kind of sdk ? ['stdio', 'builder', 'mcp', 'capnweb'] : ['stdio']) {
      const file = resolve(dir, kind + '.json')
      copyFileSync(seed, file)
      const start = performance.now()
      const invoke = await client(kind, file, cleanup)
      assert.deepEqual(await invoke(count), expected)
      paths.push({ kind, file, invoke, setupMs: performance.now() - start, reads: [], writes: [] })
    }
    for (const writing of [false, true]) {
      for (let i = 0; i < 132; i++) {
        const completed = i % 2 === 0
        const args = writing ? ['run', complete, { ids, completed }, 'direct'] : count
        for (const path of paths) {
          const start = performance.now()
          const value = await path.invoke(args)
          const elapsed = performance.now() - start
          if (writing) {
            assert.equal(value.status, 'succeeded')
            assert(value.evidence.saved && value.evidence.verified)
            assert.deepEqual(value.result, { ids, completed })
            const actual = JSON.parse(readFileSync(path.file)).items
            const wanted = fixture.items().map((row) => ids.includes(row.id) ? { ...row, completed } : row)
            assert.deepEqual(actual, wanted)
          } else assert.deepEqual(value, expected)
          if (i >= 12) (writing ? path.writes : path.reads).push(elapsed)
        }
        paths.push(paths.shift())
      }
    }
    console.log(JSON.stringify(paths.map(({ kind, setupMs, reads, writes }) =>
      ({ kind, setupMs, read: stats(reads), write: stats(writes) })), null, 2))
  } finally {
    await Promise.all(cleanup.map((close) => close()))
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[2] === '--worker') await worker(process.argv[3])
else await compare()
