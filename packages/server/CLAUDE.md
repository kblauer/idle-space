# Server

- Import from `@colyseus/core` and `@colyseus/ws-transport`. The `colyseus` umbrella package pulls in a git dependency that package managers may block.
- `@idle/*` packages belong in `devDependencies` because esbuild bundles them. npm packages used at runtime belong in `dependencies`.
- Define synced state with `schema()`, not decorators.
- After editing `src/db/schema.ts`, run `pnpm db:generate`. Never edit a migration that has been pushed.
