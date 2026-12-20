# Repository guide

Technical details for working with this repository: installing the skills,
checking generated resources, running the Daybook example and calling its
session from code. For what Agentic Interface is and how to use it, start
with the [README](README.md).

**0.2.0** · 20 December 2026 · [MIT](LICENSE) · [Changes](CHANGELOG.md) · [Migration guide](MIGRATION.md)

Start with [a URL](#use-an-app-by-url), [a blank project](#start-a-blank-project), [an existing app](#add-to-an-existing-project),
[Daybook in the browser](#try-daybook) or [a Node process](#run-without-a-browser).

## What you get

- A [portable operating skill](skills/use-agentic-interface/SKILL.md) for
  an agent working with a running app. It discovers the app's own tasks by URL.
- A [portable development skill](skills/agentic-interface/SKILL.md) that an AI
  coding agent can follow with any framework. It combines source analysis,
  library skills and observed behavior into knowledge specific to your app.
- A [JSON format](skills/agentic-interface/references/resources.md) for
  models, queries, places, views, operations, guides and technology notes.
  A checker catches broken references and changes to tracked source files.
- [Daybook](examples/daybook), a Todo app that demonstrates the
  [runtime contract](skills/agentic-interface/references/runtime.md) in a browser and [in Node](examples/daybook/node).

## Repository layout

The repository itself has no dependencies. It holds two skills and their
documentation. Each example is a separate project with
its own `package.json`, lockfile, `node_modules` and tests, exactly like an
app that copied the skills.

| Path | Contents | Dependencies |
| --- | --- | --- |
| `skills/agentic-interface` | Creation skill, schema, checker, guide presenter | None. The checker uses `ajv` from the project it checks. |
| `skills/use-agentic-interface` | Operating skill and host scripts | None. Node 24+ built-ins only. |
| [`examples/daybook`](examples/daybook/README.md) | Daybook app, its Node runner (`node/`) and tests (`tests/`) | Its own, in `examples/daybook/package.json` |
| [`examples/daybook-react`](examples/daybook-react/README.md) | The same app in plain React 19, made agent-ready by a fresh agent from the skills alone | Its own |
| [`examples/benchmark`](examples/benchmark/README.md) | Builds both apps and compares size, load, memory, interactions and agent operations | Its own (Playwright) |

The root `package.json` only holds scripts that forward to the examples.

| From the root | Runs |
| --- | --- |
| `npm run setup` | `npm ci` in `examples/daybook` |
| `npm run setup:all` | `npm ci` in all three example projects |
| `npm run dev` | Daybook's development server |
| `npm run build`, `npm run preview` | Check, build and serve Daybook's production build |
| `npm run check` | Validate Daybook's knowledge files and evidence |
| `npm test` | Build Daybook and run its tests |
| `npm run test:react` | Build the React version and run its tests |
| `npm run bench` | Run the benchmark, for example `npm run bench -- --compare results/<run>.json` |

Arguments pass through, for example `npm run dev -- --port 5180` or
`npm run check -- --record`.

There is no required model provider, npm runtime or remote AI service.
Your development agent writes the integration in your project. A different
agent can use it later through a host with permission to call the running app.
Copying the skill alone does not change application behavior.

## Use an app by URL

Install **use-agentic-interface** once in the agent host that operates apps.
A host with HTTP access can discover public knowledge from the URL alone.
To act, the host needs an authorized route such as an existing application
tool, an in-page browser API or the optional local bridge. Localhost must
be reachable from that host. The agent that built the app can be different
from the one operating it.

Any agent host that supports skills can use it. Set `SKILLS` to your host's
skills directory and run these commands from this repository's root. They
skip an existing installation. A host without a skills directory can load
the skill's Markdown instructions directly.

```sh
SKILLS=/path/to/your/agent/skills
mkdir -p "$SKILLS"
test -e "$SKILLS/use-agentic-interface" || cp -R skills/use-agentic-interface "$SKILLS/"
```

Give the agent a URL, then speak in the app's terms. For example, with
[Daybook running](#try-daybook) on the default port, try

> http://localhost:5173/ — Is there an Agentic Interface?

> How many open tasks are due this week?

> Add “Buy coffee”. Then show me how to add “Pack lunch” myself.

The first request prepares public knowledge without pairing a tab or
reading the list. The next request can use an existing authorized tool or
ask for access if necessary. Daybook's browser adapter uses `overview()`
and `describe(id)` for the live contracts. The installed skill contains no
app catalog, credentials or per-site configuration.

### Discover without connecting

Run this from the repository root with the actual Daybook URL. It needs
Node 24 or newer. No browser, tab selection or separate agent server is
required for the lookup.

```sh
node skills/use-agentic-interface/scripts/discover.mjs http://localhost:5173/
```

The optional project convention is a public JSON index at
`/.well-known/agentic-interface.json`. Daybook generates it from its reviewed
manifest on build and serves the same projection during development. Deploy
the dot directory with the site. Other apps can offer just a browser hook,
an authenticated catalog or native host discovery.

A persistent Node host can keep the helper loaded across prompts.

```js
import { discover, cachedIndex } from './skills/use-agentic-interface/scripts/discover.mjs'

const url = 'http://localhost:5173/'
const index = await discover(url) // one public GET, revalidate on a new visit
console.log(index.entries.map(task => task.id))
// On a follow-up with a verified live overview, reuse a matching revision.
const forThisBuild = overview => cachedIndex(url, overview)
```

The helper coalesces simultaneous discoveries. A fresh CLI process can
reuse a public catalog after validating its ETag. With an exact, current
identity, `cachedIndex` skips the network. The app still decides what is
authorized now.

If the host is already in the page, use `await window.provideAgent.discover()`
instead. This warms the page's public manifest for the first action.
An HTTP-only lookup prepares the host and leaves the page untouched.
Ordinary visitors trigger neither route. If a URL and task arrive together
and the host already knows the live method, go straight to it.

If a host doesn't select skills automatically, explicitly request
`use-agentic-interface` or add this instruction to its browser workflow.

> When I give you a web app URL, check for Agentic Interface before scanning
> the UI. Tell me whether you found it, then use the app's own catalog.

### Reuse knowledge across visits

Daybook publishes `appVersion` alongside the app ID, format, build and
content revision. Multiple releases and edits within a release can coexist.
A different origin, including a different localhost port, has a separate cache.

- **Browser.** The stable discovery URL uses HTTP revalidation. Preview
  servers mark the hashed manifest and split guide immutable for 30 days.
  Ordinary pages still load no agent knowledge. Configure the same headers
  on your own static host. Browsers can evict files earlier.
- **Agent host.** The Node helper keeps up to eight entries in memory and
  stores public versions under `$XDG_CACHE_HOME/agentic-interface` or
  `~/.cache/agentic-interface`. Each successful lookup or revalidation
  renews just that version for 30 days. Expired entries are ignored and
  pruned on cache access. Private and no-store responses are excluded.
  Use an empty `AGENTIC_INTERFACE_CACHE_DIR` to disable disk persistence
  or set it to a dedicated private directory.

No task records or permissions belong in the knowledge cache.
See [security and privacy](SECURITY.md#public-knowledge-and-caching).

## Start a blank project

From this repository's root, create a sibling project with a local copy of
the skill. These shell commands assume `../my-app` is a new directory.

```sh
mkdir ../my-app
mkdir -p ../my-app/.agents/skills
cp -R skills/agentic-interface ../my-app/.agents/skills/
cd ../my-app
git init -b main
```

Open the new directory in your coding agent. If the host doesn't discover
`.agents/skills` automatically, point it to the copied `SKILL.md` and let it
read the references beside it. Adapt this prompt to your preferred stack.

> Use .agents/skills/agentic-interface/SKILL.md. Build a small reading list
> with my preferred framework. Start with a working form and a persistent
> save command. Then expose a book model, a query for unread books, and
> books.add in direct and guided modes. Generate the manifest and evidence.
> Keep the runtime and knowledge lazy. Document how to activate it and prove
> that both paths save exactly one book.

For a public app, ask the development agent to generate a public task
index. Keep private details behind the app’s existing authorization.

Check the app with no agent connected. Then use the host instructions the
agent created to discover the model, add a book with the form closed, and
walk through the same task on screen. Review the generated files before
committing them. Daybook's dependencies are specific to that example.

For a headless project, start with the same model, query and save command.
Bind an existing authorized method directly, or request a private session
when a task needs continuity. Test with zero open screens. Add a guided route only for an interactive client.

## Add to an existing project

Start from this repository's root. Set `APP` to the existing project root.
The last line skips the copy if a skill is already present. For an update,
follow the [migration guide](MIGRATION.md).

```sh
APP=/absolute/path/to/your-app
mkdir -p "$APP/.agents/skills"
test -e "$APP/.agents/skills/agentic-interface" || cp -R skills/agentic-interface "$APP/.agents/skills/"
```

Open your app in the coding agent. Run its existing tests to establish a
baseline. Pick one real task, such as saving a customer, and ask the agent
to work through it.

> Use .agents/skills/agentic-interface/SKILL.md to add agent access to the
> existing customer save flow. Trace the form, model, permissions, service
> and tests. Reuse the current save path. Preserve validation, confirmation
> and visible behavior. Expose only verified fields and supported modes.
> Generate the app resources, evidence, optional runtime, host instructions
> and tests. Show what changed and which tasks remain unsupported.

Review the diff for unexpected public fields, duplicated business rules and
new downloads. A feature that requires a visible confirmation can remain
guided-only. Extend coverage one task at a time. Use an existing library's
own skills where useful. A separate React, Vue or other integration skill is
optional.

For an existing service, bind to its current command handlers and identity
checks. Classify each action by scope. Reuse its notification channel so
authorized clients refresh after a commit. Keep drafts and navigation local.

## Check generated resources

The checker ships with the creation skill and has no dependencies of its
own. It uses `ajv@8` and `ajv-formats@3` from the project it checks, so add
them as dev dependencies there. Run it from the project root with Node.js 24+.
Set the paths to the files your agent generated.

```sh
cd "$APP"
npm install --save-dev ajv@8 ajv-formats@3
SKILL=.agents/skills/agentic-interface
node "$SKILL/scripts/check.mjs" agent/manifest.json evidence.json
```

Omit the evidence argument for schema and link checks alone. For a new
evidence record, review the source mappings first, then append `--record`
to write the current hashes. The skill and JSON format can also be used
with other validation tools.

## Try Daybook

The example uses Morph with its Vite extension, Data Pool, Shortcuts and a
local JSON backend. It is a separate project in `examples/daybook`. From the
repository root, run

```sh
npm run setup
npm run dev
```

Open the local URL printed by Vite. Choose **New todo** or press **N**.
Type a title and save. Use **Escape** to cancel. Choose **Completed** to
see finished tasks. The server stores local changes in
`examples/daybook/.data/list.json`. Set `TODO_DATA` to a different file for a
fresh list. Use synthetic data. This local demo has one user and one process
per file. Open the same URL in two tabs and select different filters. Edit
a task in either tab. Both views refresh, each keeping its own filter and
draft. Approving one tab for agent control leaves the other independent.

### Use a single application function

An existing authorized host may only need one task. For example, register
this read with a host that already owns an authorized list. The caller
supplies only the query input. Keep the list and permission checks private.

```js
import { countDueThisWeek } from './examples/daybook/agent/weekly.js'

function weeklyTool(getAuthorizedList) {
  return input => countDueThisWeek(getAuthorizedList(), input)
}
```

The same query runs in the browser and Node examples. This binding needs
no session manager, transport, knowledge loader or runtime dependency.
Use a session when a host needs continuity, such as a guided interaction.

### Run without a browser

From `examples/daybook` with Node 24 or newer, try a read-only session.
The standalone path needs no package installation or server.

```sh
cd examples/daybook
printf '%s\n' '["overview"]' '["read","todos.items",{"filter":"Open"}]' | node node/main.js
```

For changes, launch `node node/main.js --write`. Keep that process
open for follow-ups. Send one JSON array per line and read one response per
line in order. For example, enter these lines one at a time.

```jsonl
["run","todos.create",{"title":"Try Daybook"},"direct"]
["read","todos.items",{"filter":"Open"}]
["close"]
```

The owner grants writes at launch. Closing the pipe ends the session.
The default file is `examples/daybook/node/.data/list.json`, independent of the dev
server. Never point two processes at one file, including via `TODO_DATA`.

To see the **same running application** in multiple tabs, install the example
dependencies, run `npm run build`, then `node node/main.js --write --web`.
Open the loopback URL printed on stderr twice. Keep stdin open. Commands on
the pipe update both views. The browser remains editable even with a read-only
pipe. Browser agent control still needs separate approval. Closing the tabs
leaves the pipe active. Closing the process also stops the companion server.

When embedding, call `await app.provideAgent({ write: true, signal })` on
the existing [application](examples/daybook/application.js). Omit `write` for
read-only access. Revoke with the abort signal or `await session.close()`.
An application session supports direct operations only. Use an approved
instance for a selection, destination screen or walkthrough.

### Keep one tab connected to a local agent

With `npm run dev` or `npm run preview` on macOS or Linux, keep Daybook
visible and give the agent the exact URL. For example, “Connect to
http://127.0.0.1:5173/”. Daybook shows the request in visible tabs. Choose
**Allow connection** once in the intended tab. **Cancel** or Escape leaves it
disconnected. Ordinary visits show no agent controls, and detection-only
requests show no prompt. Once you approve, programs running as your local OS
user can operate this tab. The operating agent needs Node.js 24+ and the same
local temporary directory.
For an older skill installation, update both the instructions and the
`scripts` directory from [the operating skill](skills/use-agentic-interface).

| Ask for | What happens |
| --- | --- |
| “Add Go to training” | The task saves directly. The list updates if the current filter includes it. |
| “Add Steps 1–5 with Go to training after Step 3” | One ordered batch creates all six tasks and returns their IDs. |
| “Finish these” | Highlight task titles in the list first. The agent can use the current selection. |
| “Show me what deleting these would remove” | A read-only preview appears in chat. Nothing is deleted. |
| “Open completed tasks” | The connected tab switches to **Completed**. |
| “Finish Steps 1–3 and show Completed” | One batch saves all three tasks and opens the requested filter. |
| “Show open tasks here” | A read-only list appears in chat. The browser stays put. |
| “Add Buy coffee and show it here” | The agent saves once and renders the new item by ID. |
| “Show me how to add a task” | The agent walks you through the form. |

While connected, **Agent connected** and **Disconnect this tab** appear
beside the title. **Reconnecting…** means
Daybook is restoring the same tab after a temporary outage. It also
reconnects after a reload of the same app build when session storage is
available. A reload starts the page again, so unsaved form input can be lost.
If Daybook changes while the tab is connected, the tab reloads itself and
keeps its connection. With a form open, it keeps your draft and asks you to
reload when ready.

The local connection lasts until you choose **Disconnect this tab**, end
the session, leave Daybook, revoke access or close the tab. To switch tabs,
disconnect first, then ask the agent to connect again and approve in the new
tab. Your agent should wait for you to identify the new tab before continuing.
**Revoke agent access** also ends the separate 30-minute browser API grant.

To try the transport from the repository root, run this while connected.
Use the exact origin in your browser, including its port.

```js
// In a Node REPL
const { call } = await import('./skills/use-agentic-interface/scripts/call.mjs')
const url = 'http://localhost:5173/'
const { tab, entries } = await call(url, null, 'overview')
// Retain this tab ID across turns. A different ID requires a new selection.
await call(url, tab, 'describe', 'todos.filter')
await call(url, tab, 'run', 'todos.filter', { filter: 'Open' }, 'direct')
```

### Create an ordered group and recover a lost reply

Use the connected Node client above. Keep the mutation ID before sending
the command. Supply 1–100 titles in the order you want them displayed.
Duplicate titles are allowed. The group appears at the top of **All** and
**Open**. Creating tasks leaves **Completed** selected if it was already open.

```js
const mutationId = crypto.randomUUID()
const titles = ['Step 1', 'Step 2', 'Step 3', 'Go to training', 'Step 4', 'Step 5']
const created = await call(url, tab, 'run', 'todos.createMany', { mutationId, titles }, 'direct')
```

If a reply is lost, check the original key on the same approved connection,
including after a reload. Protect unsaved drafts before reloading.

```js
const outcome = await call(url, tab, 'read', 'todos.receipt', { mutationId })
```

`committed` gives the original ordered IDs even if a task was subsequently
edited or removed. An `unknown` outcome may still commit. Never repeat the
write to check. Reusing the same key with changed titles fails with
`mutation_conflict`. Only `todos.createMany` currently supports durable receipts.
Use it with one title for a recoverable single creation.

### Work with highlighted tasks

Drag across task titles in the connected tab. A range inside the list
selects the rows whose titles it touches. Checkboxes still mean completion.
Read fresh context for “these” and keep the selection unchanged while acting.

```js
const context = await call(url, tab, 'read', 'todos.context')
if (context.selection) {
  const preview = await call(url, tab, 'render', 'views.todoList',
    { selection: context.selection, preview: 'delete' })
  console.log(preview.text)
}
```

Use the same `selection` instead of `ids` in completion, deadline and deletion
batches. A missing selection never means every task. A stale selection or
changed target requires checking the current rows and intent again. The deletion preview also accepts
explicit `ids`. It performs no save or approval.

Read `todos.changes` with `{ after: context.sequence }` for subsequent saves in
this tab during this session. It keeps the last 50 events with IDs, command
and source. `ui` includes guided steps. `agent` means a direct command.
`external` marks a refresh from another writer. Several commits may coalesce
and a reorder alone can have an empty ID list.
Refresh the relevant state if `missed` is true. Start over after reconnecting
to a new session. For several contracts, Daybook accepts up to 12 distinct
IDs in one call such as `await call(url, tab, 'describe', ['todos.context', 'todos.receipt'])`.

### Change several tasks at once

If the list contains three uniquely named steps, the same connected agent
can finish them and show the result in one call.

```js
const receipt = await call(url, tab, 'run', 'todos.setCompletedMany', {
  titles: ['Step 1', 'Step 2', 'Step 3'],
  completed: true,
  filter: 'Completed'
}, 'direct')
```

Supply either `ids` or exact `titles` for 1–100 distinct tasks. Missing or
ambiguous matches leave the list unchanged. Use IDs for duplicate names.
Omit `filter` to stay on the current view. Set `completed: false` to reopen
tasks. A successful response verifies the save and any requested filter.
If the user switches views while saving, respect their selection and check
`evidence.saved` before deciding how to handle a display failure.
For a pending request, check `status` with its request ID without resubmitting.

### Set or clear due dates

Use the direct operation `todos.setDueDate` with `{ ids, dueDate }` or
`{ titles, dueDate }` for 1–100 tasks. Supply a UTC calendar date such as
`"2026-12-18"` or `null` to clear the deadline. The app rejects invalid
dates, times of day and ambiguous titles. It saves the entire selection
together and updates the visible date labels in place.

### Move a task

To move a task to the first position, call `todos.moveToTop` once with
`{ id }` or `{ title }`. A title must match exactly one saved task.

Use the direct operation `todos.moveAfter` with `{ id, afterId }` from
`todos.items`. It places the first task immediately below the second in
the saved list. Both IDs must exist and differ. The active filter stays
selected, so a hidden task can still determine the position in **All**.
Repeating the same move leaves the order unchanged.

### Delete tasks together

For an explicit deletion request, use the direct operation
`todos.deleteMany` with either `{ ids }` or `{ titles }` for 1–100 distinct
tasks. Use saved IDs for duplicate names. A missing or ambiguous match
stops the entire batch. Daybook preserves the active filter and any draft.
The receipt includes `deletedIds` and a `recoveryId`.

For an explicit undo request, call `todos.restore` with `{ recoveryId }` in
direct mode within 24 hours. Restoration puts back the original IDs at
their saved positions and preserves edits to surviving tasks. A different
set or order of remaining IDs causes `restore_conflict`. Used or expired
keys return `restore_unavailable`.

### Inspect session timings

Expand **Session timings** in the connected tab's footer to see the last 50
calls, newest first. The history stays in the tab until disconnect. Each
entry includes the UTC arrival time and browser duration. Direct saves also
show the API round trip, server work, state update, DOM work and time waiting
for a result. These durations overlap. Server time is part of API time.

Use `timedCall` instead of `call` in the Node example or append `--timing`
to the command line to receive `{ value, timing }`. The helper measures the
full local round trip including the bridge and browser. The CLI also reports
process time up to output. An overview includes the original approval and
setup times. Chat processing and physical screen paint are outside the
measurement.

To compare four separate calls with one batch on a disposable list, run
`npm run build`, then in `examples/daybook` run `node --test --test-name-pattern='three completions' tests/benchmark.js`.
Both paths use the same warm connection and completion notifications.
Run `node --test --test-name-pattern='six ordered' tests/benchmark.js`
after building to compare form automation, individual direct commands and
ordered creation. The host measures time to the first row insertion
notification and completion. It checks final order in the DOM and backend
outside the timed interval. These measurements exclude AI processing,
the final chat response and physical screen paint.
For guidance on reducing the wait before a command, batching writes and
checking the result, see the [performance guide](skills/agentic-interface/references/performance.md).

### Optional WebMCP discovery

In browsers with [WebMCP](https://developer.chrome.com/docs/ai/webmcp/imperative-api),
the top-level page offers a public `agentic_interface` discovery tool.
Call it with `{}` for a probe or `{"prepare":true}` for the public task
catalog. Neither prompts or fetches records.
Once a browser host activates the session below, the app offers one read-only
tool, `daybook_weekly_count`. Closing the browser session or revoking access
removes the count tool. The separate local tab connection never grants it.
Browser support is optional. No write operation is exposed via WebMCP.

### Connect a browser host

Use the page console or a browser host that can execute JavaScript in the
page. Daybook asks once for 30 minutes of read and write access. Approval
applies across reloads and tabs on the same origin in the same browser
profile. Follow-up requests do not extend the deadline. If browser storage
is unavailable, approval lasts only on the current page, up to 30 minutes.
Keep the returned session in the page and pass JSON results to the agent.

```js
const agent = await window.provideAgent()
await agent.overview()
await agent.describe('models.todo')
await agent.read('todos.countDueThisWeek', {})
```

### Switch views in the current browser tab

“Open completed tasks” selects **Completed** in the user's existing tab.
Run the following in that same page with the connected session. A second
tab at the same URL has its own filter.

```js
await agent.describe('todos.filter')
const change = await agent.run('todos.filter', { filter: 'Completed' }, 'direct')
```

On success, `change.result.filter` identifies the selected filter. The
operation uses the same handler as the buttons and needs no server request.
Use `guided` for “show me how” and let the user follow the steps.

### Show the app's own presentation

Ask the operating agent to “Show my open tasks here using the app's style.”
A host with an isolated HTML renderer can display a read-only snapshot.
The app renders its own Morph templates and returns scoped styles plus a
plain-text fallback. This leaves the current filter and records unchanged.

```js
await agent.describe('views.todoList')
const card = await agent.render('views.todoList', { filter: 'Open' })
card.text
```

Daybook also accepts `{ ids: [firstId, secondId] }` in place of a filter.
Use task IDs returned by `todos.items`. The app resolves them in the supplied
order. Always treat app-provided HTML and CSS as untrusted host input.

For a single task, request just its row using the ID from a verified save
or query. This view skips the list heading and illustration.

```js
await agent.describe('views.todoRow')
const row = await agent.render('views.todoRow', { id: taskId })
```

Daybook uses the same compiled Morph template for both sizes. A full
render includes the list container. Calling
`TodoList('snippets:rows', { items: [item] })` renders only the named
placeholder. The app uses that output to insert one row after a save or
to create a detached, read-only chat reply. Existing checkboxes update
in place. Other rows and unsaved form input stay intact.

### Operate directly or follow a guide

For direct creation, keep the form closed. The save persists even when
the visible filter hides open tasks.

```js
const save = await agent.run('todos.create', { title: 'Buy coffee' }, 'direct')
await agent.status(save.requestId)
```

If the status is `pending`, check the same ID again. A verified result
contains the saved ID. If the outcome is `unknown`, reload and reconcile
the list before attempting another save.

For a walkthrough, start a separate task.

```js
const walk = await agent.run('todos.create', { title: 'Pack lunch' }, 'guided')
walk.step
await agent.status(walk.requestId)
```

Daybook highlights the control for each step, with the instruction beside it,
and moves the highlight as you progress. To watch instead, ask for a
demonstration: `agent.run('todos.create', { title: 'Pack lunch' }, 'guided', { actor: 'app' })`
moves a visible pointer to **New todo**, types the title, clicks **Save** and
points at the new task. Click or type at any time to take over. Check the same request after each action.
The guide waits for the person or authorized host to operate **All**,
**New todo**, **Title** and **Save**. It never clicks Save itself. To inspect
the walkthrough before choosing a title, use `await agent.describe('guides.createTodo')`.
To point out a single control without a guide, describe `places.list` for
its controls and call `await agent.point('list.new')`. The highlight clears
when you use the control or press Escape.
Use `await agent.close()` to end the current session. A new session can reuse
the remaining approval time. Choose **Revoke agent access** in Daybook's
footer to end approval immediately across tabs.

The build emits the runtime, manifest and creation guide separately. In the
initial local production measurement, provisioning and bundler support added
about 1.1 KiB of compressed JavaScript. The browser tests check that ordinary
interactions fetch none of the optional assets.

## Develop and verify

The tests belong to Daybook and live in `examples/daybook/tests`. They exercise
both skills through the example.

```sh
npm run setup
(cd examples/daybook && npx playwright install chromium --only-shell)
npm test
```

| Command | Purpose |
| --- | --- |
| `npm run check` | Validate Daybook's manifest, linked files, schemas and evidence. |
| `npm run build` | Check then build into `examples/daybook/dist`. |
| `npm run preview` | Serve the built app with the local backend. Static hosting alone lacks the API. |
| `npm test` | Build and run contract and Chromium tests with temporary data. |
| `node --test tests/benchmark.js` | In `examples/daybook`, after building, compare warm filter changes and saves on temporary data. Times run through the app's response, excluding model time, discovery, initial approval and display paint. |

See the [knowledge format](skills/agentic-interface/references/resources.md),
[runtime contract](skills/agentic-interface/references/runtime.md),
[contributing guide](CONTRIBUTING.md) and [security notes](SECURITY.md).
