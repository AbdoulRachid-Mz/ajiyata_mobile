# BLOCKERS

## Active blockers
- **Lint/format tooling**: eslint/prettier/typescript-eslint/globals not installed in `node_modules` (bun install of those deps was attempted but not completed on our side). Configs are prepared (`eslint.config.mjs`, `.prettierrc`, `.prettierignore`); re-run install to complete.
- **Drizzle-kit CLI sanity**: not verified (bin not directly reachable).

## External / owner-action blockers (do not bypass)
- Android/iOS release signing credentials not provided/confirmed.
- Firebase env files/secrets/real iOS Google URL scheme not confirmed.
- No authorization for production Firebase rules deploy, credential rotation, or store submission.

## Constraints
- Pre-existing dirty Git state must be preserved (do not reset/clean).
- No destructive data operations.
- Migration 0003 (`drizzle/0003_identity_link.sql`) must be validated on a test DB before any production use.
