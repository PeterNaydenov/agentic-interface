# Contributing

Use Node.js 24 or later. The skills have no dependencies. The Daybook
example in `examples/daybook` is a separate project with its own `package.json`
and lockfile. From the repository root, run `npm run setup` once, then
`npx playwright install chromium --only-shell` inside `examples/daybook`. Work on
a branch and run `npm test` before submitting changes. Root scripts forward
to the example.
Tests create disposable lists. Keep personal data and generated builds out
of Git.

## Changing the integration

- Keep the skill portable. Put a recurring library-specific technique in
  a focused reference. A new task should include a way to verify completion.
- Update the manifest, guides and runtime together. Track relevant inputs
  and reasons in [the evidence record](examples/daybook/evidence.json).
  `npm run check` lists stale sources and their affected IDs.
- Review affected contracts and run the relevant tests before accepting new
  evidence. Run `npm run check -- --record` to refresh hashes, inspect the
  diff, then run `npm test`. Never refresh evidence automatically.
- Add changes under an **Unreleased** heading at the top of the
  [changelog](CHANGELOG.md). Describe the resulting features and limitations.
  Document incompatibilities and rollback steps in the migration guide.
- When changing the skill, try it on an unfamiliar app with a clean client.
  Verify both ordinary behavior and the generated integration.

## Cutting a release

1. Select the semantic version and run `npm version X.Y.Z --no-git-tag-version`
   at the root and in `examples/daybook` to update both packages and Daybook's
   lockfile. Match the version in the development skill's
   metadata, the README and the repository guide.
2. Set Daybook's manifest `appVersion` to `X.Y.Z` and update the
   manifest and split resource build IDs to
   `daybook-X.Y.Z`. Vite reads the package version. Check inspected dependency
   versions, review the evidence and refresh its hashes.
3. Check the compatibility table, run `npm run setup` and `npm test`, and inspect
   the production assets for accidental disclosure.
4. Verify that the annotated `vX.Y.Z` tag identifies the tested release
   commit before pushing it. Publication and pushing tags are separate
   maintainer actions.
5. Once the maintainer confirms publication, replace **Unreleased** in the
   changelog with the version and date, and update the status line in the
   README, the repository guide and the migration guide's compatibility table.
