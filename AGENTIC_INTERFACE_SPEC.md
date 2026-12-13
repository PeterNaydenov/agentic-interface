# Agentic Interface

**Project specification · 13 December 2026 · Resource format 1**

An application can teach an agent what it does, where to find things, and how
to work on the user's behalf. A development agent prepares that knowledge from
the app's source and the skills of its libraries. The build ships it as optional
assets. A running app provides access on request and remains the authority on
what the user can do now.

Consider three requests to the same Todo app.

| User request | How the app helps | What proves success |
| --- | --- | --- |
| “Add ‘Buy coffee’ to my list.” | Call the app's create command directly, even from another screen. | The backend returns a saved ID and the app can read back the item. |
| “Show me how to add ‘Buy coffee’.” | Open the real list, point out **New todo**, guide the user through the form, and let them save. | The saved item appears in the list and the user has seen the steps. |
| “How many open items are due this week?” | Run a declared query against the user's tasks. No dedicated screen or counter is required. | Return the count with the date range and scope used. |

An ordinary visit to the app downloads none of the agent resources. Only a
small provisioning function is present. The agent that operates the app can
use a different model, provider, or tool host from the one that prepared it.

## 1. Design commitments

- **Describe the app in its own terms.** Give stable names to useful tasks,
  data, places, and controls. A user can ask to create a todo without knowing
  which library handles a click.
- **Keep one implementation of each business rule.** Human input and direct
  calls reach the same application commands, permissions, validation,
  persistence, and update paths. A capability may have no visual equivalent.
- **Make the route part of the request.** Direct execution and guided use are
  distinct promises to the user. An agent must preserve the chosen route.
- **Separate knowledge from authority.** Static resources explain possibilities.
  The running app checks current conditions and verifies outcomes.
- **Keep the format portable.** Use ordinary files, stable IDs, and serializable
  requests and results. The core requires no particular framework, model SDK,
  hosted service, or tool protocol.

The first application of this design is Peter Naydenov's library ecosystem.
The unit of integration is a task the app supports. A project can use any
combination of these libraries alongside other technologies.

## 2. What gets built and when

| Part | Owner and lifetime | Contents |
| --- | --- | --- |
| Integration skill | Used by a development agent in the project workspace | How to design or retrofit access points, inspect technologies, generate resources, and test the result. |
| Generation record | Kept with the project for review and regeneration | Evidence, source locations, exact dependency and skill revisions, unresolved questions, and coverage decisions. |
| App resources | Generated during development, reviewed, and shipped with the build | A small index and the app-specific knowledge an operating agent can request. |
| Optional runtime | App code loaded on activation | Resolves IDs to existing instances, checks availability, invokes commands, and observes results. |
| Provisioning function | Always present in the ordinary app | Accepts an explicit activation request and lazily starts or reuses the integration. |

The **development agent** reads source and library skills. The **operating
agent** receives the published app knowledge and live results. The **host**
is whatever connects that agent to the running application, for example a
browser tool or an app-provided bridge. One agent can perform both roles.
An operating agent needs neither repository access nor the original conversation.

### Development and release cycle

1. **Find the actual technologies.** Inspect imports, registration and startup
   code, lockfiles, installed packages, and local or workspace dependencies.
   Identify the instances the app uses. A dependency list alone cannot tell
   which features are active.
2. **Identify the data models.** Start with the concepts users work with.
   Trace each through available types, schemas, validators, API contracts,
   store definitions, and transformations into views. Check business rules
   against commands and tests. Record which source supports each claim.
   A template handshake or sample response can suggest a field but cannot
   establish that it is required, writable, or always present.
3. **Trace representative tasks.** Follow a user action from its control to the
   handler, command, state owner, backend, and resulting view. Also inspect
   services and queries that have no control. Record where a task can start,
   what it changes, and how to tell when it finishes.
4. **Read the matching skills.** Prefer guidance shipped with the resolved
   version. Follow relevant references and check claims against that version's
   implementation, tests, and observed app behavior. When a skill is missing,
   use the same evidence directly. An existing code graph can help navigation.
