# Daybook stack comparison

Measures the same app, Daybook, built on different UI stacks:

| App | Stack |
| --- | --- |
| [`../daybook`](../daybook/README.md) | Morph templates, Data Pool state, Shortcuts keys |
| [`../daybook-react`](../daybook-react/README.md) | Plain React 19 with hooks |

Both apps have the same screens, styles, keys and behavior, and each serves
an identical copy of the same local backend. Only the UI layer differs, so
the differences you see come from the stack.

## Run

Use Node.js 24 or newer. Install each app's dependencies first (`npm ci` in
each app folder), then in this folder:

```sh
npm ci
npx playwright install chromium --only-shell
npm run bench          # full run, about 10 minutes
npm run bench:quick    # fewer repetitions, no 10,000-task scenario
```

The harness builds both apps, serves each production build with
`vite preview` on its own temporary data file and measures them in the same
Chromium. It writes `results/<date>.json` and a readable `RESULTS.md`.

Options:

- `--compare results/<earlier>.json` also writes `COMPARISON.md`: every
  metric before and after, with ✓ and ✗ for real improvements and
  regressions. Use it after updating a library, a skill or the app.
  `node compare.mjs before.json after.json` compares two saved runs.
- `--name label` saves the run as `results/<date>-<label>.json`.
- `--out folder` saves experiment runs elsewhere; only runs in `results/`
  update `RESULTS.md`. `node report.mjs results/<run>.json` renders any saved
  run as that report.
- `--apps name=dir,...` compares other folders, for example a third stack.
- `--only size,load,interaction,memory,agent` runs selected groups.
- `--no-build` reuses existing `dist/` folders.

## What is measured

| Group | Scenario |
| --- | --- |
| Size | JavaScript and CSS an ordinary visitor downloads (raw, gzip, brotli), and the agent layer loaded only on request. |
| Load | First contentful paint and the moment every task row is rendered and laid out. Desktop, and a mobile profile with 4× slower CPU on a 1.6 Mbit/s, 150 ms connection. |
| Memory | JavaScript heap after garbage collection, and DOM nodes. |
| Interactions | Switching filters, completing a task, opening the form and creating a task, from the click until the DOM is updated (with forced layout) and until the next frame. Desktop and 4× slower CPU. Saves include the local backend round trip, which is the same code for both apps. |
| Agent | The same operations through each app's in-page agent session: read, switch filter, create, complete by title and render a view. |

Each scenario runs with 7, 1,000 and 10,000 tasks. Results are medians.

## Reading the results

Treat differences under a millisecond or two as noise. Interactions that
include a save are dominated by the backend, which writes the whole list file
on every change; compare the stacks on the difference, not the absolute
time. The numbers describe these two implementations, written the usual way
for each stack. They are not a verdict on every app you could build with
either.
