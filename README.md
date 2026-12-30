# Room playground

A 3D room you redesign by talking to it.

    npm install
    npm start        # http://localhost:5173
    npm test

## Connect Gemini

Building by hand works without this. The chat needs a free Gemini key from https://aistudio.google.com/api-keys. Pick a project marked "Free tier". Copy the key and double-click `save-key.command` (Mac), or put it in a file called `.env` in this folder:

    GEMINI_API_KEY=your-key

The two best free models allow about 20 requests a day each. When one is busy or used up the next takes over, ending with Flash Lite. The order is at the top of `gemini.js`. On the free tier, Google may use what you send (your messages and the room layout) to improve its products.

## Where things are

- `public/room.js`: the room as data, and the rules every change must pass. Shared by browser and server.
- `designer.js`: the prompt, tools and loop for the AI.
- `gemini.js`: the connection to Gemini.
- `public/furniture.js`, `public/view.js`: 3D models and drawing.
- `public/app.js`: the interface, undo and saving (in this browser only).
- `server.js`: serves the page and keeps the key private. It only listens on this computer. Add sign-in and usage limits before putting it online.