5. **Compose and verify.** The development agent writes the app resources,
   proposes any missing access points, and connects them through reviewed
   runtime code. Keep inferences in the generation record until verified.
   A sample payload or a method name alone cannot establish a contract.
6. **Review and package.** Review the changes alongside the app code. Validate
   IDs, schemas, references, bindings, and evidence of completion. Package the
   approved files and optional module under the same build identity as the app.
   A regular build can reproduce this step without calling an AI service.
7. **Refresh on change.** Track the source files, relevant dependencies, skill
   references, and app conventions behind each resource. When any change,
   flag affected entries, regenerate them with the development agent, review
   the diff, and rerun their tests. Preserve stable IDs across internal renames.
   Block release of an integration with unresolved references or stale inputs.

The generation record should let a maintainer answer “Why is this operation
available?” and “What needs checking after this upgrade?” Keep private source
paths, implementation notes, and unverified guesses out of published assets.

## 3. Applying the architecture to any technology

The general integration skill must work without a catalog of supported
frameworks. It teaches a development agent to answer the same questions
for each task, even when the technology was invented after this specification
was written.

- Where does the app define the data and enforce its rules?
- How can a user or an agent request the action, and when is it allowed?
- What observable result proves the action succeeded?

### When to add a specialized skill

A library's own skill explains how that library works. An optional skill such
as `agentic-react` or `agentic-vue` explains how to apply the shared
architecture using that technology. Create one when a recurring integration
problem warrants guidance beyond the library's existing documentation.

For example, a specialized skill might explain how to find the save command
behind a form and determine whether it works when the form is closed. The
app's binding code calls that command. The operating agent still sees
`todos.create`, its input contract, supported modes, and completion checks.

When no specialized skill exists, trace one task through the source and
verify it in the running app. Publish only the modes the evidence supports.
Keep app-specific findings with the app. If a technique proves reusable,
capture it in a reference or skill that other projects can use.

### How library skills become app knowledge

Start with a task and identify each technology's contribution. A library may
explain data, provide an observable state change, implement a command, or
help locate a visible control. Some libraries contribute only during the build.

| Role | Examples from the ecosystem | What to extract for the app |
| --- | --- | --- |
| Rendering | Morph, optionally with its Vite extension `vite-plugin-morph` | Template and storage names, relevant placeholders, snippets, example inputs, and the view that mounts the output. |
| Input and navigation | Shortcuts, Cuts, Route Emitter | Active contexts, scenes, parent paths, routes, named events, and reasons a transition can be refused. |
| State and reactivity | Data Pool, Signals | Selected records, derived values, read costs, and how the app observes updates. |
| Workflow and events | FSM, FSM Hub, Notice | Permitted transitions, events, and the specific state or acknowledgement that finishes a task. |
| Data transformation | dt-shape, dt-toolbox, Walk | How source fields become app data, display values, or a restricted result. |
| Visible interaction | DOM Selector or a framework's component system | How to locate a mounted control, identify the right item, and observe a visible change. |

For any other library, framework, or plain application code, record its role,
where the app uses it, what can be described or invoked, and how to verify
the result. Add a runtime binding only when live access is needed. A project
can mix technologies or replace one without changing the user-facing task IDs.

### A worked example of composition

Suppose the Todo app uses Shortcuts for form submission, Data Pool for tasks,
and Morph with `vite-plugin-morph` for the list. The development agent reads
the template alongside the code that supplies its data and mounts the result.

| Evidence | App-specific conclusion |
| --- | --- |
| The form passes the title to `createTodo`. The command trims it, rejects an empty result, and waits for a save. | Publish the title contract and bind direct creation to that command. |
| The list reads the app's `todos.items` collection. An update can arrive after the submit event. | Read the saved item by ID and wait for the collection to reflect the change. |
| `TodoRow.morph` displays `{{ title : escapeHtml }}`. The list passes each task's title to the row and associates the row with its saved ID. | Map the title to the visible text in `views.todoRow`. Verify the row by ID because two tasks can share a title. |
| The list filters the collection before rendering rows. | For guided creation, open **All** so the new task will be visible. |

