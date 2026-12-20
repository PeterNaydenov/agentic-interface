# Agentic Interface

Let an AI agent use your web app the way you would explain it to a new
colleague: what the app is for, where things are, and how each task is done.
The agent stops guessing from screenshots. It goes straight to the app's own
actions, so tasks are fast and cheap, and it can still show you how to do
them yourself in the real interface.

**0.2.0** · 20 December 2026 · [MIT](LICENSE) · [Changes](CHANGELOG.md) · [Repository guide](REPOSITORY.md)

## The problem

Give an agent a link to a web app today and it starts investigating. It
takes screenshots, reads the page, guesses which button does what, clicks
and checks again. Every step costs time and tokens, and a small change in
the layout can break it. The app's authors already know all of this. The
agent just has no way to ask them.

## The idea

Agentic Interface works in three steps.

```mermaid
flowchart TB
  subgraph create["1 · Create"]
    direction LR
    source["App source code"] --> builder["Coding agent<br/>+ agentic-interface skill"] --> knowledge["Knowledge map<br/>+ bindings"]
  end
  subgraph publish["2 · Publish"]
    direction LR
    bundle["App bundle<br/><i>every visitor loads it</i>"] -. "optional,<br/>bound to this build" .- files["Knowledge files<br/><i>loaded only on request</i>"]
  end
  subgraph use["3 · Use"]
    direction LR
    person["Person"] -- "uses the UI<br/>as usual" --> app["Running app"]
    agent["Agent<br/>+ use-agentic-interface skill"] -- "reads the map,<br/>calls actions" --> app
    person <-. "together: asks, watches,<br/>takes over" .-> agent
  end
  create --> publish --> use
  classDef optional stroke-dasharray: 6 4
  class files optional
```

### 1. Create: the app is mapped once

A coding agent with the [`agentic-interface` skill](skills/agentic-interface/SKILL.md)
reads your project and writes down what it learns, the way an experienced
developer would brief a newcomer:

- **Things.** What the app works with, such as a task with a title, a due
  date and a done flag, and how those things relate.
- **State.** Where the live data is kept and how to read it correctly.
- **Places.** The screens and routes, what each one means, and the controls
  on them: buttons, fields, checkboxes.
- **Actions.** What can be done, what each action needs, which rules it
  follows and how to confirm it worked.
- **Guides.** The steps a person takes in the interface to do a task.
- **Views.** How the app presents its data, so an agent can show it to you
  in the same style.

The result is a set of knowledge files plus small bindings that connect each
action to the code your buttons already use. Same validation, same
permissions, same result. The agent also keeps a record of which source file
each fact came from. When the code changes, a checker points out exactly
which knowledge needs a refresh.

### 2. Publish: the knowledge ships with the app, but stays outside it

The knowledge files are built together with the app and carry the same build
version, so they always describe the app that is actually running. They are
deployed beside the app's bundle, not inside it:

- **Not loaded.** Ordinary visitors never download them and see nothing new.
  The page stays as light as before.
- **Optional.** The app works exactly the same without them. They are an
  extra way in, not a requirement.
- **Easy to find.** An agent finds them at a well-known address next to the
  app. An app can also keep them behind its login instead.

### 3. Use: a person, an agent, or both together

The same running app now serves three kinds of use:

- **A person alone.** Nothing changes. The app is used as always.
- **An agent alone.** The agent does tasks directly through the app's own
  actions, without clicking through screens.
- **Both together.** You and the agent share the same app. The agent
  demonstrates, guides or points while you watch, approve or take over at
  any moment.

To connect an agent, install the
[`use-agentic-interface` skill](skills/use-agentic-interface/SKILL.md)
once. Then tell it:

> Connect to https://your-app.example.com/

The agent loads the app's published map, tells you what it found and
what the app can do, and asks for your permission before it acts. From then
on it already knows the app. A typical request is a single call: no
exploring, no screenshots, no wasted tokens. The app itself checks every
request, so the agent can never do more than you could.

## How to ask: choose the flavour

The same task can be done in different ways. Your wording tells the agent
which one you want.

| You say | What happens |
| --- | --- |
| “Add *Buy coffee*”, “Mark Step 1 as done”, “Set the due date to Friday” | **Do it.** The agent performs the task directly through the app's own action, as fast as possible. The screen updates by itself. |
| “Show me how to add a task”, “Teach me how to…” | **Demonstrate.** A visible mouse pointer moves through the real interface, clicks the buttons and types into the fields, like a tutorial. The task is really done. Click or type at any time to take over. |
| “Guide me through adding a task”, “I'll do it myself” | **Guide.** The app highlights each control with a short hint and waits for you to act. You do the work, the app shows the way. |
| “Where is the filter?”, “Where do I add a task?” | **Point.** The app highlights one control and explains it. Nothing is clicked. |
| “Go to completed tasks”, “Open the settings” | **Navigate.** The app switches your screen to that place. |
| “Show my open tasks here”, “Draw me the list” | **Show in chat.** A read-only picture in the app's own style appears in the conversation. Your screen stays where it is. |
| “How many tasks are due this week?”, “Is Step 3 done?” | **Answer.** The agent reads the current data and replies in chat. |
| “Show me what deleting these would remove” | **Preview.** You see the effect first. Nothing changes until you ask. |
| “Undo that” | **Undo**, when the app offers it for that action. |

