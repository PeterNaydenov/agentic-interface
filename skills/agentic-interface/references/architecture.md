# Mapping a task to application code

Pick an outcome that a person can recognize. For each task record who can
perform it, what input identifies the target, what changes, what can fail
and how the application knows the result. Inspect the same path for reads
that have no screen. Never infer a permission from a visible button.

## Starting fresh

- Define public data in terms the user understands. Keep the authoritative
  validation and authorization in the application and its backend.
- Give commands explicit inputs and a result correlated to this request.
  Prefer setting the desired state over toggling an unknown state.
- Give controls stable accessible names and associate repeated rows with item
  identities. Expose meaningful errors, loading and cancellation in the UI.
- A library can document its public lifecycle, data contracts, events, examples
  and failure cases in a versioned skill. It need not depend on this project.

## Retrofitting

Trace the submit handler before changing it. Keep input reading, focus and
visual feedback in the component. A reusable command can accept the validated
intent, call the same save service, update the existing store and return a
receipt. Invoke it from the form and from the optional direct binding. Avoid
a second store, bypasses of business rules, or mounting an invisible form.
If saving requires a visible confirmation, expose just the guided path until
the app supports another approved route.

## Update only the affected view

After a save, let the app notify its existing view with the changed record
or ID. Use the framework's own update mechanism. Preserve unaffected nodes,
drafts and focus. Recheck the current filter when the save finishes. Update
totals even when the changed record is outside the visible selection.

With Morph and its Vite extension, look for a named placeholder in the
original template. For example, Daybook uses `{{ items : [], rows : rows }}`.
The helper renders each item with the compiled row template. The final
`rows` names the placeholder.

```js
TodoList('render', { items })
TodoList('snippets:rows', { items: [item] })
```

The second call returns just the row markup. Reuse it for a browser insert
or a detached chat fragment. Keep the same data preparation, dependencies
and escaping as the full render. Publish a narrow view contract accepting a
record ID. Keep the snippet name inside the binding. Test that the fragment
matches the corresponding part of the full template, including hostile text.

## Unknown frameworks

Locate the state owner, transformation from stored data to visible data,
lifetime of handlers, and reliable completion signal. Follow imports and
observe a running example. A computed label can be useful knowledge without
being editable. A template's demo input does not establish a model schema.
Use the framework's own extension points. Add a specialized skill only for
repeatable techniques that the general workflow and library docs miss.

## Shared commits and local views

Route all writers through the application's validation and persistence path.
Publish an authorized revision after commit. Reconcile on subscription,
gaps and reconnect. Ignore late reads and avoid applying your own changes
twice. Preserve each view's filters, focus, selection and unsaved work where
still valid. Invalidate stale selections when the selected records change.
Ordinary synchronization must work with agent support disabled.
