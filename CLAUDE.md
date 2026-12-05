# Working on Sandy

- Read `docs/DESIGN.md` first.
- No runtime libraries. Dev-only tools are fine if nothing from them ships.
- `node tools/test.mjs` runs lint, the build and the core suites (`--all` for everything, `--list` to see them).
- A behavior fix comes with a `tools/e2e-*.mjs` or `tools/check-*.mjs` test that fails without it. Repo rules go in
  `tools/lint.mjs`, not in docs.
- Never reset the leaderboard. Keep secrets and personal details out of the repo; it's public.
