# Agentic Interface

Give an agent a way to ask what an app can do, perform a task directly, or
walk a person through the real interface. Ordinary users keep using the app
without downloading the agent runtime or its knowledge files.

**Version 0.1.0** · [MIT](LICENSE) · [Changes](CHANGELOG.md) · [Migration guide](MIGRATION.md)

Start with [a URL](#use-an-app-by-url), [a blank project](#start-a-blank-project), [an existing app](#add-to-an-existing-project),
or [the working Todo example](#try-the-todo-example).

## What you get

- A [portable operating skill](skills/use-agentic-interface/SKILL.md) for
  an agent working with a running app. It discovers the app's own tasks by URL.
- A [portable development skill](skills/agentic-interface/SKILL.md) that an AI
  coding agent can follow with any framework. It combines source analysis,
  library skills and observed behavior into knowledge specific to your app.
- A [JSON format](skills/agentic-interface/references/resources.md) for
  models, queries, places, views, operations, guides and technology notes.
  A checker catches broken references and changes to tracked source files.
- [Daybook](examples/todo), a Todo app that demonstrates the
  [runtime contract](skills/agentic-interface/references/runtime.md) in a browser.

There is no required model provider, npm runtime or remote AI service.
Your development agent writes the integration in your project. A different
agent can use it later through a host with permission to call the running app.
Copying the skill alone does not change application behavior.

## Use an app by URL

Install **use-agentic-interface** once in the agent host that operates apps.
It only needs a browser connection that can evaluate JavaScript in the
intended page. The agent can run on a different provider from the one
that built the app. A localhost URL has to be reachable from that browser.

For Codex, run these commands from this repository's root. They skip an
existing installation. Other hosts can use the same skill folder in their
own skill directory or load its Markdown instructions directly.

```sh
SKILLS="${CODEX_HOME:-$HOME/.codex}/skills"
mkdir -p "$SKILLS"
test -e "$SKILLS/use-agentic-interface" || cp -R skills/use-agentic-interface "$SKILLS/"
```

Give the agent a URL, then speak in the app's terms. For example, with
[Daybook running](#try-the-todo-example) on the default port, try

> http://localhost:5173/ — Is there an Agentic Interface?

> How many open tasks are due this week?

> Add “Buy coffee” directly. Then show me how to add “Pack lunch” myself.

The first request checks for the hook without activating it. The next
request may ask you to approve access. A connected agent learns the app's
vocabulary through `overview()` and `describe(id)`. The installed skill
contains no app catalog, operation names, credentials or per-site configuration.
Only the app decides which tasks exist and are currently available.

If a host doesn't select skills automatically, explicitly request
`use-agentic-interface` or add this instruction to its browser workflow.

> When I give you a web app URL, check for Agentic Interface before scanning
> the UI. Tell me whether you found it, then use the app's own catalog.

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

Check the app with no agent connected. Then use the host instructions the
agent created to discover the model, add a book with the form closed, and
walk through the same task on screen. Review the generated files before
committing them. The Todo example's dependencies are specific to Daybook.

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

## Check generated resources

The checker runs from **this repository** against files in any project. Use
Node.js 24+ and npm. Set the paths to the files your agent generated.

```sh
npm ci
SKILL=skills/agentic-interface
node "$SKILL/scripts/check.mjs" "$APP/agent/manifest.json" "$APP/evidence.json"
```

Omit the evidence argument for schema and link checks alone. For a new
evidence record, review the source mappings first, then append `--record`
to write the current hashes. With a copied skill, the checker needs
`ajv@8` and `ajv-formats@3` available to Node. The skill and JSON format can
also be used with other validation tools.

## Try the Todo example

The example uses Morph with its Vite extension, Data Pool, Shortcuts and a
local JSON backend. In the repository root, run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Choose **New todo** or press **N**.
Type a title and save. Use **Escape** to cancel. Choose **Completed** to
see finished tasks. The server stores local changes in
`examples/todo/.data/list.json`. Set `TODO_DATA` to a different file for a
fresh list. Use synthetic data. This local demo has one user. Reload to
see edits made in another tab.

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

### Show the app's own presentation

Ask the operating agent to “Show my open tasks here using the app's style.”
A host with an isolated HTML renderer can display a read-only snapshot.
The app renders its own Morph templates and returns scoped styles plus a
plain-text fallback. This leaves the current filter and records unchanged.

```js
const view = (await agent.overview()).entries.find(entry => entry.renderable)
await agent.describe(view.id)
const card = await agent.render(view.id, { filter: 'Open' })
card.text
```

Daybook also accepts `{ ids: [firstId, secondId] }` in place of a filter.
Use task IDs returned by `todos.items`. The app resolves them in the supplied
order. Always treat app-provided HTML and CSS as untrusted host input.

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

Follow the visible instructions. Check the same request after each action.
The guide waits for the person or authorized host to operate **All**,
**New todo**, **Title** and **Save**. It never clicks Save itself. To inspect
the walkthrough before choosing a title, use `await agent.describe('guides.createTodo')`.
Use `await agent.close()` to end the current session. A new session can reuse
the remaining approval time. Choose **Revoke agent access** in Daybook's
footer to end approval immediately across tabs.

The build emits the runtime, manifest and creation guide separately. In the
initial local production measurement, provisioning and bundler support added
about 1.1 KiB of compressed JavaScript. The browser tests check that ordinary
interactions fetch none of the optional assets.

## Develop and verify

```sh
npm ci
npx playwright install chromium --only-shell
npm test
```

| Command | Purpose |
| --- | --- |
| `npm run check` | Validate Daybook's manifest, linked files, schemas and evidence. |
| `npm run build` | Check then build into `examples/todo/dist`. |
| `npm run preview` | Serve the built app with the local backend. Static hosting alone lacks the API. |
| `npm test` | Build and run contract and Chromium tests with temporary data. |
| `node --test tests/benchmark.js` | After building, compare warm direct and form saves on temporary data. Excludes model time, discovery and the initial permission prompt. |

See the [design specification](AGENTIC_INTERFACE_SPEC.md),
[contributing guide](CONTRIBUTING.md) and [security notes](SECURITY.md).
