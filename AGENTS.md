# office-ui: rules for any coding agent (Antigravity, Gemini, Claude)

The web app of the Chairman's Office documents app. It talks only to `office-server`.

**Read before you change anything:**

1. `CLAUDE.md` here: the stack, sign-in, screens, the screen check, tests. Every line applies to you.
2. `../office-server/AGENTS.md`, and the files it lists: the workspace rules, where the build stands, and
   the handover (`../office-server/docs/HANDOVER_ANTIGRAVITY.md`).

@CLAUDE.md

## The rules that are broken most easily

- The server decides what a person may see and do; the screen only hides what the server would refuse.
  Never work out Draft, Final, a revision or a file's name in the browser.
- The pass stays in memory only: never `localStorage` or `sessionStorage`.
- Development-only code hangs on `__OFFICE_DEV_SERVER__`, never on `import.meta.env`.
- Every screen: one `h1`, one `main`; empty, loading, error and no-signal states; 44 px targets; text
  at least 12 px; tested at the four sizes with `atEachSize` (`tests/support/sizes.ts`).
- A refusal is shown in the server's own words.
- No new library without Sri's yes. System fonts only: nothing loaded from another site.
- One branch per batch (`feat/batch-<n>`); `npm run check` green before every commit; never `--no-verify`.
- At the end of a batch, break the screens on purpose with `scripts/break.sh`, one change at a time.

Write to Sri in plain, simple English.
