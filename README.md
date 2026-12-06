# office-ui

The web app of the Chairman's Office documents app. It talks only to `office-server`.

It is built in the UOS framework and stack (the same as `kitchen-ui`). The rules are in `CLAUDE.md`.

## Run it on the laptop

1. Start `office-server` first (see its README): `npm run db:up`, `npm run db:reset`, `npm run dev`. It listens on port 3000.
2. Here: `npm ci`, then `npm run dev`. Open http://localhost:5173.
3. Pick a made-up person on the first page. Babu is office staff, Anand is the records owner, Ms Farah is the admin, Dr Iyer is the Chairman.

## What is here so far

| Screen | What it does |
|---|---|
| Businesses, and a Business | The Businesses open to you, and the Matters of one |
| A Matter | Its papers, room by room |
| Search | One box over titles, tags, the words inside Word, Excel, PowerPoint and text files, and the registers |
| Inbox | Drop a file, look in the shared account, file a paper with its title, Business, Matter and kind |
| A paper's file card | Its versions, Mark Final (a revision or a correction), withdraw, a clean copy for outside, where each final went, the tags |
| Register | The inward and outward registers: write a line, add their number, strike a wrong line |
| Sign in | Login name and password, the first password changed at once, an authenticator app's code |
| Your sign-in | Change your password; set up the authenticator app |
| Logins | The admin gives, resets and switches off logins |
| Keep the list | Add and rename a Business (admin and records owner) |
| People and roles | Give and end a role |
| History | Who did what, and when |
| Test bench | Development only: plays Word saving on the shared account |

Not built yet: print and QR, mail, the Microsoft side.

## Checks

`npm run check` runs the format check, the linter, the type check and the tests.

## Going live

Build with the API's address under the same site: `VITE_API_URL=/api npm run build`, and copy `dist/` to the web
server. The full steps are in `office-server/deploy/GO_LIVE.md`.
