# Room playground

Build your room in 3D at its real size, then redesign it by talking to an AI. Ask for a new sofa, a second opinion or a whole new style, and watch the room change as it works.

![A sample living room in the 3D view, with the chat panel on the right](docs/screenshot.png)

## What you can do

- **Ask for changes:** "Add a green velvet sofa by the window", "Make it a cosy cabin in winter".
- **Ask for advice:** "Which sofa would look best in this room?" The AI can offer several options to flip between before you choose one.
- **Redesign from a palette:** pick your colours and have the whole room restyled around them.
- **Edit by hand:** 29 kinds of furniture and decor to add, drag, resize and recolour, with undo and redo.
- **Start from photos:** add up to 4 photos of your room and the AI builds an editable first draft of it.
- **Correct it by chatting:** "The room is 4.8 m long", "The window is 1.5 m wide", "The bed is against the window wall". You can also type sizes in the Room panel.
- **Look around:** see it from outside, from above or by walking through it, in day, evening or night light.

It is for exploring ideas. The furniture is not linked to real products or shops.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone https://github.com/siddharthhq/room-playground.git
cd room-playground
npm install
npm start
```

Then open http://localhost:5173.

## Connect the AI

Editing by hand works without this. The chat needs a free Gemini key:

1. Create a key at https://aistudio.google.com/api-keys in a project marked "Free tier".
2. Put it in a file called `.env` in this folder:

   ```
   GEMINI_API_KEY=your-key
   ```

   On a Mac, you can instead copy the key and double-click `save-key.command`.

There is no need to restart. `.env` is ignored by git; never commit or share it.

When this was written, the free tier allowed about 20 requests a day on each of the two best models. When one is busy or used up, the app moves on to the next, ending with the simpler Flash Lite. The order is at the top of `gemini.js`. On the free tier, Google may use what you send (your messages, photos and the room layout) to improve its products.

## Start from photos

Open "Start from photos of your room", choose 2 to 4 photos taken from different corners, and type in at least one size you have measured. Sizes you type are used exactly; the rest are the AI's estimates.

Expect a first draft, not a scan. It recognises furniture and colours better than distances, and may put things on the wrong wall, so check it and correct it in the chat. Rooms are always rectangular, and your furniture becomes the closest kind the app has.

The browser shrinks photos and removes hidden data such as location before sending them. They then go to Gemini, and on the free tier Google may keep them and have people review them. Leave out faces, documents and screens.

## Shortcuts

| Key | Action |
| --- | --- |
| Arrow keys | Move the selected item 10 cm |
| `R` | Turn it 15° |
| `Delete` | Remove it |
| `Cmd`/`Ctrl` + `Z` | Undo (add `Shift` to redo) |
| `W` `A` `S` `D` | Walk, in the inside view |

## How it works

The room is plain data: sizes, positions, colours and materials in metres. The AI never touches the 3D view. It calls tools such as `add_item` and `paint_room`, and every change passes the same rules as a change made by hand. Rejected changes go back to the AI to correct, and accepted ones appear in the browser straight away.

It is plain JavaScript with [Three.js](https://threejs.org) as the only dependency, and no build step.

| File | What it does |
| --- | --- |
| `public/room.js` | The room as data, and the rules every change must pass. Shared by browser and server. |
| `public/furniture.js`, `public/view.js` | 3D models and drawing |
| `public/app.js` | The interface, undo and saving |
| `designer.js` | The AI's prompt, tools and loop |
| `gemini.js` | The connection to Gemini |
| `server.js` | Serves the page and keeps the key out of the browser |

Run the tests with `npm test`.

## Limits

- Your room is saved only in the browser you used. Clearing its site data deletes it.
- The server only accepts connections from your own computer. Add sign-in and usage limits before putting it online, or strangers could use up your key.
