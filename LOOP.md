# Loop configuration

Adapted from [cobusgreyling/loop-engineering](https://github.com/cobusgreyling/loop-engineering) (MIT), minimal-loop starter.

**Goal:** keep this app correct and safe: find what is broken or risky, report it, fix only what the owner asks for.

**Level: L1 (report only).** Nothing runs on a schedule. Start a run by asking the agent: `run loop-triage`.

| Step | Who | What |
|------|-----|------|
| Check | GitHub Actions (`ci.yml`) | `npm test` + build on every push to `main` |
| Triage | `loop-triage` skill | reads `STATE.md`, recent commits and CI, updates `STATE.md` |
| Fix | implementer agent | only items the owner picked, smallest change |
| Verify | `loop-verifier` agent (separate from implementer) | tries to reject the change |

## Always needs the owner's yes
- Publishing to `gh-pages` (the live app)
- Any database migration or data change
- Changes to sign-in, permissions, `db/`, `src/config.js` or the workflows

## Never
- Touch tables without the `rr_` prefix (see `CLAUDE.md`)
- Put secrets, codes, e-mails or production data in this public repo, including `STATE.md`
- Disable or weaken a test to make a change pass
