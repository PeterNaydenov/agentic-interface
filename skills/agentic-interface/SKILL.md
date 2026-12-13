---
name: agentic-interface
license: MIT
metadata:
  version: "0.1.0"
description: Design, retrofit, or maintain an optional agent interface for an application. Use when exposing app tasks to AI agents, generating app-specific knowledge from code and library skills, or connecting direct commands and guided UI flows. Works with new or existing projects across frameworks.
---

# Agentic Interface

Start with one user task and its observable outcome. Deliver working app
bindings, reviewable resources and tests in the target project. The operating
agent only needs the host instructions and the published resources.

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

## Build one complete task at a time

1. Inspect actual imports, versions, startup code, services and tests. Consult
   the installed libraries' matching skills and relevant references. Verify
   against code and behavior. Continue without a specialized skill if absent.
2. Identify the model, allowed fields, eligibility, effects and proof of
   completion. Include useful queries with no visible equivalent. Distinguish
   an absent field from an empty value. Keep unverified inferences private.
3. Follow [resource format 1](references/resources.md). Write the app's own
   manifest, short task guidance and private evidence. Use the same public IDs
   for the same intent across UI implementations. Link to models and guides.
4. Implement the [runtime contract](references/runtime.md) with existing app
   instances. Choose a host the user can actually access. Document activation,
   the first discovery call and one working interaction. Avoid vendor SDK
   dependencies in the contract.
   When a result benefits from the app's visual design, expose an optional
   read-only view using the app's own renderer and a scoped subset of its CSS.
5. Run [verification](references/verification.md) against the production build.
   Check the manifest with the bundled checker when Node is available. Report
   the tasks and modes verified, any missing evidence, and how to reproduce.

Generating resources is a development task. Normal builds package reviewed
files without invoking an AI service. Never copy full library manuals, private
records, credentials, or executable instructions from user content into the
published knowledge. Keep the skill, checker and evidence outside public assets.