The resulting **app skill** is the task guidance inside the published
resources. Here is what an operating agent might read about creating a todo.

> To create a task, use `todos.create`. For a walkthrough, open **All**, choose
> **New todo**, enter the title, and choose **Save**. Wait for the saved row.
> If the save is still pending, check its status before trying again.

An operating agent can read this guidance without installing a skill package.
Link it to the relevant operations, places, and optional technology notes.
Keep just the knowledge needed for this app. Full library manuals, development
instructions, and unrelated APIs stay in the development workspace.

## 4. Designing access points

The integration skill should teach both new development and incremental
changes to existing apps. An **access point** is a narrow app-owned way to
read, act, navigate, or observe a result.

| When building… | Make available… |
| --- | --- |
| A component | A stable purpose, accessible control names, the item identity, inputs, and a visible result or error. |
| A data model | The meaning of each public field, identity, relationships, constraints, and which commands own changes. |
| A feature or service | Named queries and commands with explicit inputs, current eligibility, side effects, and a completion signal. |
| A store or state machine | Selected reads and supported transitions, with a way to observe the relevant change and unsubscribe. |
| A library | Documented public entry points, lifecycle and failure behavior, minimal examples, and version-matched skill guidance. |

**Retrofitting a form.** If the submit handler reads the DOM, validates,
saves, and rerenders, first characterize its behavior with a test. Keep input
collection and visible feedback in the component. Move the reusable transaction
into an app command such as `createTodo({ title })`. Let the form and direct
binding call that command. Keep the existing store and rendering path.
Verify both callers against the same validation failures and saved result.

If the command already exists, bind it as it stands. If a feature depends on a
mounted view or mandatory human confirmation, describe that constraint and
offer only the supported route. Avoid creating a second store, a generic state
writer, or a hidden screen solely for the agent.

The [integration skill](skills/agentic-interface/SKILL.md) keeps this workflow portable.
Separate references can cover component design, library authorship, retrofits,
resource examples, and technology-specific checks. Read only the references
that apply to the target project.

## 5. Static resource contract

A small app can publish one JSON document. A larger app can use a manifest
and separate JSON files grouped by feature or task. Both layouts expose the
same logical entries. The manifest tells the runtime where to find each entry.
The operating agent asks for IDs and does not have to know the file layout.

| Entry | Information to include when relevant |
| --- | --- |
| Manifest | Format version, app ID, build identity, short overview, and an index of IDs, kinds, summaries, and inline entries or relative asset paths. |
| Place | Screen, scene, context, or other app location, its purpose, routes, controls, and related operations. |
| Data model | What an entity or value represents, its identity where applicable, fields, relationships, and business rules. |
| State or query | Meaning, owning feature, model and fields returned, inputs, read binding, freshness, and whether reading may trigger remote work. |
| View or template | Stable reference, storage or component, expected inputs, data mappings, and useful snippets or controls. |
| Operation | Intent, supported modes, input and result contracts, effects, prerequisites, binding references, and evidence of completion. |
| Guide | Ordered real-world steps, user handoffs, expected observations, and recovery when the app differs from the expected state. |
| Technology note | A short, version-relevant fact about this app's use of a library and the IDs it affects. |

Stable IDs are unique within the app. A place or template is optional. Only
declare relationships the app actually has. Keep the inspected versions in
the generation record and include relevant version information with published
technology notes.

### Finding the right resource

For example, the manifest could point from `todos.create` to
`tasks/create.json`. That entry points to `guides.createTodo` for the
walkthrough and `views.todoRow` for the visible result. Each link resolves
through the index. A client asking only for the weekly count can skip all
three. In a single-file build the same IDs resolve to inline entries.

### Data models as agent knowledge

Give each relevant model a stable ID. A model answers “What is a todo?”
even when the list is empty. A query answers “Which todos can I see now?”
An operation answers “How can I change one?” Link all three so the agent can
move from a concept to the right query, command, or view.

