# State and tasks

Last updated: 2026-12-30. Update this file whenever something here changes.

## Now

The app works and runs locally. Nothing is half-finished. All 22 tests pass.

## Done

- [x] 3D room with overview, walk-through and top views, and day, evening and night light
- [x] Editing by hand: add, drag, resize, recolour, undo and redo, saved in the browser
- [x] AI chat: changes, suggestions to flip between, palette and full redesigns
- [x] Gemini free tier, moving between three models when one is busy
- [x] Room size, doors and windows, by hand or by chat
- [x] Build a room from up to 4 photos, with optional measured sizes
- [x] README and public GitHub repository

## Not tested yet

- [ ] **Real room photos.** Photo mode has only been tried on pictures taken inside the app's own 3D view.
- [ ] **Photo mode on the better models** (`gemini-helium`, `gemini-3.8-flash`). Both were overloaded, so every photo result came from `gemini-3.5-flash-lite`.
- [ ] Setting up from a fresh clone by following the README
- [ ] iPhone HEIC photos in Safari. Chrome may not open them; the app then asks for a JPEG.

## Known limits

- Photo mode gives a first draft. In the last test it found 9 of 10 items, but put the bed and door on the wrong walls and guessed 4 m for a 4.8 m wall. Results vary between runs.
- When Gemini is busy, a photo build can take over a minute.
- Rooms are rectangular only. Window and door heights are fixed.
- A room is saved in one browser only; there is no export or sharing.
- When the room grows, furniture follows its wall, but a chair in front of a desk stays where it was.

## Next, if the user wants it

None of these has been asked for. Check first.

- [ ] Try real photos, then adjust `PHOTO_TASK` in `designer.js` based on what goes wrong
- [ ] Choose a licence (there is none, so others have no clear permission to reuse the code)
- [ ] Before putting it online: sign-in and usage limits, or strangers could use up the key

## Decided

- **No iPhone app or LiDAR scan.** It was started, then dropped at the user's request. Do not bring it back unless asked.
- **For exploring ideas only:** no shopping or product links.
- **Gemini, not Claude,** because the user has no Claude API access and wants a free key.
- **Photos become editable room data,** not a photogrammetry or splat model, so that each item can still be changed.
