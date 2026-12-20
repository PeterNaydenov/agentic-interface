# Daybook

Daybook is a small to-do app made agent-ready with the
[`agentic-interface` skill](../../skills/agentic-interface/SKILL.md). It is a
demonstration: an ordinary app that a coding agent mapped and connected,
so you can see how [Agentic Interface](../../README.md) feels before trying it
on your own project.

You can add tasks, set due dates, mark them done, reorder and delete them,
and filter the list by **All**, **Open** and **Completed**. With an agent
connected, you can do the same by asking, or ask the agent to show you how.

## Run it

Use Node.js 24 or newer. In this folder:

```sh
npm ci
npm run dev
```

From the repository root, `npm run setup` and `npm run dev` do the same.
Open the address Vite prints, usually http://localhost:5173/. Changes are
saved to `.data/list.json`. Set `TODO_DATA` to another file for a fresh list.

## Try it with an agent

Install the [`use-agentic-interface` skill](../../skills/use-agentic-interface/SKILL.md)
in your agent, keep Daybook open and say:

> Connect to http://localhost:5173/

Daybook asks you to approve the connection in the page. Then try:

| Say | What you see |
| --- | --- |
| “Add *Buy coffee* due Friday” | The task appears in the list. |
| “Mark Steps 1 to 3 as done and show completed” | One save, then the **Completed** filter opens. |
| “Show me how to add *Pack lunch*” | A pointer clicks **New todo**, types the title and saves. |
| “Guide me through completing a task” | The checkbox is highlighted and the app waits for you. |
| “Where do I add a task?” | The **New todo** button is highlighted. Nothing is clicked. |
| “Show my open tasks here” | A read-only list in Daybook's style appears in the chat. |
| “Delete these” after highlighting rows | Only the highlighted tasks are removed. “Undo that” restores them. |

The local tab connection works on macOS and Linux with `npm run dev` or
`npm run preview`. The header shows **Disconnect this tab** while connected,
and the footer shows **Revoke agent access**.

## What is inside

| Path | What it is |
| --- | --- |
| `src/` | The ordinary app: Morph templates, Data Pool state and Shortcuts keys. `provision.js` is the small loader that fetches the agent layer only on request. |
| `agent/` | The agent layer written by the creation skill: the knowledge map (`manifest.json`, `create.json`), bindings to the app's own commands, the session runtime and the guide presenter. None of it loads for ordinary visitors. |
| `server.js` | Local JSON backend and the update stream that keeps every tab in sync. |
| `bridge.js` | The local connection between an approved tab and an agent on this machine. |
| `application.js` | The app's commands, usable from the browser and from Node. |
| `node/` | Daybook without a browser, as a JSON-lines session over stdin and stdout. |
| `evidence.json` | Which source file each piece of knowledge came from, so changes flag what needs a refresh. |
| `tests/` | Contract, browser, recovery and discovery tests, plus benchmarks. |

Daybook uses the skills straight from this repository: the checker runs from
`../../skills`, and the agent layer imports the guide presenter from there.
In your own project, the creation skill copies the presenter into your code.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with the local backend. |
| `npm run build` | Check the knowledge files, then build into `dist/`. |
| `npm run preview` | Serve the production build with the local backend. |
| `npm run check` | Validate the knowledge files and evidence. Append `-- --record` after reviewing source changes. |
| `npm run node` | Start a read-only session without a browser. Add `-- --write` to allow changes. |
| `npm test` | Build and run all tests on temporary data. Run `npx playwright install chromium --only-shell` once first. |

## Limits

Daybook is a local demo: one user, one writer process per data file, UTC
dates and synthetic data. A real integration uses the app's own identity and
authorization checks.

## Learn more

- [Repository guide](../../REPOSITORY.md#try-daybook): calling Daybook from
  code, ordered creation, recovery, timings and WebMCP.
