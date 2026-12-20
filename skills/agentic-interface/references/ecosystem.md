# Peter Naydenov's library ecosystem

Read this only when the target project uses one of these libraries. Resolve
the installed version first and prefer the skill shipped inside that package.
Check every claim against the installed implementation, its tests and the
running app.

| Library | Skill |
| --- | --- |
| [Morph](https://github.com/PeterNaydenov/morph) | [morph](https://github.com/PeterNaydenov/morph/blob/main/skills/morph/SKILL.md) |
| [vite-plugin-morph](https://github.com/PeterNaydenov/vite-plugin-morph) | [vite-plugin-morph](https://github.com/PeterNaydenov/vite-plugin-morph/blob/main/skills/vite-plugin-morph/SKILL.md) |
| [Data Pool](https://github.com/PeterNaydenov/data-pool) | [data-pool](https://github.com/PeterNaydenov/data-pool/blob/master/skills/data-pool/SKILL.md) |
| [Shortcuts](https://github.com/PeterNaydenov/shortcuts) | [shortcuts](https://github.com/PeterNaydenov/shortcuts/blob/main/skills/shortcuts/SKILL.md) |
| [Cuts](https://github.com/PeterNaydenov/cuts) | [cuts](https://github.com/PeterNaydenov/cuts/blob/main/skills/cuts/SKILL.md) |

Record each skill file you relied on as a source in the generation record so
a library upgrade flags the entries it affected.

## Morph

A compiled template can render a complete view or just one named placeholder.
Treat the placeholder as a reusable piece of the interface. For example,
`TodoList('render', { items })` includes the list container, while
`TodoList('snippets:rows', { items: [item] })` renders only the `rows`
placeholder for one item. Both use the same row template, date mapping and
escaping. Use the snippet for targeted live inserts and compact chat replies.
Map a public view ID and a permitted record ID to the snippet inside the app.
Keep template commands private. A handshake is example input only. Check the
actual bindings and data shapes.

## vite-plugin-morph

Start with the readable `.morph` source. Inspect the HTML, placeholders,
helpers and optional JSON handshake together. Follow the component import to
the render call and verify the data mapping there. Use the extension's skill
for the file format and compilation and Morph's skill for rendering semantics.
Use accessible labels and stable item IDs in guides, because generated CSS
class names can change between builds. Set `production.removeHandshake` and
keep any example the operating agent needs in the lazy resources.

## Data Pool

An API-backed read may start a fetch. Resolve promises, including mixed
batches, and verify persisted changes separately from local updates. Update a
collection once per commit.

## Shortcuts

Check the active context, note, registered handler and expected event
arguments. Observe the actual result of asynchronous work, not the key press.

## Cuts

Use the scene lifecycle and its included Shortcuts integration. After
navigation, check the resulting scene and parent path. A guard may have
cancelled the transition even when the navigation call resolved.
