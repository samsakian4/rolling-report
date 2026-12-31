# rolling-report
The database is the Supabase project `foil-production` (`iejlvamdxbapveeiihoi`), shared with another app.

- This app owns only the tables and functions prefixed `rr_` (see `db/schema.sql`).
- Never alter, truncate, drop or seed any table without that prefix.
- `auth.users` is shared by both apps: do not delete users or add triggers on it.
- Project-wide Auth settings affect both apps; ask the owner before changing them.

## Working loop
Follow `LOOP.md`. Run `npm test` before committing.