You can combine them: “Add *Buy coffee* and show it here”, or “Mark Steps 1
to 3 as done and open the completed list.” Each combination still takes a
single request when the app supports it.

## Working together in the same app

You and the agent share the app. Keep using it as usual while you talk.

- **You stay in control.** The app asks you to approve the connection in its
  own window. You can disconnect the tab or revoke access at any time.
- **The agent sees what you did.** Before answering “what's left?” or
  “is it done?”, the agent reads the current state, so a task you completed
  by hand is not missed.
- **Selections count.** Highlight items in the app and say “finish these”.
  The agent works on exactly what you selected, never on everything.
- **The connection lasts.** It survives reloads and app updates until you
  close the tab, disconnect or end the session. When the app is updated, the
  tab reloads by itself, or waits for you if you have unsaved input.

## Get started

Both skills work with any agent that supports skills. Install them once in
your agent's global skills folder and they are available in every project.
From this repository's root:

```sh
SKILLS=/path/to/your/agent/skills
mkdir -p "$SKILLS"
cp -R skills/use-agentic-interface skills/agentic-interface "$SKILLS/"
```

If your agent has no skills folder, point it to each skill's `SKILL.md`.

### Use an app that offers it

The operating skill (`use-agentic-interface`) belongs in the global folder
only. It works for any app at any address and keeps nothing about a
particular project. Say “Connect to” followed by the app's address.

### Add it to your own app

With the creation skill (`agentic-interface`) installed globally, open your
project and ask your coding agent to start with one real task.

> Use the agentic-interface skill to add agent access to saving a customer.
> Reuse the existing save path and keep its rules and visible behavior. Add a
> guide for the form. Generate the knowledge files and tests.

Any framework works. The skills install nothing and need no AI provider, npm
runtime or remote service: the agent writes the integration into your
project, and you review it like any other change. Your app never loads
anything from the skill folder. Add more tasks one at a time. The
[repository guide](REPOSITORY.md#add-to-an-existing-project) covers new
projects, headless apps and the checker.

**A copy in the project is optional.** You don't need it if the skill is
installed globally. Add one when you want:

- **Teammates and CI** to get the skill with the repository, without
  installing anything.
- **A fixed version.** Your knowledge files were generated with one version of
  the skill. A project copy keeps that version until you choose to upgrade,
  even if your global copy changes.
- **Project-specific changes** to the skill, kept with the project.

```sh
APP=/absolute/path/to/your-app
mkdir -p "$APP/.agents/skills" && cp -R skills/agentic-interface "$APP/.agents/skills/"
```

### See it in action

The repository includes Daybook, a small to-do app that was made agent-ready
with the creation skill alone. It is only a demonstration. The real test is
your own project. Daybook is a separate project in
[`examples/daybook`](examples/daybook/README.md) with its own dependencies. The root scripts install and start it.

```sh
npm run setup
npm run dev
```

Then tell your agent “Connect to http://localhost:5173/”, approve the request
in the app, and try the phrases from the table above.

The same app also exists in plain React, in
[`examples/daybook-react`](examples/daybook-react/README.md). A fresh agent
made it agent-ready from the two skills alone, without seeing Daybook's agent
code, and the same agents and scripts work with both. The
[benchmark](examples/benchmark/README.md) compares the two stacks on size,
load, memory, interactions and agent operations.

## Safe by design

- **Knowledge is not access.** The published map only describes the app.
  Reading data or changing anything needs your approval and the app's
  normal permissions.
- **The app decides.** Every request goes through the app's own checks. The
  agent can't bypass validation or reach hidden data.
- **Nothing private is published.** The map contains no records, passwords
  or user data, and the app owner reviews what it contains.
- **No new dependencies.** The skills are plain instructions and small
  scripts with no packages of their own. The integration is ordinary code
  written into your project, which you review like any other change. No
  library, SDK or remote service is added to your app, so there is no new
  third-party code to trust, update or patch.
- **No new way around your rules.** Agent requests reuse the actions your
  interface already calls, with the same validation and permissions. The
  only new entry point is the agent connection itself, and it opens only
  after you approve it.

See [security and privacy](SECURITY.md) for details.

## Learn more

- [Repository guide](REPOSITORY.md): installation details, the checker, the
  Daybook example and calling the app from code.
- [Knowledge format](skills/agentic-interface/references/resources.md) and
  [runtime contract](skills/agentic-interface/references/runtime.md): what
  the knowledge files contain and how an app answers an agent.
- [Creation skill](skills/agentic-interface/SKILL.md) and
  [operating skill](skills/use-agentic-interface/SKILL.md).
- [Daybook](examples/daybook/README.md), the example app, and its
  [React version](examples/daybook-react/README.md).
- [Benchmark](examples/benchmark/README.md) and its
  [latest results](examples/benchmark/RESULTS.md).
- [Changelog](CHANGELOG.md), [migration guide](MIGRATION.md) and
  [contributing](CONTRIBUTING.md).



## Credits
'agentic-interface' was created and supported by Peter Naydenov.



## License
'agentic-interface' is released under the [MIT License](LICENSE).