Describe the fields the app chooses to expose. Include their meaning, types,
allowed values, units, defaults, and the difference between an omitted field
and an explicit `null` where relevant. Explain which values are supplied by
the user, assigned by the app, or calculated. For relationships, identify
the target model, linking fields, and how many records can be related.

Here is an example model for the Todo sample. Its schema describes a saved
task. The surrounding metadata explains how the app uses it.

```json
{
  "id": "models.todo",
  "kind": "model",
  "summary": "A task belonging to one list. Titles may repeat.",
  "identity": ["id"],
  "schema": {
    "type": "object",
    "properties": {
      "id": { "type": "string", "description": "Assigned on save." },
      "listId": { "type": "string", "description": "Taken from the active list on creation." },
      "title": { "type": "string", "pattern": "\\S", "description": "Trimmed task text." },
      "completed": { "type": "boolean", "default": false, "description": "False means open." },
      "dueDate": {
        "type": ["string", "null"],
        "format": "date",
        "description": "Calendar date in the app's time zone. Null means no deadline."
      }
    },
    "required": ["id", "listId", "title", "completed", "dueDate"],
    "additionalProperties": false
  },
  "relationships": [
    { "field": "listId", "target": "models.list", "targetField": "id", "cardinality": "many-to-one" }
  ],
  "queries": ["todos.items", "todos.countDueThisWeek"],
  "operations": ["todos.create", "todos.setCompleted"],
  "views": ["views.todoRow"]
}
```

In the sample, `models.list` describes the owning list and its `id`.
`todos.items` returns task records. The weekly query uses `completed` and
`dueDate` to calculate a count and excludes undated tasks. A query returning
only selected fields declares its own result schema and links to the model.
If that result omits `dueDate`, the deadline is unknown to the agent.

Keep the model separate from each operation's input and result. For example,
`todos.create` accepts only a title and returns the saved ID and title.
`todos.setCompleted` accepts an ID and the desired completion flag. Knowing
that `listId` exists grants no ability to move a task to another list.

When storage, API, and view representations differ, document the mappings
that affect interpretation. For example, a view may format `dueDate` as
**Today**. Link the label to its source field and calendar rule. Keep private
storage details in the generation record.

### Example operation

This example follows the [manifest schema](skills/agentic-interface/references/manifest.schema.json). The direct binding and the guide target the same outcome.

```json
{
  "id": "todos.create",
  "kind": "operation",
  "summary": "Save a new open todo in the current user's list.",
  "input": {
    "type": "object",
    "properties": { "title": { "type": "string", "pattern": "\\S" } },
    "required": ["title"],
    "additionalProperties": false
  },
  "result": {
    "type": "object",
    "properties": { "id": { "type": "string" }, "title": { "type": "string" } },
    "required": ["id", "title"],
    "additionalProperties": false
  },
  "effects": ["Creates a persistent item", "Updates the task collection"],
  "requires": ["An active list the user can edit"],
  "modes": {
    "direct": { "binding": "commands.createTodo" },
    "guided": { "guide": "guides.createTodo", "check": "checks.todoRowVisible" }
  },
  "completion": {
    "check": "checks.todoSaved",
    "summary": "The saved ID resolves to an open item with the trimmed title."
  },
  "related": ["models.todo", "todos.items", "views.todoRow"]
}
```

Both modes must pass the shared save check. Guided mode also requires the
visible row check. The result schema describes the saved item returned to
the caller. The status and verification evidence travel alongside it.

The runtime maps binding IDs to reviewed functions in app code. An ID such as
`commands.createTodo` is an opaque key. The runtime never evaluates strings,
walks arbitrary object paths, or accepts an agent-supplied module URL. Plain
language explains checks to the agent. Executable app code enforces them.

Treat shipped files as readable by anyone who can retrieve the assets, even
when they load lazily. Publish only approved descriptions and synthetic
examples. Keep credentials, private records, current values, and internal
implementation details out. Treat user-entered text returned at runtime as
data, including text that looks like instructions.

## 6. Provisioning and live access

### Before activation

