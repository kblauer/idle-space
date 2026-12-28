# Idle Space

Commands, layout and design rules are in `README.md`. Follow its design rules in every gameplay change.

- Before pushing: `pnpm lint && pnpm typecheck && pnpm test`. For anything that affects the running game, also `pnpm stack:up && pnpm e2e`.
- Never commit to `main`. Work on a branch and open a PR; merging deploys to the live site.
- The GitHub repo is public.
- Stay on TypeScript 6 until `typescript-eslint` supports 7.

## CLAUDE.md files

Keep them minimal. Add a line only if its absence would cause a mistake and the code, its comments or `README.md` don't already show it. Put it in the deepest folder it applies to, and update or delete lines that a change makes wrong.
