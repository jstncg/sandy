# Rules

- `PROMPT.md` is the brief. Follow its phases in order.
- Read `STATUS.md` before any work and update it after. Reread it after every compaction.
- You can't make images. Ask for them in `REQUESTS.md` as exact GPT Image prompts.
- No runtime libraries. Dev-only tools are fine if nothing from them ships.
- Critics judge real screenshots of the running build against `refs/locked/`, not the code.
- `node tools/test.mjs` runs every check (`--list` to see them). A behavior fix gets a `tools/e2e-*.mjs` or
  `tools/check-*.mjs` test that fails without it; `tools/lint.mjs` is for repo rules. Don't add rules to docs.