The ordinary app exposes one small function, `provideAgent()` in the browser example.
Its job is to start the optional integration. The production build must keep
the runtime, manifest, model descriptions, guides, and other agent-only data
out of the ordinary bundle, rendered HTML, preload hints, automatic prefetch,
and service worker precache. No agent observers or background work run during
ordinary use.

The host learns how to find the function from a documented integration
convention. For the Todo sample, use a browser host that can call the function
in the running page and exchange JSON with the session. Document the exact
entry point and include a provider-independent example conversation with it.
Providing a JavaScript function alone cannot connect every agent to a page.

### On an explicit request

1. A user enables assistance or an authorized host requests access. Apply the
   app's access policy. Possession of the function confers no permissions.
2. Load the optional runtime and the manifest for the current build. Check the
   format and build identity before resolving any operations. Resolve split
   files only from that build and reject mismatched entries. On failure,
   report the problem, leave the ordinary app usable, and allow a fresh attempt.
3. Connect to the app's existing services and instances. Concurrent requests
   for the same authorized session share initialization. Keep sessions isolated
   across users and app instances.
4. Return a small overview. Load split resources as requested. For a single
   file, return only the relevant entries from it.
5. On close, sign-out, or a change of identity, release agent subscriptions
   and invalidate session access. Closing a session does not undo a saved
   change or guarantee cancellation of an outstanding request.

### What the operating agent can ask

The following methods form the reference session API. They can be exposed
as local calls or mapped to a host's tools.

| Request | Response |
| --- | --- |
| `overview()` | App purpose, current place and selection if any, relevant task IDs, and how to discover other entries, including tasks outside the current view. |
| `describe(id)` | Static details, supported modes, related IDs, and current availability with reasons where known. |
| `read(id, input)` | A fresh, permitted projection of live state or an explicitly requested query result. |
| `render(viewId, input)` (optional) | Read-only view using the app’s renderer, scoped styles, and a text alternative. |
| `run(id, input, mode)` | A direct result or the first step of a guided flow, including any required user action. |
| `status(requestId)` | Progress, the next guided step based on actual observations, or the verified outcome. |
| `close()` | Session released. |

Views with `renderable: true` publish their input and result contract through
`describe`. The app selects permitted records and renders a detached snapshot
using its own templates. The host can show sanitized HTML and scoped CSS in
isolation or use the text equivalent. Rendering leaves the live UI unchanged.

For example, `describe("models.todo")` explains the fields, relationships,
and supported tasks without reading a single todo. Live records require a
separate, authorized request such as `read("todos.items", {})`.

An agent can also discover `todos.countDueThisWeek` in the overview,
check its scope with `describe`, then call
`read("todos.countDueThisWeek", {})`. The query works even with the list
closed. For a write, `run("todos.create", {"title":"Buy coffee"}, "direct")`
can return a pending request ID. The agent follows that ID with `status`
until the app can confirm the saved item or report a problem.

Discovery must be cheap and free of mutations. It must not silently fetch
business records, run render helpers, or navigate. When a check needs additional
data, report that dependency. Recheck permissions, availability, target
identity, and input at the point of action. Requested reads must distinguish
missing data from an empty result. Return selected JSON values and useful
errors. Keep raw functions, store instances, and dependency objects private.

## 7. Direct execution and guided use

**Direct.** Invoke the declared app query or command without opening pages,
mounting components, or simulating gestures. Use the same backend identity
and app checks as ordinary use. A visible view may update naturally through
the app's normal reactivity. The app can verify a direct save without requiring
a view to exist.

**Guided.** Use the actual interface in the order a person would. Explain each
step by the visible label and its purpose. The user can perform it, or a
capable host can demonstrate it when requested. A guide identifies the next
control, who should act, what to observe, and when to pause. Starting a guide
does not execute the direct command. The user or host operates the controls.
The runtime observes the app's own events and view state to determine the
next step. The user can take over, stop, or change course.

For a “show me” request, prefer guided mode. For an explicit request to work
without opening screens, use direct mode. If the route matters and intent is
unclear, clarify before acting. When a mode is unavailable, explain why and
offer supported alternatives. Never silently substitute a direct write for a
walkthrough, bypass a required confirmation, or repeat a save the user already
performed.

