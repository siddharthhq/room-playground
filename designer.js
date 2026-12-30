// Runs one chat turn: the model edits a working copy of the room through tools, each edit is sent out as it lands.
import { CATALOG, FLOORS, LIGHTS, MATERIALS, PLACEMENTS, SHAPES, WALLS, RoomError, bounds, change, layerOf, problems } from './public/room.js';
import { DesignerError, generate as gemini } from './gemini.js';

const MAX_STEPS = 6;

const n = (description) => ({ type: 'number', description });
const s = (description, values) => ({ type: 'string', ...(description && { description }), ...(values && { enum: values }) });
const colour = (what) => s(`${what}, hex like #a1b2c3`);
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const look = {
  x: n('centre, metres east of the room centre'),
  z: n('centre, metres south of the room centre'),
  y: n('centre height in metres, wall items only'),
  rotation: n('degrees; the front faces 0 south, 90 east, 180 north, 270 west. Ignored for wall items'),
  wall: s('wall items only: which wall to hang on', WALLS),
  width: n('metres'), depth: n('metres, front to back'), height: n('metres'),
  color: colour('main colour'), accent: colour('second colour: cushions, legs, shelves, bedding, stripes'),
  material: s('main surface', MATERIALS),
  name: s('short label shown to the user'),
  placement: s('custom items only: where it goes. Default floor', PLACEMENTS),
  parts: {
    type: 'array', description: 'custom items only: shapes that build the object, back to front does not matter',
    items: obj({
      shape: s('', SHAPES),
      x: n('part centre as a fraction of item width, 0 left to 1 right'),
      y: n('part centre as a fraction of item height, 0 bottom to 1 top'),
      z: n('part centre as a fraction of item depth, 0 back to 1 front'),
      w: n('fraction of item width'), h: n('fraction of item height'), d: n('fraction of item depth'),
      color: colour('part colour'), material: s('', MATERIALS),
    }, ['shape', 'x', 'y', 'z', 'w', 'h', 'd', 'color']),
  },
};
const paint = {
  all_walls: colour('every wall'), north: colour('north wall'), east: colour('east wall'), south: colour('south wall'), west: colour('west wall'),
  floor_color: colour('floor'), floor_material: s('', FLOORS), ceiling: colour('ceiling'),
  light: s('time of day; lamps glow in evening and night', LIGHTS),
};
const type = s('kind of item', Object.keys(CATALOG));
const id = s('id of an item in the room');

const ACTIONS = {
  add_item: { action: 'add', description: 'Put a new item in the room.', parametersJsonSchema: obj({ type, ...look }, ['type']) },
  update_item: { action: 'update', description: 'Move, turn, resize, recolour or rename an item. Send only what changes. Things standing on it move with it.', parametersJsonSchema: obj({ id, ...look }, ['id']) },
  remove_item: { action: 'remove', description: 'Take an item away, with anything standing on it.', parametersJsonSchema: obj({ id }, ['id']) },
  paint_room: { action: 'paint', description: 'Change wall, floor or ceiling colours, floor material, or the time of day.', parametersJsonSchema: obj(paint) },
};
const TOOLS = [
  ...Object.entries(ACTIONS).map(([name, t]) => ({ name, description: t.description, parametersJsonSchema: t.parametersJsonSchema })),
  {
    name: 'propose_options',
    description: 'Show 2 or 3 alternatives the user can flip between in their room. Each option is a list of changes applied to the room as it is now. Nothing is kept until the user picks one.',
    parametersJsonSchema: obj({
      options: {
        type: 'array', description: 'all 2 or 3 alternatives together, in this one call',
        items: obj({
          title: s('2 to 5 words'),
          why: s('one short sentence on why it suits this room'),
          changes: { type: 'array', items: obj({ action: s('', ['add', 'update', 'remove', 'paint']), id, type, ...look, ...paint }, ['action']) },
        }, ['title', 'why', 'changes']),
      },
    }, ['options']),
  },
  { name: 'say', description: 'Tell the user what you did or suggest. Always call this once, last, in the same reply as the changes.', parametersJsonSchema: obj({ text: s('one to three short, plain sentences') }, ['text']) },
];

const catalogue = Object.entries(CATALOG).filter(([k]) => k !== 'custom')
  .map(([k, c]) => `${k}: ${c.layer}, ${c.size.join(' x ')}${c.surface ? ', things can stand on it' : ''}`).join('\n');

const SYSTEM = `You are the interior designer inside a 3D room playground. The user sees the room live and every tool call changes it in front of them. Nothing is for sale; this is for exploring ideas, from sensible to wild.

Coordinates are metres from the room centre: x grows east, z grows south. The north wall is at z = -length/2, the west wall at x = -width/2. An item with rotation 0 has its back to the north wall. At rotation 90 or 270 its width runs along z.

Items (placement, default width x depth x height):
${catalogue}
custom: anything else, built from up to 40 simple shapes (a piano, cat tree, arcade cabinet). Set width, depth, height and make it recognisable.

"top" items need a surface under their centre. Ceiling lamps and rugs never collide. Dining chairs and office chairs may tuck under dining tables and desks. Everything else must not overlap, and the 0.75 m in front of doors stays clear. A rejected change tells you what is in the way: fix it and carry on.

How to work:
- When the user asks for a change, make it straight away. When they ask what would look best, or for suggestions, use propose_options with options that really differ.
- To replace something, remove the old item before adding the new one.
- For a full redesign, change walls, floor, light, furniture, textiles and decor together so it reads as one idea. Work out the layout first, start with paint_room, then place large pieces before small ones. Reuse, move and recolour pieces that still fit.
- Leave about 0.7 m to walk through. Face seating towards a focal point. Put rugs under the seating group. Anchor large pieces to walls. Spread the palette: one dominant colour, one secondary, small accents, and enough contrast between furniture, floor and walls.
- If the user gives a palette, use those exact hex values for the main surfaces and only neutrals besides.
- Leave alone what the user did not ask you to touch.
- Send every change for the request together in one reply, ending with a call to say. You only get another turn if something is rejected; then send just the corrected changes.
- What you say is one to three short, plain sentences about the look and why it works. No ids, coordinates, hex codes or markdown.`;

