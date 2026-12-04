## Goes into

- [ ] `development` — a step (the usual case)
- [ ] `release/<x.y.z>` — a fix while a release is being tested
- [ ] `main` — a release or a hotfix only

## Step

Step <x.y> — <title> · Screens <S..> · Workflow <K1-xx>

## What changed

-

## Edge cases

- Covered by a test (IDs):
- Proposals built (IDs):
- Waiting for another team (IDs, and the team):

## How it was tested

- Sri's hand test: on the laptop / by pictures, in a cloud session
- Pictures: one of each screen at each of the four sizes (mobile, tablet, POS, desktop), attached below

## Checklist

- [ ] The base branch is right (a step never goes into `main`)
- [ ] Tests written first, seen failing, now green
- [ ] Every edge case of this step has its test, or is listed above as waiting
- [ ] `npm run check` green
- [ ] The screen shows the BRD example's numbers
- [ ] The right role sees the action; another role does not
- [ ] From step 1.4: the record shows its track; a turn shows for its holder and its passer, and for nobody else
- [ ] Empty, loading, error and no-signal states
- [ ] Screen check at the four sizes: targets 44 px (56 px on the POS), text 12 px, contrast 4.5 : 1, no internal codes, plain words, nothing runs off the side
- [ ] The pass stays in memory; nothing personal in logs or the console
- [ ] No secrets, no real data, no library outside Nihal's list
