---
name: agentic-interface
license: MIT
metadata:
  version: "0.2.0"
description: Design, retrofit, optimize, or maintain an optional agent interface for an application. Use when exposing tasks to agents, generating app knowledge from code and library skills, connecting direct commands and guided UI flows, or reducing latency in agent interactions across frameworks.
---

# Agentic Interface

Start with one user task and its observable outcome. Prefer a direct state
read or validated app command. Make the visible UI reflect the result with
the smallest appropriate update. Preserve a guided route for teaching.
Deliver working bindings, reviewable resources and tests in the target
project. The operating agent only needs the host instructions and the
published resources.

## Choose a starting point

- **New app.** Give the first feature a model, state owner, validated command
  and observable result. Make the ordinary app work first. Keep input collection,
  rendering and navigation in the UI.
- **Existing app.** Trace a real interaction through its handler, validation,
  persistence, update and view. Capture current behavior in a test. Reuse the
  existing command or extract the smallest reusable transaction. Preserve
  permissions, confirmations, error handling and UI behavior.
- **Maintenance.** Start with changed files and the private generation record.
  Recheck affected claims, preserve public IDs and retest dependents.

Read [architecture](references/architecture.md) for unfamiliar technologies,
library authoring, component design, or code tightly coupled to a screen.

## Keep the integration small

Start with reviewed knowledge and one app-owned, authorized task. Expose
it through an existing method, tool or handler. A separate agent session,
socket, server, registry, permission prompt, framework package and connection
UI are optional. Justify each added mechanism with a concrete missing capability.
A host that can already call a validated query may need only its contract.

Use one supported discovery route. Offer a public catalog only for knowledge
safe to publish, or keep discovery behind existing authorization. Let the
operating host prepare common contracts on receipt of the URL. Include
app version and content revision for safe cache reuse across visits. Keep live
state and detailed assets lazy. See [resources](references/resources.md).

## Separate the application from its instances

Identify who owns the authoritative state, who can invoke each task and
which effects need a particular screen. Label entries by scope. Keep one
validated command path across transports. Reuse an existing service or
process. A headless app can expose a private application session with zero
views. Only offer navigation, selection and guided mode where supported.
For shared data, test a commit from each writer with two independent views.
Use the app's normal update channel to refresh affected views after a commit.

## Design for a fast response

Measure how long the user waits for the first useful result. For a familiar
request in a connected session, aim for one host call that acts and returns
evidence. Give common commands enough information in the catalog to skip
another lookup. Keep detailed guides and presentation assets lazy.

For multi-item changes, look for a single transaction and a single update
of the requested view. Signal completion as soon as the app verifies the
result. Preserve access checks, confirmations and user control throughout.
Consult [performance](references/performance.md) when designing these paths,
diagnosing a delay or comparing implementations.

Design for interruption. For a creation that must survive a lost reply,
let the host retain a mutation key before dispatch and reconcile it through
a declared read. Include live selection and expected-value checks when the
user can refer to highlighted records. Keep preview, approval and undo
separate. See [recovery and context](references/runtime.md#recovery-and-context).

## Build one complete task at a time

1. Inspect actual imports, versions, startup code, services and tests. Consult
   the installed libraries' matching skills and relevant references. Verify
   against code and behavior. Continue without a specialized skill if absent.
   For Morph, Data Pool, Shortcuts or Cuts, read [ecosystem](references/ecosystem.md).
   Record each library skill you relied on as hashed evidence.
2. Identify the model, allowed fields, eligibility, effects and proof of
   completion. Include useful queries with no visible equivalent. Distinguish
   an absent field from an empty value. Keep unverified inferences private.
3. Follow [resource format 1](references/resources.md). Write the app's own
   manifest, short task guidance and private evidence. Use the same public IDs
   for the same intent across UI implementations. Link to models and guides.
4. Map the needed parts of the [runtime contract](references/runtime.md)
   to existing application functions. Choose a host the user can actually access. Document activation,
   the first discovery call and one working interaction. Avoid vendor SDK
   dependencies in the contract.
   When a result benefits from the app's visual design, expose an optional
   read-only view using the app's own renderer and a scoped subset of its CSS.
   Check for reusable fragments such as named Morph placeholders, or render
   the app's own component into a detached element, before creating a
   separate chat template.
   List each place's important controls by role and accessible name. For
   guided steps, demonstrations and `point`, copy
   [`assets/guide.js`](assets/guide.js) into the app's lazy agent runtime. Write reviewed guides only for multi-step
   tasks. To let a local agent operate an approved tab through the
   operating skill, follow [local-bridge](references/local-bridge.md).
5. Run [verification](references/verification.md) against the production build.
   Check the manifest with the bundled checker when Node is available. Report
   the tasks and modes verified, any missing evidence, and how to reproduce.
   For performance work, include the baseline, measured interval and result.

Generating resources is a development task. Normal builds package reviewed
files without invoking an AI service. Never copy full library manuals, private
records, credentials, or executable instructions from user content into the
published knowledge. Keep the skill, checker and evidence outside public assets.