const describe = (room) => JSON.stringify({
  width: room.w, length: room.d, height: room.h, walls: room.walls, floor: room.floor, ceiling: room.ceiling, light: room.light,
  openings: room.openings.map(({ id: oid, kind, wall, at, w }) => ({ id: oid, kind, wall, centre_along_wall: at, width: w })),
  items: room.items.map((it) => {
    const b = bounds(it), r = (v) => Math.round(v * 100) / 100;
    return {
      id: it.id, name: it.name, placement: layerOf(it), x: r(it.x), z: r(it.z), rotation: it.rot, width: it.w, depth: it.d, height: it.h,
      ...(layerOf(it) === 'wall' && { y: it.y }), color: it.color, accent: it.accent, material: it.material, covers: { x: [r(b.x0), r(b.x1)], z: [r(b.z0), r(b.z1)] },
    };
  }),
  problems: [...problems(room).values()],
});

// Weaker models invent materials such as "brick". A near miss should not cost a whole extra request.
const tidy = (v) => {
  if (Array.isArray(v)) return v.map(tidy);
  if (!v || typeof v !== 'object') return v;
  const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)]));
  if ('material' in out && !MATERIALS.includes(out.material)) out.material = /brick|rock|concrete|ceramic/i.test(out.material) ? 'stone' : 'plastic';
  return out;
};

export async function runTurn({ room, message, history = [], selected, signal, send, generate = gemini }) {
  const start = room;
  const contents = [
    ...history.map(({ role, content }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text: content }] })),
    { role: 'user', parts: [{ text: `<room>${describe(room)}</room>\n${selected ? `<selected>${selected}</selected>\n` : ''}${message}` }] },
  ];

  let spoke = false;
  const speak = (text) => { send({ t: 'text', d: spoke ? ` ${text}` : text }); spoke = true; };

  const run = (name, input) => {
    if (name === 'say') { if (!spoke) speak(String(input?.text ?? '')); return 'said'; }
    if (name === 'propose_options') {
      if (!Array.isArray(input?.options) || input.options.length < 2 || input.options.length > 3) throw new RoomError('give 2 or 3 options');
      const options = input.options.map((o, i) => {
        try {
          return { title: String(o.title), why: String(o.why), room: o.changes.reduce((r, c) => change(r, c).room, room) };
        } catch (e) {
          throw new RoomError(`option ${i + 1}: ${e instanceof RoomError ? e.message : 'changes must be a list'}. No options were shown; send them all again.`);
        }
      });
      send({ t: 'options', options });
      return 'shown to the user';
    }
    if (!Object.hasOwn(ACTIONS, name)) throw new RoomError(`unknown tool ${name}`);
    const done = change(room, { ...input, action: ACTIONS[name].action });
    room = done.room;
    send({ t: 'room', room });
    return done.id ? `done: ${done.id}` : 'done';
  };

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const parts = [], results = [];
      let failed = false;
      // Edits only touch an in-memory copy, so they run as each part arrives and are rolled back below if the turn ends badly.
      const onPart = (part) => {
        parts.push(part); // kept exactly as sent: Gemini rejects the next request if its thought signatures are missing
        if (part.text && !part.thought) { send({ t: 'text', d: part.text }); spoke = true; }
        if (!part.functionCall) return;
        const { id: callId, name, args } = part.functionCall;
        let response;
        try { response = { result: run(name, tidy(args ?? {})) }; } catch (e) {
          if (!(e instanceof RoomError)) console.error(e);
          else console.log(`rejected ${name}: ${e.message}`);
          failed = true;
          response = { error: e instanceof RoomError ? e.message : 'invalid input' };
        }
        results.push({ functionResponse: { ...(callId && { id: callId }), name, response } });
        return name === 'say';
      };
      const finish = await generate({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        tools: [{ functionDeclarations: TOOLS }],
        generationConfig: { thinkingConfig: { thinkingLevel: 'LOW' } },
        contents,
      }, { signal, onPart });
      if (finish !== 'STOP') throw new DesignerError(`The designer stopped early (${finish ?? 'connection lost'}). Your room is back as it was, so try again.`);
      // Going back only when something was rejected saves a request, and the free allowance is small.
      if (!failed) return spoke || speak('Done.');
      contents.push({ role: 'model', parts }, { role: 'user', parts: results });
    }
    send({ t: 'text', d: ' I could not make everything fit. Tell me what to change or remove.' });
  } catch (e) {
    if (room !== start) send({ t: 'room', room: start });
    throw e;
  }
}
