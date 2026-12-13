# Contributing

Use Node.js 24 or later. Run `npm ci` and `npx playwright install chromium
--only-shell`. Work on a branch and run `npm test` before submitting changes.
Tests create disposable lists. Keep personal data and generated builds out
of Git.

## Changing the integration

- Keep the skill portable. Put a recurring library-specific technique in
  a focused reference. A new task should include a way to verify completion.
- Update the manifest, guides and runtime together. Track relevant inputs
  and reasons in [the evidence record](examples/todo/evidence.json).
  `npm run check` lists stale sources and their affected IDs.
- Review affected contracts and run the relevant tests before accepting new
  evidence. Run `npm run check -- --record` to refresh hashes, inspect the
  diff, then run `npm test`. CI must never refresh evidence automatically.
- Include user-visible changes under **Unreleased** in the changelog.
  Document incompatibilities and rollback steps in the migration guide.
- When changing the skill, try it on an unfamiliar app with a clean client.
  Verify both ordinary behavior and the generated integration.

## Cutting a release

1. Select the semantic version. Use `npm version X.Y.Z --no-git-tag-version`
   to update the package and lockfile. Match the metadata in
   `skills/agentic-interface/SKILL.md` and the README.
2. Update the Daybook manifest and split resource build IDs to
   `daybook-X.Y.Z`. Vite reads the package version. Check inspected dependency
   versions, review the evidence and refresh its hashes.
3. Date the changelog, update the compatibility table, run `npm ci` and
   `npm test`, and inspect the production assets for accidental disclosure.
4. Commit the release and create an annotated `vX.Y.Z` tag on the tested
   commit. Publication and pushing tags are separate maintainer actions.