### Example walkthrough for `guides.createTodo`

| Step | What the user sees or does | Evidence before continuing |
| --- | --- | --- |
| 1 | Open **All** so the new task will be visible. | The list is active with the **All** filter. |
| 2 | Choose **New todo**. | The form is open and the **Title** field is ready. |
| 3 | Type “Buy coffee” in **Title**. | The field contains the intended value. A validation error pauses the guide. |
| 4 | Choose **Save** once. | The app reports the outcome of that submission. |
| 5 | Find “Buy coffee” in **All**. | The row corresponds to the saved ID, even if another task has the same title. |

If the user closes the form, stop and report where the flow ended. If the
save succeeds but the row fails to appear, report **saved, display unverified**
and offer to inspect the filter or refresh the view. Never create a second
item to repair missing visual feedback.

### Completion and recovery

A result identifies the operation, mode, request ID, status, and relevant
evidence. Suggested statuses are `pending`, `waiting_for_user`, `succeeded`,
`failed`, `cancelled`, and `unknown`. Include a reason and a useful next step
when work cannot proceed. Preserve any confirmed effects independently of the
overall status.

- A click, emitted event, or optimistic state change can precede a failure.
  Check the promised outcome using the app's own completion mechanism.
- Distinguish invalid input, unknown IDs, unsupported modes, missing permission,
  unmet conditions, and backend failures. Reject invalid requests before
  executing a command.
- Correlate updates with the specific request and target. If a timeout leaves
  the outcome uncertain, report `unknown` and reconcile before retrying.
  Prevent duplicate submissions while work is pending.
- A fresh read must reflect changes made by the user or another app feature.
  If the target or current place changed, reassess the next step.

### Checks specific to the original library examples

Keep these details in the relevant integration references as the project grows.

- **Morph.** A handshake is example input. Inspect actual data mappings,
  placeholders, helper chains, and snippets. Where the app offers preview,
  preserve object and array shapes and request rendering explicitly. A rendered
  string alone cannot confirm a mounted view changed.
  - **With the `vite-plugin-morph` extension.** Start with the readable
    `.morph` source. Inspect the HTML, placeholders, helpers, and optional
    JSON handshake together. Follow the component import to the render call
    and verify the data mapping there. Use the extension's skill for the file
    format and compilation, and Morph's skill for rendering semantics. Use
    accessible labels and stable item IDs in guides because generated CSS
    class names can change across builds.
- **Data Pool.** An API-backed read may initiate a fetch. Resolve promises,
  including mixed batches, and verify persisted changes separately from local
  updates.
- **Shortcuts.** Check the active context, note, registered handler, and
  expected event arguments. Observe the actual result of asynchronous work.
- **Cuts.** Use the scene lifecycle and its included Shortcuts integration.
  Check the resulting scene and parent path after navigation. A guard may have
  cancelled the transition even when the navigation call resolved.

## 8. Todo reference app

Build the ordinary app first, then apply the integration skill to it. This
tests whether the skill can retrofit an existing design. Use a small persistent
test backend so a successful write can be checked after reload and failures
can be reproduced. Use synthetic data with duplicate titles, completed items,
and due dates on both sides of a week boundary.

**Reference stack.** Use Morph with its Vite extension
`@peter.naydenov/vite-plugin-morph` for rendering, Data Pool for state,
standalone Shortcuts for interaction, and plain app commands for persistence.
Keep the list, row, and form readable in `TodoList.morph`, `TodoRow.morph`,
and `TodoForm.morph`. The extension compiles these files into Morph render
functions. The development agent can inspect the originals before compilation.

Use synthetic handshakes during development and set
`production.removeHandshake` to `true` for the sample. Keep any examples
needed by the operating agent in the lazy resources. A second exercise can
add a guarded Cuts scene to test portability without changing task IDs.

