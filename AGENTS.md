# Guide for AI agents

Room playground: a 3D room at real size that people redesign by chatting, or build from photos. `README.md` explains it for users. **Read `TASKS.md` for what is done, what is not and what is untested, and update it in the same commit as any change that affects it.**

## Commands

    npm install
    npm start                 # http://localhost:5173
    PORT=5199 npm start       # second copy, for testing
    npm test                  # no network or key needed

Node 22+, plain JavaScript modules, no build step. Three.js is the only dependency. Restart the server after changing `server.js`, `designer.js`, `gemini.js` or `public/room.js`; for other files in `public/`, refresh the page.

## How a request flows

1. `public/app.js` posts the room, message, history and any photos to `/api/chat`.
2. `server.js` checks the input and calls `runTurn` in `designer.js`.
3. `designer.js` holds the prompt, the tools and the loop. The model edits a copy of the room through tools; each accepted edit is streamed back as a JSON line (`text`, `room`, `options` or `error`). Rejected edits go back to the model as errors.
4. `gemini.js` talks to Gemini over plain `fetch` and moves to the next model when one is busy, slow or out of allowance.
5. `public/view.js` and `public/furniture.js` draw whatever the room data says.

## Room data and rules (`public/room.js`)

- Metres, with the origin at the room centre: +x is east, +z is south. `w` is west to east, `d` is north to south.
- Rotation is the way the front faces: 0 south, 90 east, 180 north, 270 west. Something with its back to the east wall is therefore 270. Prefer passing `wall`, which sets this correctly.
- Every edit, by hand or by AI, goes through `change()`. It returns a new room or throws `RoomError`, and never alters the one it was given. Put new rules there, not in the prompt or the interface.
- `reshape()` and the `shape` action may leave furniture in the way; `problems()` lists what is wrong.
- Browser and server share this file, so it must not use browser-only or Node-only features.

## Photo mode (`photos` in `runTurn`)

- Starts from an empty room. Sizes the user typed (`known`) override the model's estimates.
- The wall facing the camera in photo 1 is north; if photo 1 shows a corner, the left wall is north.
- Items that clash move to the nearest free spot (`changeNearby`), to save requests.
- `PHOTO_NEEDS` makes fields required and `notes` makes the model write down what it sees first. Both were added because the small model skipped colours and mixed up walls.
- A finished draft is kept if a later correction fails. In normal chat, a failed turn puts the old room back.

## Do not break

- **Key safety:** the Gemini key lives only in `.env`, which git ignores. Never print, log or commit it, or send it to the browser. Ask the user to save it themselves with `save-key.command`. The user wants the free tier only.
- **Server safety:** it listens on 127.0.0.1 only and checks the Host header, content type and body size. Keep all of these.
- **The user's room:** it is saved in their browser's `localStorage` under `room-playground`. Test in a separate browser profile, or you will overwrite it.
- **Free allowance:** it is small, so use the fake `generate` in `designer.test.js` where you can and real requests sparingly.
- Return Gemini's `parts` unchanged on the next request; it rejects requests with missing thought signatures.
- This repository is public. Keep personal details and real room photos out of it.

## Style

Smallest change that fully works. No new dependencies, frameworks or build step without asking. Comments say why, not what. Text shown to users is plain, short and in British English. New logic gets a small test.
