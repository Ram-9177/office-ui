# office-ui — the web app of the Chairman's Office

The web app of the Chairman's Office documents app. It talks only to `office-server`.
It is built in the UOS framework and stack, the same as `kitchen-ui`.
What each screen must do: the plan in `../office-server/docs/Plan_Chairmans_Office_Document_System.md` and the build plan in `../office-server/docs/build-plan/`.

## Workspace rules — read first

The rules for the whole build (the ten laws, how a batch runs, when to stop and ask Sri, the branches) are in `../office-server/docs/WORKSPACE_RULES.md`. Read that file before any work here.
If `office-server` is not in this session, stop and ask Sri to add it.

## Stack — use only these; ask Sri before adding anything else

- Node.js 20 LTS, npm with the lockfile committed; TypeScript 5 in strict mode; ESLint 9 + Prettier 3 + Husky
- React 19 · Vite · React Router 7 · TanStack Query 5 with axios for calls · Tailwind CSS 4 · lucide-react icons
- Vitest with React Testing Library
- Tiptap 3 (`@tiptap/*`) for the office's own editor only (Sri's yes, 11 Dec 2026, for Nihal's review)
- Our own small components. No other UI kit.

## Sign-in

- In development only, a **dev page** lets you pick a made-up person and gets a pass from the server. It is served only in development and never ships. It is no login form: there is nothing to type.
- The office's own sign-in is batch 6 and is not built. A build says so on its first page.
- **Keep the pass in memory**, never in `localStorage` or `sessionStorage`. Send it on every call as `Authorization: Bearer <pass>`.
- **On `401`**, sign the person out and send them back to sign in.
- **Development-only code** hangs on `__OFFICE_DEV_SERVER__`: true under `npm run dev` and in the tests, false in every build. Never use `import.meta.env.DEV` or `PROD` for it.

## Screens

- Menus come from what the role in use may do, never from a role's name. The "Working as" box lists each role with its scope; the next act is stamped with the role chosen.
- The server decides what a person may see and do. The screen only hides what the server would refuse; it is never the guard.
- A refusal is shown in the server's own words.
- Never work out a state in the browser: Draft, Final, the revision number, "changed since the stamp", the names of files. The server does; the screen shows.
- A clean copy for outside never shows a revision number, a date stamp or the word Final in its name (law 7).
- Every screen has an empty, a loading, an error and a no-signal state, and exactly one `h1` and one `main`.
- Every list is paged, as the API pages it.
- Colours and type come by name from `src/index.css`: paper, card, ink, muted, line, accent, and the stamp and pencil marks. System fonts only: nothing is loaded from another site.
- Flows and buttons first; the look comes in a later pass (Sri's ruling for Kitchen, kept here).

## The screen check — every screen

1. Tap targets at least 44 × 44 px.
2. Text at least 12 px; contrast at least 4.5 : 1.
3. Words an office assistant understands. An error says what happened and what to do next.
4. Nobody sees what their role may not see. A limited Business shows its papers only to the people named.
5. Times in India time; a day as "3 Dec 2026".
6. A colour never stands alone: the words say Draft, Final, Withdrawn.
7. All of the above at 390 × 844, 1180 × 820, 1366 × 768 and 1440 × 900.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | start the web app on the laptop (Vite), with `office-server` on port 3000 |
| `npm test` | run the screen tests |
| `npm run check` | format check, lint, type check and all tests |
| `npm run build` | make the build that ships (no dev page, no bench) |

## Tests

- Each screen's tests run at the four sizes: wrap them in `atEachSize` (`tests/support/sizes.ts`).
- `tests/support/api.ts` plays the server. The tests check what is sent and what is shown.
- jsdom lays nothing out, so every screen is also walked in a real browser from outside the repository.

## Git

The same rule as `office-server`: `main`, `development` and `release/x.y.z` stay; work is on `feat/batch-<n>`; never commit or push straight to the three; never skip the hooks; never force-push. No secret in Git.