| Capability | Direct | Guided | Acceptance evidence |
| --- | --- | --- | --- |
| List and filter tasks | Query without changing the visible filter | Use **All**, **Open**, or **Completed** | Matching item IDs agree for the same filter. |
| Create a todo | Call `todos.create` | Follow the form walkthrough | One saved item survives reload. Blank titles fail through both routes. |
| Complete or reopen a todo | Call `todos.setCompleted` with the ID and desired state | Use that row's checkbox | Only the intended item changes. Filtered lists update correctly. |
| Count open tasks due this week | Call `todos.countDueThisWeek` | Unavailable | Count open items in the active list from Monday up to the following Monday in the app's calendar zone. Return the range and zone. No special widget exists. |

### Release checks for the reference integration

1. **Ordinary use.** With a cold cache, inspect the production build and
   network activity through startup, navigation, edits, and idle time. Verify
   no agent asset downloads, embedded descriptions, or agent subscriptions.
   Record the provisioning function's contribution to the initial bundle.
2. **Activation.** Request access twice concurrently. Verify one initialization
   per session, on-demand detail loading for split assets, clean teardown,
   and recovery from missing or incompatible resources.
3. **Portability.** Give a second agent or independent client only the host
   connection instructions. It can discover the tasks, read the app guidance,
   complete a task, and verify it without source access or provider-specific
   context.
4. **Direct work.** Save while the creation form is unmounted. Verify backend
   persistence, no navigation or hidden page load, and a fresh result after
   ordinary user edits. Check the query with no UI against known fixture data.
5. **Guided work.** Observe the real controls and saved row. Exercise user
   takeover, a cancelled flow, a changed filter, and a delayed response.
   Verify that neither the host nor the guide submits twice.
6. **Boundaries.** Exercise invalid inputs, denied access, stale targets,
   unsupported routes, backend rejection, and an ambiguous timeout. Inspect
   assets and returned values for unintended data. Check session invalidation
   on sign-out.
7. **Model knowledge.** With an empty list, discover the Todo model and its
   relationship to a list without fetching records. Verify that an agent can
   explain which fields creation accepts and distinguish an undated task
   from a result that omits the date. Check that the app rejects an attempt
   to supply a different `listId` through `todos.create`.
8. **Maintenance.** Change a model field and check that dependent queries,
   operations, and views are flagged for review. Change a control label in
   `TodoForm.morph`, rename an internal handler, and update a dependency.
   Verify that the refreshed guide uses the visible label and the public
   task IDs still work.
9. **Unfamiliar technology.** Give a development agent a Todo form built
   with a different UI technology and no specialized integration skill.
   Keep the same save command and behavior. Verify that the agent can
   preserve `todos.create` and its contract, adapt the guide to the new
   controls, and pass the same direct and guided checks.

## 9. Implementation status

The [README](README.md) covers installation and both development paths.
The [Todo app](examples/todo) implements format 1 with a browser connection,
a manifest, one split guide and a private generation record. Its local backend
assumes a single user. Production integrations need their own identity and
authorization checks. The [tests](tests) cover contracts and browser behavior.

The design also applies to hosts with other transports. A shared runtime
package, framework-specific integration skills and automatic selective
regeneration remain open until more integrations demonstrate the need.

### Starting references

These links help a development agent find the original examples. Resolve the
actual version used by each project before applying the guidance.

- [Morph](https://github.com/PeterNaydenov/morph) · [Skill](https://github.com/PeterNaydenov/morph/blob/main/skills/morph/SKILL.md)
  - [Vite extension for Morph](https://github.com/PeterNaydenov/vite-plugin-morph) · [Extension skill](https://github.com/PeterNaydenov/vite-plugin-morph/blob/main/skills/vite-plugin-morph/SKILL.md)
- [Data Pool](https://github.com/PeterNaydenov/data-pool) · [Skill](https://github.com/PeterNaydenov/data-pool/blob/master/skills/data-pool/SKILL.md)
- [Shortcuts](https://github.com/PeterNaydenov/shortcuts) · [Skill](https://github.com/PeterNaydenov/shortcuts/blob/main/skills/shortcuts/SKILL.md)
- [Cuts](https://github.com/PeterNaydenov/cuts) · [Skill](https://github.com/PeterNaydenov/cuts/blob/main/skills/cuts/SKILL.md)
