// The home farm's buildings and features. Each is earned as a big reward
// (content/rewards.json, "value"), drawn here, and does something when tapped.
// The farm starts with none of them: bare grass and the truck.
//
// Each builder draws its upgrade and returns { zone, tap }: the rectangle that can be
// tapped, and what happens. A builder draws in its own coordinates through `add` and
// `put`; PLACE then says where on the farm it stands and how big. So a building can
// be moved or enlarged without touching its drawing, and can be grown out of the
// ground as one piece when it is first built. A builder returns { zone, tap }, or
// { zone, parts: [{ zone, tap }] } when it has more than one thing to tap. Adding an upgrade is one builder, one
// line in PLACE, and one line in rewards.json.

import Phaser from 'phaser';
import { emoji } from './ui.js';
import { PAGES, PAGE_WIDTH } from '../systems/farmPages.js';
import {
  PLOT_COUNT, FIELD_CROP, STAGE, newField, fieldNeeds, plotWants, sowField, waterPlot, harvestPlot, dutyOf, hasWork, nextPlot,
} from '../systems/field.js';

export const HORIZON = 250;
// Night is a dark wash over the whole farm, under the shelf and the buttons.
export const NIGHT_DEPTH = 450;
// The ground line the builders draw on, in their own coordinates.
const BASE = 300;

// Things stand in front of whatever is behind them: depth follows how far down the
// screen something's feet are.
export const depthAt = (y) => 100 + y / 10;

const rect = (x, y, w, h) => new Phaser.Geom.Rectangle(x, y, w, h);
const tw = (scene, config) => new Promise((resolve) => scene.tweens.add({ ...config, onComplete: resolve }));
const pause = (scene, ms) => new Promise((resolve) => scene.time.delayedCall(ms, resolve));

/** A toy ignores taps while it is still doing its thing, so mashing cannot tangle it. */
function oneAtATime(fn) {
  let busy = false;
  return async (...args) => {
    if (busy) return;
    busy = true;
    try { await fn(...args); } finally { busy = false; }
  };
}

/**
 * For a building with several things to tap that share its animals: while one of
 * them is busy, the others ignore taps too. Returns the wrapper to put around each.
 */
function takeTurns() {
  let busy = false;
  return (fn) => async (...args) => {
    if (busy) return;
    busy = true;
    try { await fn(...args); } finally { busy = false; }
  };
}

/** Three puffs of smoke drifting up from (x, y). */
function smoke(scene, add, x, y) {
  for (let i = 0; i < 3; i++) {
    const puff = add.circle(x, y, 9, 0xeeeeee, 0.9);
    scene.tweens.add({
      targets: puff, y: y - 70 - i * 12, x: x + 14 + i * 6, scale: 2, alpha: 0, delay: i * 220, duration: 1100,
      onComplete: () => puff.destroy(),
    });
  }
}

// ---------- animals that come to their food ----------

/**
 * The animals of one pen, drawn with the same pictures as the games. `homes` is
 * where each one waits. A `hidden` herd waits indoors, out of sight, and each animal
 * grows into view as it comes out. The pictures face right.
 */
function makeHerd(add, { art, size, homes, hidden = false }) {
  return homes.map(([x, y]) => {
    const img = add.image(x, y, art).setDisplaySize(size, size);
    const animal = { img, size, hidden, home: { x, y }, scale: img.scaleX };
    if (hidden) img.setScale(0);
    return animal;
  });
}

/** Walk one animal to (x, y), rocking as it goes and facing the way it walks. */
function trot(scene, animal, x, y, delay = 0) {
  const { img } = animal;
  const duration = 360 + Math.hypot(x - img.x, y - img.y) * 2.4;
  img.setFlipX(x < img.x);
  scene.tweens.add({
    targets: img, angle: { from: -7, to: 7 }, delay, duration: 120, yoyo: true, repeat: Math.max(1, Math.round(duration / 240)),
    onComplete: () => img.setAngle(0),
  });
  return tw(scene, { targets: img, x, y, delay, duration, ease: 'Sine.inOut' });
}

/**
 * Feeding time: the herd trots to its food at `bin`, eats, calls out in its own
 * voice (`sound`) and trots home again.
 */
async function feed(scene, sfx, herd, bin, sound) {
  await Promise.all(herd.map(async (animal, i) => {
    if (animal.hidden) await tw(scene, { targets: animal.img, scale: animal.scale, duration: 200, ease: 'Back.out' });
    const side = (i - (herd.length - 1) / 2) * animal.size * 0.85;
    await trot(scene, animal, bin.x + side, bin.y - animal.size * 0.3, i * 140);
  }));
  for (let bite = 0; bite < 3; bite++) {
    sfx.pop(2 + bite);
    await Promise.all(herd.map(({ img }) => tw(scene, { targets: img, y: img.y + 9, angle: img.flipX ? -14 : 14, duration: 150, yoyo: true })));
  }
  sfx.animal(sound);
  await Promise.all(herd.map(({ img }) => tw(scene, { targets: img, y: img.y - 16, duration: 130, yoyo: true, repeat: 1, ease: 'Quad.out' })));
  await pause(scene, 300);
  await Promise.all(herd.map(async (animal, i) => {
    await trot(scene, animal, animal.home.x, animal.home.y, i * 140);
    animal.img.setFlipX(false);
    if (animal.hidden) await tw(scene, { targets: animal.img, scale: 0, duration: 180, ease: 'Quad.in' });
  }));
}

// ---------- the home, in four stages ----------

function tent(scene, { sfx, add, put }) {
  const d = depthAt(BASE - 4);
  const g = add.graphics().setDepth(d);
  g.fillStyle(0xe07b39, 1).fillTriangle(95, BASE, 170, 205, 245, BASE);
  g.fillStyle(0xf39c5a, 1).fillTriangle(95, BASE, 170, 205, 150, BASE);
  g.lineStyle(5, 0x8a4514, 1).strokeTriangle(95, BASE, 170, 205, 245, BASE);
  g.fillStyle(0x3b2414, 1).fillTriangle(150, BASE, 170, 236, 190, BASE);
  const flap = add.graphics().setDepth(d);
  flap.fillStyle(0xc9652a, 1).fillTriangle(150, BASE, 170, 236, 190, BASE);
  const lantern = put(170, 276, '🏮', 30).setDepth(d).setAlpha(0);
  return {
    zone: rect(90, 200, 160, 105),
    // The flap lifts and a lantern glows inside.
    tap: oneAtATime(async () => {
      sfx.pop(2);
      scene.tweens.add({ targets: flap, alpha: 0, duration: 200 });
      await tw(scene, { targets: lantern, alpha: 1, duration: 250 });
      await tw(scene, { targets: lantern, scale: 1.25, duration: 250, yoyo: true, repeat: 2 });
      scene.tweens.add({ targets: lantern, alpha: 0, duration: 250 });
      await tw(scene, { targets: flap, alpha: 1, duration: 250 });
    }),
  };
}

/**
 * A house with a door, windows and a chimney. Tapping it turns the lights on or off,
 * swings the door and puffs the chimney. The three sizes share this.
 */
function house(scene, { sfx, add, put }, { left, width, wallTop, peak, wall, roof, windows, path, flag }) {
  const d = depthAt(BASE - 4);
  const right = left + width;
  const mid = left + width / 2;
  if (path) {
    // The farmhouse brings a path from its door down across the field.
    const p = add.graphics().setDepth(0.8);
    p.fillStyle(0xd9b98a, 1);
    p.fillPoints([
      { x: mid - 26, y: BASE - 2 }, { x: mid + 26, y: BASE - 2 }, { x: mid + 70, y: 440 },
      { x: mid + 20, y: 610 }, { x: mid - 90, y: 610 }, { x: mid - 20, y: 440 },
    ], true);
    p.fillStyle(0xc7a474, 1);
    for (const [dx, y] of [[0, 330], [18, 400], [8, 480], [-22, 550]]) p.fillEllipse(mid + dx, y, 26, 10);
  }
  const g = add.graphics().setDepth(d);
  // Chimney first, so the roof overlaps its foot.
  const chimneyX = right - width * 0.28;
  g.fillStyle(0x8d4b3a, 1).fillRect(chimneyX, peak - 6, 22, wallTop - peak + 4);
  g.fillStyle(roof, 1).fillTriangle(left - 16, wallTop + 2, mid, peak, right + 16, wallTop + 2);
  g.fillStyle(wall, 1).fillRect(left, wallTop, width, BASE - wallTop);
  g.lineStyle(5, 0x4e342e, 1).strokeRect(left, wallTop, width, BASE - wallTop);
  g.lineStyle(5, 0x4e342e, 1).strokeTriangle(left - 16, wallTop + 2, mid, peak, right + 16, wallTop + 2);
  g.fillStyle(0x3b2414, 1).fillRect(mid - 17, BASE - 46, 34, 46);

  const door = add.rectangle(mid - 17, BASE - 23, 34, 46, 0x8d5a2b).setOrigin(0, 0.5).setStrokeStyle(3, 0x4e342e).setDepth(d);
  const panes = windows.map(([x, y]) =>
    add.rectangle(x, y, 28, 26, 0x9fd3f5).setStrokeStyle(4, 0x4e342e).setDepth(d));
  let pennant = null;
  if (flag) {
    g.lineStyle(4, 0x4e342e, 1).lineBetween(mid, peak, mid, peak - 44);
    pennant = add.triangle(mid, peak - 34, 0, 0, 34, 10, 0, 20, 0xe53935).setOrigin(0, 0.5).setDepth(d);
    scene.tweens.add({ targets: pennant, scaleX: 0.75, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  let lit = false;
  return {
    zone: rect(left - 16, peak - (flag ? 44 : 0), width + 32, BASE - peak + (flag ? 44 : 0) + 6),
    tap: oneAtATime(async () => {
      lit = !lit;
      sfx.chime();
      smoke(scene, add, chimneyX + 11, peak - 10);
      // The lights come on one window at a time.
      panes.forEach((pane, i) => scene.time.delayedCall(i * 110, () => pane.setFillStyle(lit ? 0xffe066 : 0x9fd3f5)));
      await tw(scene, { targets: door, scaleX: 0.25, duration: 220 });
      await pause(scene, 500);
      await tw(scene, { targets: door, scaleX: 1, duration: 220 });
    }),
  };
}

const cabin = (scene, api) => house(scene, api, {
  left: 100, width: 140, wallTop: 232, peak: 190, wall: 0xb9793f, roof: 0x6d4c41, windows: [[205, 262]],
});
const farmhouse = (scene, api) => house(scene, api, {
  left: 75, width: 190, wallTop: 216, peak: 164, wall: 0xfff3e0, roof: 0xc62828, windows: [[112, 252], [228, 252]], path: true,
});
const bighouse = (scene, api) => house(scene, api, {
  left: 55, width: 230, wallTop: 178, peak: 122, wall: 0xfff3e0, roof: 0x1565c0,
  windows: [[95, 208], [170, 208], [245, 208], [95, 262], [245, 262]], path: true, flag: true,
});

// ---------- the back row ----------

function fence(scene, { sfx, add, put }) {
  const d = depthAt(BASE);
  // The gate is in the gap between the well and the workshop, where it can be seen
  // however big the workshop has grown.
  const gate = { left: 748, right: 808 };
  const g = add.graphics().setDepth(d);
  g.fillStyle(0xe8c58c, 1);
  for (const [from, to] of [[30, gate.left], [gate.right, 1250]]) {
    g.fillRoundedRect(from, BASE - 44, to - from, 9, 4);
    g.fillRoundedRect(from, BASE - 22, to - from, 9, 4);
  }
  for (let x = 40; x <= 1240; x += 64) {
    if (x > gate.left - 10 && x < gate.right + 10) continue;
    g.fillStyle(0xc99a5b, 1).fillRoundedRect(x - 7, BASE - 58, 14, 62, 5);
    g.fillStyle(0xe8c58c, 1).fillRoundedRect(x - 7, BASE - 58, 5, 62, 3);
  }
  for (const x of [gate.left, gate.right]) g.fillStyle(0xa9783f, 1).fillRoundedRect(x - 8, BASE - 64, 16, 68, 5);

  // The gate hangs from its left post and swings open.
  const leaf = add.graphics();
  leaf.fillStyle(0xd8a55a, 1);
  leaf.fillRoundedRect(4, -46, 50, 9, 4);
  leaf.fillRoundedRect(4, -22, 50, 9, 4);
  leaf.lineStyle(7, 0xb98744, 1).lineBetween(8, -16, 50, -42);
  const swing = add.container(gate.left, BASE, [leaf]).setDepth(d);
  let open = false;
  return {
    zone: rect(gate.left - 16, BASE - 72, gate.right - gate.left + 32, 84),
    tap: oneAtATime(async () => {
      open = !open;
      sfx.creak();
      await tw(scene, { targets: swing, scaleX: open ? 0.22 : 1, duration: 420, ease: 'Sine.inOut' });
    }),
  };
}

function barn(scene, { sfx, add, put }) {
  const d = depthAt(BASE - 4);
  const left = 455;
  const g = add.graphics().setDepth(d);
  g.fillStyle(0x8e1c1c, 1).fillTriangle(left - 18, 190, left + 105, 104, left + 228, 190);
  g.fillStyle(0xc62828, 1).fillRect(left, 184, 210, BASE - 184);
  g.fillStyle(0xb71c1c, 1).fillTriangle(left + 6, 186, left + 105, 116, left + 204, 186);
  g.lineStyle(6, 0xffffff, 1).strokeTriangle(left + 6, 186, left + 105, 116, left + 204, 186);
  g.fillStyle(0x4e2a1a, 1).fillRoundedRect(left + 88, 140, 34, 30, 6);
  g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(left + 88, 140, 34, 30, 6);
  g.fillStyle(0x2b1810, 1).fillRect(left + 65, 212, 80, BASE - 212);
  // Her hay stands beside the barn.
  const hay = { x: left - 84, y: BASE - 40 };
  add.image(hay.x, hay.y, 'haybale').setDisplaySize(92, 92);

  // The cow waits inside, behind the doors.
  const door = { x: left + 105, y: 268 };
  const [cow] = makeHerd(add, { art: 'cow', size: 84, homes: [[door.x, door.y]], hidden: true });
  const doors = add.graphics().setDepth(d + 0.01);
  doors.fillStyle(0x7f1d1d, 1).fillRect(left + 65, 212, 80, BASE - 212);
  doors.lineStyle(5, 0xffffff, 1).strokeRect(left + 65, 212, 80, BASE - 212);
  doors.lineBetween(left + 65, 212, left + 145, BASE).lineBetween(left + 145, 212, left + 65, BASE);
  // Whatever she does, the doors open first and close behind her.
  const throughDoors = (fn) => async () => {
    sfx.creak();
    await tw(scene, { targets: doors, alpha: 0, duration: 260 });
    await fn();
    await tw(scene, { targets: doors, alpha: 1, duration: 220 });
  };
  const once = takeTurns();
  return {
    zone: rect(left - 18, 104, 246, 202),
    parts: [
      // The doors open and the cow comes out to say hello.
      { zone: rect(left - 18, 104, 246, 202), tap: once(throughDoors(async () => {
        await tw(scene, { targets: cow.img, scale: cow.scale * 1.25, y: 290, duration: 320, ease: 'Back.out' });
        sfx.moo();
        await tw(scene, { targets: cow.img, angle: { from: -8, to: 8 }, duration: 170, yoyo: true, repeat: 2 });
        cow.img.setAngle(0);
        await tw(scene, { targets: cow.img, scale: 0, y: door.y, duration: 260, ease: 'Quad.in' });
      })) },
      // The hay: she comes out to eat it.
      { zone: rect(hay.x - 54, BASE - 100, 108, 108), tap: once(throughDoors(() => feed(scene, sfx, [cow], { x: hay.x + 40, y: BASE + 8 }, 'moo'))) },
    ],
  };
}

function silo(scene, { sfx, add, put }) {
  const d = depthAt(BASE - 6);
  const g = add.graphics().setDepth(d);
  g.fillStyle(0x90a4ae, 1).fillRect(684, 136, 66, BASE - 136);
  g.fillStyle(0xb0bec5, 1).fillRect(684, 136, 20, BASE - 136);
  g.fillStyle(0x607d8b, 1).fillEllipse(717, 136, 74, 56);
  g.fillStyle(0x78909c, 1).fillRect(684, 194, 66, 6).fillRect(684, 250, 66, 6);
  g.fillStyle(0x546e7a, 1).fillRect(748, 262, 26, 10);
  return {
    zone: rect(676, 104, 104, 202),
    // Grain pours out of the spout, and two birds fly down for it.
    tap: oneAtATime(async () => {
      sfx.rustle();
      for (let i = 0; i < 16; i++) {
        const grain = add.circle(776, 270, 4, 0xf2c94c).setDepth(depthAt(330));
        scene.tweens.add({
          targets: grain, x: 776 + (i % 5) * 7 - 12, y: 326 + (i % 3) * 4, delay: i * 45, duration: 320, ease: 'Quad.in',
          onComplete: () => scene.tweens.add({ targets: grain, alpha: 0, delay: 1700, duration: 300, onComplete: () => grain.destroy() }),
        });
      }
      await pause(scene, 500);
      const birds = [0, 1].map((i) => put(880 + i * 90, 60, '🐦', 40).setDepth(depthAt(340)));
      await Promise.all(birds.map((bird, i) => tw(scene, { targets: bird, x: 770 + i * 34, y: 322, duration: 600, ease: 'Sine.out' })));
      sfx.cluck();
      await Promise.all(birds.map((bird) => tw(scene, { targets: bird, y: 314, duration: 140, yoyo: true, repeat: 3 })));
      await Promise.all(birds.map((bird, i) => tw(scene, { targets: bird, x: 960 + i * 120, y: -40, duration: 700, ease: 'Sine.in' })));
      birds.forEach((bird) => bird.destroy());
    }),
  };
}

function windmill(scene, { sfx, add, put }) {
  const d = depthAt(BASE - 2);
  const x = 840;
  const g = add.graphics().setDepth(d);
  g.fillStyle(0xf5efe0, 1).fillPoints([{ x: x - 40, y: BASE }, { x: x + 40, y: BASE }, { x: x + 18, y: 150 }, { x: x - 18, y: 150 }], true);
  g.fillStyle(0xb9793f, 1).fillTriangle(x - 28, 152, x, 112, x + 28, 152);
  g.fillStyle(0x6b4423, 1).fillRoundedRect(x - 14, 250, 28, 50, 6);
  const sails = add.graphics();
  sails.fillStyle(0xd9a05b, 1);
  for (let i = 0; i < 4; i++) {
    const c = Math.cos((i * Math.PI) / 2);
    const s = Math.sin((i * Math.PI) / 2);
    const at = (along, across) => ({ x: along * c - across * s, y: along * s + across * c });
    sails.fillPoints([at(12, -5), at(96, -20), at(96, 6), at(12, 5)], true);
  }
  sails.fillStyle(0x6b4423, 1).fillCircle(0, 0, 10);
  const hub = add.container(x, 140, [sails]).setDepth(d + 0.01);
  // The sails turn slowly all the time, so the farm never looks frozen.
  const turning = scene.tweens.add({ targets: hub, angle: 360, duration: 9000, repeat: -1 });
  return {
    zone: rect(x - 100, 40, 200, 266),
    // A tap sends them spinning, then they settle again.
    tap: oneAtATime(async () => {
      sfx.whoosh();
      turning.timeScale = 9;
      await pause(scene, 1500);
      turning.timeScale = 4;
      await pause(scene, 500);
      turning.timeScale = 1;
    }),
  };
}

function tree(scene, { sfx, add, put }) {
  const d = depthAt(BASE + 2);
  const x = 385;
  const trunk = add.graphics().setDepth(d);
  trunk.fillStyle(0x8d5a2b, 1).fillRoundedRect(x - 15, 214, 30, 92, 10);
  const leaves = add.graphics();
  leaves.fillStyle(0x2e7d32, 1).fillCircle(0, 0, 70);
  leaves.fillStyle(0x43a047, 1).fillCircle(-38, -18, 46).fillCircle(38, -18, 46).fillCircle(0, -44, 50);
  leaves.fillStyle(0xe53935, 1);
  const apples = [[-34, -6], [6, -34], [36, 6], [-8, 20], [24, -52]];
  for (const [ax, ay] of apples) leaves.fillCircle(ax, ay, 10);
  const canopy = add.container(x, 176, [leaves]).setDepth(d);
  return {
    zone: rect(x - 76, 84, 152, 222),
    // The tree shakes and apples drop and bounce.
    tap: oneAtATime(async () => {
      sfx.rustle();
      scene.tweens.add({ targets: canopy, angle: { from: -5, to: 5 }, duration: 80, yoyo: true, repeat: 4, onComplete: () => canopy.setAngle(0) });
      await pause(scene, 300);
      const fallen = apples.slice(0, 3).map(([ax, ay], i) => {
        const apple = add.circle(x + ax, 176 + ay, 11, 0xe53935).setStrokeStyle(2, 0x8e1c1c).setDepth(depthAt(332));
        scene.tweens.add({
          targets: apple, y: 322 + i * 5, x: x + ax + (i - 1) * 16, duration: 520, delay: i * 130, ease: 'Bounce.out',
          onStart: () => scene.time.delayedCall(420, () => sfx.thud()),
        });
        return apple;
      });
      await pause(scene, 2600);
      await Promise.all(fallen.map((apple) => tw(scene, { targets: apple, alpha: 0, duration: 300 })));
      fallen.forEach((apple) => apple.destroy());
    }),
  };
}

// ---------- the workshop: a garage that gains a door at each stage ----------

// What is behind each door, as the kinds of thing the truck and robot wear
// (WEAR_TYPES in src/systems/home.js), and the sign over it.
const DOORS = [
  { sign: '🎨', types: ['paint', 'hat'] },
  { sign: '🔧', types: ['wheels', 'horn', 'flag'] },
  { sign: '🛒', types: ['trailer'] },
];

/**
 * One stage of the workshop, drawn around the middle of its foot. It has the first
 * `doors` of DOORS, each a roller door that is its own thing to tap: it rolls up and
 * what is behind it comes out to choose from. `top` draws whatever stands on the roof.
 */
function workshopStage(scene, { sfx, add, put, openWardrobe }, { doors, doorWidth, height, wall, trim, roof, top }) {
  const pad = 14;
  const width = doors * doorWidth + (doors + 1) * pad;
  const left = -width / 2;
  const doorTop = -104;
  const g = add.graphics();
  g.fillStyle(roof, 1).fillRect(left - 8, -height - 14, width + 16, 16);
  g.fillStyle(wall, 1).fillRect(left, -height, width, height);
  g.lineStyle(5, trim, 1).strokeRect(left, -height, width, height);
  top?.(g, left, width);

  const parts = DOORS.slice(0, doors).map((door, i) => {
    const x = left + pad + i * (doorWidth + pad);
    g.fillStyle(0x263238, 1).fillRect(x, doorTop, doorWidth, -doorTop);
    // The roller door hangs from the top of the opening and rolls up.
    const slats = add.graphics();
    slats.fillStyle(0xcfd8dc, 1).fillRect(0, 0, doorWidth, -doorTop);
    slats.lineStyle(3, 0x90a4ae, 1);
    for (let y = 12; y < -doorTop; y += 12) slats.lineBetween(0, y, doorWidth, y);
    const roller = add.container(x, doorTop, [slats]);
    put(x + doorWidth / 2, doorTop - 20, door.sign, 30);
    return {
      zone: rect(x - pad / 2, -height - 14, doorWidth + pad, height + 20),
      tap: oneAtATime(async () => {
        sfx.creak();
        await tw(scene, { targets: roller, scaleY: 0.12, duration: 320, ease: 'Sine.inOut' });
        openWardrobe(door.types);
        await pause(scene, 900);
        await tw(scene, { targets: roller, scaleY: 1, duration: 320, ease: 'Sine.inOut' });
      }),
    };
  });
  return { zone: rect(left - 8, -height - 14, width + 16, height + 20), parts };
}

// The paints and hats.
const garage = (scene, api) => workshopStage(scene, api, {
  doors: 1, doorWidth: 170, height: 140, wall: 0x90a4ae, trim: 0x455a64, roof: 0x5d7b8c,
});
// A second door, for wheels, horns and flags, and a cog turning on the roof.
const workshop = (scene, api) => workshopStage(scene, api, {
  doors: 2, doorWidth: 140, height: 150, wall: 0xc98455, trim: 0x7a3e1d, roof: 0x5d4037,
  top: () => {
    const cog = api.put(0, -150 - 34, '⚙️', 46);
    scene.tweens.add({ targets: cog, angle: 360, duration: 7000, repeat: -1 });
  },
});
// A third door, for trailers, and a flag flying over it.
const depot = (scene, api) => workshopStage(scene, api, {
  doors: 3, doorWidth: 116, height: 160, wall: 0x5b8fd1, trim: 0x1e3a6b, roof: 0x1e3a6b,
  top: (g) => {
    g.lineStyle(5, 0x1e3a6b, 1).lineBetween(0, -174, 0, -226);
    const pennant = api.add.triangle(0, -214, 0, 0, 40, 11, 0, 22, 0xfacc15).setOrigin(0, 0.5);
    scene.tweens.add({ targets: pennant, scaleX: 0.75, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    api.put(-150, -174 - 22, '🚚', 40);
    api.put(150, -174 - 22, '⚙️', 40);
  },
});

// The eggs the hen laid last time, so that she does not lay the same number twice running.
let lastEggs = 0;

function coop(scene, { sfx, add, put, count, countTop }) {
  const d = depthAt(BASE - 4);
  const left = 1128;
  const mid = left + 50;
  const g = add.graphics().setDepth(d);
  g.fillStyle(0x6b4423, 1).fillRect(left + 8, 276, 8, 26).fillRect(left + 84, 276, 8, 26);
  g.fillStyle(0xe8c58c, 1).fillRect(left, 226, 100, 54);
  g.lineStyle(4, 0x6b4423, 1).strokeRect(left, 226, 100, 54);
  g.fillStyle(0xa9442b, 1).fillTriangle(left - 12, 228, left + 50, 196, left + 112, 228);
  g.fillStyle(0x2b1810, 1).fillRoundedRect(left + 36, 244, 28, 36, { tl: 14, tr: 14, bl: 0, br: 0 });
  g.lineStyle(6, 0xb9793f, 1).lineBetween(left + 40, 282, left + 14, 304);
  // The feeder stands in the yard in front, below where the eggs are laid out.
  const feeder = { x: mid, y: 402 };
  g.fillStyle(0x6b4423, 1).fillEllipse(feeder.x, feeder.y + 14, 84, 26);
  g.fillStyle(0xb9793f, 1).fillEllipse(feeder.x, feeder.y + 8, 84, 26);
  g.fillStyle(0xf2c94c, 1).fillEllipse(feeder.x, feeder.y + 5, 66, 16);
  g.fillStyle(0xe0b03a, 1);
  for (const [dx, dy] of [[-18, 3], [4, 7], [20, 2], [-4, 1]]) g.fillCircle(feeder.x + dx, feeder.y + dy, 3);

  const door = { x: mid, y: 262 };
  const hens = makeHerd(add, { art: 'hen', size: 46, homes: [[door.x, door.y], [door.x, door.y]], hidden: true });
  const [hen] = hens;
  // Laid in two rows of five, so even ten can be seen one by one.
  const slot = (i) => ({ x: mid - 54 + (i % 5) * 27, y: 322 + Math.floor(i / 5) * 24 });

  const once = takeTurns();
  return {
    zone: rect(left - 12, 194, 126, 114),
    parts: [
      // A hen comes out and lays some eggs, and they are counted aloud one by one.
      // Then they all hatch.
      { zone: rect(left - 12, 194, 126, 114), tap: once(async () => {
        const top = Math.max(2, Math.min(10, countTop?.() ?? 5));
        let n = 1 + Math.floor(Math.random() * top);
        if (n === lastEggs) n = (n % top) + 1;
        lastEggs = n;

        hen.img.setPosition(door.x, door.y);
        await tw(scene, { targets: hen.img, scale: hen.scale, y: door.y - 4, duration: 220, ease: 'Back.out' });
        sfx.cluck();
        await tw(scene, { targets: hen.img, y: door.y - 12, duration: 110, yoyo: true, repeat: 2 });
        const eggs = [];
        for (let i = 0; i < n; i++) {
          const at = slot(i);
          const egg = put(door.x - 30, 300, '🥚', 26).setScale(0);
          eggs.push(egg);
          sfx.pop(i + 1);
          scene.tweens.add({ targets: hen.img, y: door.y - 12, duration: 90, yoyo: true });
          await tw(scene, { targets: egg, x: at.x, y: at.y, scale: 1, angle: 360, duration: 300, ease: 'Sine.out' });
          egg.setAngle(0);
          // The number is said, and shown, as each egg arrives.
          await count?.(i + 1, egg);
        }
        await pause(scene, 500);
        scene.tweens.add({ targets: hen.img, scale: 0, duration: 200 });
        await Promise.all(eggs.map((egg) => tw(scene, { targets: egg, angle: { from: -14, to: 14 }, duration: 110, yoyo: true, repeat: 3 })));
        sfx.pop(7);
        eggs.forEach((egg) => egg.setText('🐥').setAngle(0));
        await Promise.all(eggs.map((egg) => tw(scene, { targets: egg, y: egg.y - 10, duration: 140, yoyo: true, repeat: 1 })));
        await Promise.all(eggs.map((egg, i) => tw(scene, { targets: egg, x: egg.x - 150, alpha: 0, delay: i * 60, duration: 1000, ease: 'Sine.in' })));
        eggs.forEach((egg) => egg.destroy());
      }) },
      // The feeder: two hens hop out to peck at the grain.
      { zone: rect(feeder.x - 56, feeder.y - 40, 112, 84), tap: once(() => feed(scene, sfx, hens, { x: feeder.x, y: feeder.y + 8 }, 'cluck')) },
    ],
  };
}

function pigpen(scene, { sfx, add, put }) {
  const w = 250;
  const h = 146;
  const rail = (g, y) => {
    g.fillStyle(0xe8c58c, 1).fillRoundedRect(-w / 2, y - 16, w, 8, 4).fillRoundedRect(-w / 2, y - 2, w, 8, 4);
    for (let x = -w / 2; x <= w / 2; x += w / 5) g.fillStyle(0xc99a5b, 1).fillRoundedRect(x - 6, y - 26, 12, 36, 4);
  };
  const back = add.graphics();
  back.fillStyle(0xb98b55, 1).fillRoundedRect(-w / 2, -h / 2 + 8, w, h - 16, 18);
  rail(back, -h / 2 + 18);
  // The mud is on the left, the trough on the right.
  const mud = { x: -62, y: 14 };
  back.fillStyle(0x6b4423, 1).fillEllipse(mud.x, mud.y, 112, 70);
  back.fillStyle(0x7a4b22, 1).fillEllipse(mud.x - 10, mud.y - 8, 70, 34);
  const trough = { x: 64, y: 24 };
  back.fillStyle(0x6b4423, 1).fillRoundedRect(trough.x - 50, trough.y - 14, 100, 34, 8);
  back.fillStyle(0xd9b98a, 1).fillRoundedRect(trough.x - 43, trough.y - 9, 86, 16, 6);
  const pigs = makeHerd(add, { art: 'pig', size: 74, homes: [[-22, -22], [36, -28]] });
  // The front rail is drawn last, so the pigs are inside the pen.
  rail(add.graphics(), h / 2 - 6);

  const once = takeTurns();
  return {
    zone: rect(-w / 2, -h / 2, w, h),
    parts: [
      // The mud: the pigs trot in, roll about until they are brown, and oink.
      { zone: rect(-w / 2, -h / 2, w / 2, h), tap: once(async () => {
        await Promise.all(pigs.map((pig, i) => trot(scene, pig, mud.x - 22 + i * 44, mud.y - 14, i * 120)));
        sfx.splash();
        await Promise.all(pigs.map(({ img }, i) => tw(scene, { targets: img, angle: i ? -360 : 360, duration: 520, ease: 'Sine.inOut' })));
        pigs.forEach(({ img }) => img.setAngle(0).setTint(0x9c6b3f));
        sfx.animal('oink');
        await Promise.all(pigs.map(({ img }) => tw(scene, { targets: img, y: img.y - 14, duration: 130, yoyo: true, repeat: 1 })));
        await pause(scene, 900);
        await Promise.all(pigs.map((pig, i) => trot(scene, pig, pig.home.x, pig.home.y, i * 120)));
        pigs.forEach(({ img }) => img.setFlipX(false).clearTint());
      }) },
      // The trough: feeding time.
      { zone: rect(0, -h / 2, w / 2, h), tap: once(() => feed(scene, sfx, pigs, { x: trough.x, y: trough.y + 6 }, 'oink')) },
    ],
  };
}

function stables(scene, { sfx, add, put }) {
  const g = add.graphics();
  g.fillStyle(0x6d3b1f, 1).fillPoints([{ x: -140, y: -116 }, { x: -108, y: -166 }, { x: 108, y: -166 }, { x: 140, y: -116 }], true);
  g.fillStyle(0xa9713d, 1).fillRect(-125, -118, 250, 118);
  g.lineStyle(3, 0x8d5a2b, 1);
  for (let x = -100; x < 125; x += 25) g.lineBetween(x, -118, x, 0);
  g.lineStyle(5, 0x5b3a1e, 1).strokeRect(-125, -118, 250, 118);
  // Two stalls, dark inside.
  const stalls = [-58, 58];
  for (const x of stalls) g.fillStyle(0x2b1810, 1).fillRoundedRect(x - 44, -102, 88, 102, { tl: 14, tr: 14, bl: 0, br: 0 });
  const horses = makeHerd(add, { art: 'horse', size: 86, homes: stalls.map((x) => [x, -46]) });
  // Each half-door hangs from its left post and swings open.
  const doors = stalls.map((x) => {
    const leaf = add.graphics();
    leaf.fillStyle(0xc98f4a, 1).fillRoundedRect(0, -46, 88, 46, 4);
    leaf.lineStyle(4, 0x6b4423, 1).strokeRoundedRect(0, -46, 88, 46, 4);
    leaf.lineBetween(0, -46, 88, 0).lineBetween(88, -46, 0, 0);
    return add.container(x - 44, 0, [leaf]);
  });
  // Their bucket of apples stands out in the yard.
  const bucket = { x: 140, y: 122 };
  const b = add.graphics();
  b.fillStyle(0x607d8b, 1).fillPoints([{ x: bucket.x - 36, y: bucket.y - 20 }, { x: bucket.x + 36, y: bucket.y - 20 }, { x: bucket.x + 28, y: bucket.y + 30 }, { x: bucket.x - 28, y: bucket.y + 30 }], true);
  b.fillStyle(0x90a4ae, 1).fillEllipse(bucket.x, bucket.y - 20, 74, 20);
  b.fillStyle(0xe53935, 1);
  for (const [dx, dy] of [[-18, -24], [2, -28], [20, -23]]) b.fillCircle(bucket.x + dx, bucket.y + dy, 11);
  b.lineStyle(4, 0x455a64, 1).beginPath();
  b.arc(bucket.x, bucket.y - 22, 38, Math.PI, 0, false);
  b.strokePath();

  const swing = (open) => Promise.all(doors.map((door) => tw(scene, { targets: door, scaleX: open ? 0.18 : 1, duration: 300, ease: 'Sine.inOut' })));
  const once = takeTurns();
  return {
    zone: rect(-130, -166, 260, 172),
    parts: [
      // The doors swing open and the horses toss their heads and neigh.
      { zone: rect(-130, -166, 260, 172), tap: once(async () => {
        sfx.creak();
        await swing(true);
        sfx.animal('neigh');
        await Promise.all(horses.map(({ img }, i) => tw(scene, { targets: img, y: img.y - 18, angle: i ? 8 : -8, duration: 170, yoyo: true, repeat: 2, delay: i * 90 })));
        horses.forEach(({ img }) => img.setAngle(0));
        await pause(scene, 300);
        await swing(false);
      }) },
      // The bucket: they come out for an apple.
      { zone: rect(bucket.x - 68, bucket.y - 66, 136, 124), tap: once(async () => {
        sfx.creak();
        await swing(true);
        await feed(scene, sfx, horses, { x: bucket.x - 10, y: bucket.y + 4 }, 'neigh');
        await swing(false);
      }) },
    ],
  };
}

// ---------- out in the field ----------

function pond(scene, { sfx, add, put }) {
  const g = add.graphics().setDepth(0.9);
  const x = 400;
  const y = 512;
  g.fillStyle(0x4a9d3f, 1).fillEllipse(x, y + 4, 310, 128);
  g.fillStyle(0x4fc3f7, 1).fillEllipse(x, y, 280, 106);
  g.fillStyle(0x81d4fa, 1).fillEllipse(x - 30, y - 14, 140, 40);
  return {
    zone: rect(x - 140, y - 53, 280, 106),
    // A fish jumps out and splashes back in.
    tap: oneAtATime(async () => {
      // The fish picture faces left, so it leaps from right to left, nose first.
      const fish = put(x + 60, y, '🐟', 44).setDepth(depthAt(y)).setAngle(50);
      sfx.splash();
      scene.tweens.add({ targets: fish, x: x - 60, angle: -50, duration: 700, ease: 'Sine.inOut' });
      await tw(scene, { targets: fish, y: y - 120, duration: 350, yoyo: true, ease: 'Quad.out' });
      fish.destroy();
      sfx.splash();
      ripple(scene, add, x - 60, y);
      await pause(scene, 600);
    }),
  };
}

/** A ring spreading on the water at (x, y). */
function ripple(scene, add, x, y) {
  const ring = add.ellipse(x, y, 20, 8).setStrokeStyle(4, 0xffffff, 0.9);
  scene.tweens.add({ targets: ring, scaleX: 6, scaleY: 6, alpha: 0, duration: 600, onComplete: () => ring.destroy() });
}

/** A whole frog, sitting, drawn around the middle of its body and facing right. */
function drawFrog(add, x, y) {
  const g = add.graphics();
  // Back legs, folded, behind the body.
  g.fillStyle(0x2e7d32, 1).fillEllipse(-16, 10, 24, 16).fillEllipse(-22, 17, 20, 8);
  g.fillStyle(0x43a047, 1).fillEllipse(0, 2, 40, 30);
  g.fillStyle(0xc5e1a5, 1).fillEllipse(6, 9, 22, 14);
  // Head, with the eyes standing up on top.
  g.fillStyle(0x43a047, 1).fillEllipse(16, -8, 28, 22);
  g.fillCircle(11, -19, 8).fillCircle(24, -18, 8);
  g.fillStyle(0xffffff, 1).fillCircle(12, -20, 5).fillCircle(25, -19, 5);
  g.fillStyle(0x1b1b1b, 1).fillCircle(13, -20, 2.5).fillCircle(26, -19, 2.5);
  g.lineStyle(2.5, 0x1b5e20, 1).beginPath();
  g.arc(18, -8, 9, 0.25, 2.2, false);
  g.strokePath();
  // Front leg and foot.
  g.lineStyle(6, 0x2e7d32, 1).lineBetween(12, 8, 16, 19);
  g.fillStyle(0x2e7d32, 1).fillEllipse(19, 20, 14, 6);
  return add.container(x, y, [g]);
}

// The dock is seen from the side: a deck running out from the bank over the water, on
// posts that stand up above it with a rope between them. It is drawn from the middle
// of the deck's top.
function dock(scene, { sfx, add, put }) {
  const deck = { left: -84, right: 112, top: 0, thick: 14 };
  const posts = [-70, -14, 46, 104];
  const g = add.graphics();
  // Where the posts go into the water.
  g.lineStyle(3, 0xffffff, 0.7);
  for (const x of posts.slice(1)) g.strokeEllipse(x, 48, 26, 7);
  // The posts stand up above the deck, so it reads as a dock and not as a fence.
  for (const x of posts) {
    g.fillStyle(0x6b4423, 1).fillRoundedRect(x - 7, -40, 14, 90, 5);
    g.fillStyle(0x8d5a2b, 1).fillRoundedRect(x - 7, -40, 5, 90, 3);
    g.fillStyle(0x4e342e, 1).fillRoundedRect(x - 9, -44, 18, 8, 4);
  }
  // A rope sags from post to post.
  g.lineStyle(4, 0xe8d8a8, 1);
  for (let i = 0; i < posts.length - 1; i++) {
    g.beginPath();
    g.arc((posts[i] + posts[i + 1]) / 2, -52, 34, Math.PI * 0.18, Math.PI * 0.82, false);
    g.strokePath();
  }
  // The deck, in planks.
  g.fillStyle(0xc98f4a, 1).fillRoundedRect(deck.left, deck.top, deck.right - deck.left, deck.thick, 4);
  g.fillStyle(0xa9713d, 1).fillRect(deck.left, deck.top + deck.thick - 4, deck.right - deck.left, 4);
  g.lineStyle(2, 0x8d5a2b, 1);
  for (let x = deck.left + 14; x < deck.right; x += 14) g.lineBetween(x, deck.top, x, deck.top + deck.thick - 4);
  g.lineStyle(4, 0x6b4423, 1).strokeRoundedRect(deck.left, deck.top, deck.right - deck.left, deck.thick, 4);
  // A life ring hangs on the first post out over the water.
  g.lineStyle(8, 0xe53935, 1).strokeCircle(posts[1], 26, 12);
  g.lineStyle(8, 0xffffff, 1);
  for (const turn of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    g.beginPath();
    g.arc(posts[1], 26, 12, turn - 0.3, turn + 0.3, false);
    g.strokePath();
  }

  // The frog sits at the end of the deck, looking out over the water.
  const seat = { x: 86, y: -15 };
  const frog = drawFrog(add, seat.x, seat.y);
  return {
    zone: rect(-94, -62, 216, 130),
    // The frog leaps off the end, swims about and climbs back up.
    tap: oneAtATime(async () => {
      const water = { x: 176, y: 44 };
      sfx.boing();
      scene.tweens.add({ targets: frog, x: water.x, duration: 480, ease: 'Sine.inOut' });
      await tw(scene, { targets: frog, y: seat.y - 74, angle: -25, duration: 240, ease: 'Quad.out' });
      await tw(scene, { targets: frog, y: water.y, angle: 40, scale: 0.5, duration: 240, ease: 'Quad.in' });
      sfx.splash();
      frog.setScale(0);
      ripple(scene, add, water.x, water.y);
      await pause(scene, 700);
      // Up he comes, a little way off, and swims home.
      frog.setPosition(water.x + 30, water.y + 6).setAngle(0).setScale(-0.01, 0.01);
      ripple(scene, add, frog.x, frog.y);
      // He swims back facing the dock.
      await tw(scene, { targets: frog, scaleX: -0.8, scaleY: 0.8, duration: 200, ease: 'Back.out' });
      await tw(scene, { targets: frog, x: seat.x + 44, y: water.y - 8, duration: 800, ease: 'Sine.inOut' });
      sfx.pop(3);
      scene.tweens.add({ targets: frog, x: seat.x, duration: 320, ease: 'Sine.inOut' });
      await tw(scene, { targets: frog, y: seat.y - 30, duration: 160, ease: 'Quad.out' });
      frog.setScale(1);
      await tw(scene, { targets: frog, y: seat.y, duration: 160, ease: 'Quad.in' });
    }),
  };
}

// The boat is drawn around the middle of its hull, where it sits in the water.
function boat(scene, { sfx, add, put }) {
  const g = add.graphics();
  g.lineStyle(5, 0x5b3a1e, 1).lineBetween(0, 2, 0, -86);
  g.fillStyle(0xffffff, 1).fillTriangle(6, -80, 6, -8, 54, -8);
  g.fillStyle(0xe53935, 1).fillTriangle(6, -44, 6, -8, 54, -8);
  g.lineStyle(3, 0x90a4ae, 1).strokeTriangle(6, -80, 6, -8, 54, -8);
  g.fillStyle(0xfacc15, 1).fillTriangle(0, -86, 0, -72, -22, -79);
  g.fillStyle(0x8d5a2b, 1).fillPoints([{ x: -50, y: 0 }, { x: 50, y: 0 }, { x: 36, y: 24 }, { x: -36, y: 24 }], true);
  g.lineStyle(4, 0x5b3a1e, 1).strokePoints([{ x: -50, y: 0 }, { x: 50, y: 0 }, { x: 36, y: 24 }, { x: -36, y: 24 }], true);
  g.fillStyle(0xc98f4a, 1).fillRect(-44, 4, 88, 6);
  const hull = add.container(0, 0, [g]);
  // It rocks gently at its mooring all the time.
  scene.tweens.add({ targets: hull, angle: { from: -3, to: 3 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  const sail = async (x, duration) => {
    const wake = scene.time.addEvent({ delay: 260, loop: true, callback: () => ripple(scene, add, hull.x, 22) });
    await tw(scene, { targets: hull, x, duration, ease: 'Sine.inOut' });
    wake.remove();
  };
  return {
    zone: rect(-76, -92, 152, 124),
    // It sails across the pond, turns round and sails back.
    tap: oneAtATime(async () => {
      sfx.whoosh();
      hull.setScale(-1, 1);
      await sail(-120, 2400);
      await pause(scene, 300);
      sfx.splash();
      hull.setScale(1, 1);
      await sail(0, 2600);
    }),
  };
}

// ---------- the sky: over every page ----------

// The colours of the balloon, from the top down.
const BALLOON_BANDS = [0xef4444, 0xf59e0b, 0xfde047, 0x22c55e, 0x3b82f6, 0xa855f7];

// The balloon stands on the ground, on one page at a time, and is drawn from the
// foot of its basket. Tapping it lights the burner and it flies to the page next
// door: the flying itself is the scene's job (`travel`), because it crosses pages.
function balloon(scene, { sfx, add, put, travel }) {
  const g = add.graphics();
  g.lineStyle(3, 0x6b4423, 1).lineBetween(-24, -58, -13, -24).lineBetween(24, -58, 13, -24);
  // A rainbow, in bands from the top down. Each band is a slice of the envelope's
  // oval, so its ends follow the curve.
  const oval = { y: -104, halfWidth: 54, halfHeight: 60 };
  const edge = (y) => oval.halfWidth * Math.sqrt(Math.max(0, 1 - ((y - oval.y) / oval.halfHeight) ** 2));
  BALLOON_BANDS.forEach((colour, band) => {
    const from = oval.y - oval.halfHeight + (band * oval.halfHeight * 2) / BALLOON_BANDS.length;
    const to = from + (oval.halfHeight * 2) / BALLOON_BANDS.length;
    const right = [];
    for (let i = 0; i <= 8; i++) right.push(from + ((to - from) * i) / 8);
    g.fillStyle(colour, 1).fillPoints([
      ...right.map((y) => ({ x: edge(y), y })),
      ...right.reverse().map((y) => ({ x: -edge(y), y })),
    ], true);
  });
  g.lineStyle(4, 0x7a2e8e, 1).strokeEllipse(0, oval.y, oval.halfWidth * 2, oval.halfHeight * 2);
  g.fillStyle(0x7a2e8e, 1).fillPoints([{ x: -26, y: -60 }, { x: 26, y: -60 }, { x: 15, y: -42 }, { x: -15, y: -42 }], true);
  g.fillStyle(0xb9793f, 1).fillRoundedRect(-17, -26, 34, 26, 6);
  g.lineStyle(4, 0x6b4423, 1).strokeRoundedRect(-17, -26, 34, 26, 6);
  g.lineBetween(-17, -14, 17, -14);
  const flame = put(0, -38, '🔥', 24).setScale(0);
  // On the ground it only sways a little, tugging at its basket.
  const whole = add.container(0, 0, [g, flame]);
  scene.tweens.add({ targets: whole, angle: { from: -2, to: 2 }, duration: 2100, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  return {
    zone: rect(-62, -170, 124, 176),
    // The burner roars and it takes off for the next page.
    tap: oneAtATime(async () => {
      sfx.whoosh();
      await tw(scene, { targets: flame, scale: 1.5, duration: 160, ease: 'Back.out' });
      await travel?.('balloon');
      await tw(scene, { targets: flame, scale: 0, duration: 200 });
    }),
  };
}

// The moon is a switch: tap it and night falls over the whole farm; tap it again
// and it is day. It is drawn around its middle.
function moon(scene, { sfx, add, night }) {
  const g = add.graphics();
  const draw = (lit) => {
    g.clear();
    if (lit) g.fillStyle(0xfff9c4, 0.3).fillCircle(0, 0, 64);
    g.fillStyle(lit ? 0xfff59d : 0xf3f7fb, 1).fillCircle(0, 0, 44);
    g.fillStyle(lit ? 0xeadf7e : 0xd5e1ec, 1).fillCircle(-15, -10, 10).fillCircle(13, 8, 8).fillCircle(-4, 20, 5);
    g.lineStyle(4, lit ? 0xd4c65a : 0xa9bccd, 1).strokeCircle(0, 0, 44);
  };
  draw(false);
  let dark = false;
  return {
    zone: rect(-64, -64, 128, 128),
    tap: oneAtATime(async () => {
      dark = !dark;
      draw(dark);
      sfx.chime();
      await night?.(dark);
    }),
  };
}

// ---------- the yard: a field that grows over days, and the vehicles that work it ----------

// How big the vehicles' drawings are shown.
const VEHICLE = 0.85;

/** A vehicle's picture, standing with its wheels on the builder's y = 0. `ground` is where its wheels are in the drawing. */
function vehicle(add, x, art, [width, height], ground) {
  return add.image(x, -(ground - height / 2) * VEHICLE, art).setDisplaySize(width * VEHICLE, height * VEHICLE);
}

// The field is one long strip of ground, worked in four stretches ("plots") that
// lie end to end with nothing between them. They are measured from where the
// tractor parks (see PLACE.tractor).
const PLOT = { width: 158, height: 140, gap: 0, firstX: -237, y: 92 };
// The wheat stands in two long rows, three plants to a plot.
const WHEAT = { rows: [-26, 34], across: [-52, 0, 52] };
// Where a vehicle's wheels run as it works the field: along the front of the plots,
// from the left-hand end to the right.
const ROW = { y: 168, from: -276, to: 284 };
// The station: the one place where whichever vehicle is on duty stands. All three
// farming vehicles are placed here (see PLACE), so a tap here is a tap on the station.
const STATION = rect(-150, -190, 300, 196);
// A tool that stands in for a vehicle he has not earned yet hangs here. The sickle
// is tall, so it hangs higher, with the end of its handle just clear of the field.
const TOOL_Y = -84;
const SICKLE_Y = -160;
// The little picture that says what a plot is waiting for sits at the plot's top edge.
const BADGE_Y = PLOT.y - PLOT.height / 2 + 10;
// How often a vehicle that is wanted gives a hop.
const BECKON_MS = 3600;

/**
 * Drive a vehicle along the front of the field and home again. `rig` is the vehicle,
 * standing on its wheels at its parking place (0, 0); `origin` is something drawn at
 * that same place, to measure the wide world against. As it passes each plot,
 * `each(i)` is called. The vehicles are drawn facing right, so they turn round to
 * go left.
 */
async function workTheField(scene, sfx, rig, origin, field, each) {
  const m = origin.getWorldTransformMatrix();
  const mine = (x, y) => ({ x: (x - m.tx) / m.scaleX, y: (y - m.ty) / m.scaleY });
  const row = field.row();
  const from = mine(row.from, row.y);
  const to = mine(row.to, row.y);
  const drive = async (x, y, ms) => {
    rig.setScale(x < rig.x ? -1 : 1, 1);
    sfx.engine(ms / 1000);
    await tw(scene, { targets: rig, x, y, duration: ms, ease: 'Sine.inOut' });
    rig.setScale(1, 1);
  };
  const rattle = scene.tweens.add({ targets: rig, angle: { from: -1.2, to: 1.2 }, duration: 110, yoyo: true, repeat: -1 });
  await drive(from.x, from.y, 500 + Math.abs(from.x - rig.x) * 1.3);
  // Across the field, doing each plot as the front of the vehicle reaches it.
  const done = new Set();
  const watch = scene.time.addEvent({
    delay: 50, loop: true, callback: () => {
      for (let i = 0; i < field.count; i++) {
        if (done.has(i) || rig.x + 40 < mine(field.plotX(i), row.y).x) continue;
        done.add(i);
        each(i);
      }
    },
  });
  await drive(to.x, to.y, 2800);
  watch.remove();
  await drive(0, 0, 500 + Math.abs(to.x) * 1.3);
  rattle.stop();
  rig.setAngle(0);
}

/**
 * The field and the tractor that sows it. The field is one long strip of wheat,
 * worked in four stretches ("plots"), that grows over farm days (the rules are in src/systems/field.js): sown, it sprouts
 * overnight; then it wants watering on three days, and is ripe the day after the
 * third. A little picture over each plot says what it is waiting for: a drop
 * (water me), a moon (nothing to do until tomorrow), or a sparkle (ready to cut).
 *
 * Only the tractor is needed. It sows, and watering and cutting are done by tapping
 * each plot. The water truck and the combine, earned later, each do the whole field
 * in one go: they reach it through the `field` this returns.
 * `fieldState` is { get, save }: the field in the save. `load` puts what is cut
 * into the back of the robot's truck.
 */
function tractor(scene, { sfx, add, put, fieldState, load }) {
  const state = () => fieldState?.get() ?? LOCAL_FIELD;
  const keep = () => fieldState?.save();
  const origin = add.graphics();
  const plotX = (i) => PLOT.firstX + i * (PLOT.width + PLOT.gap);

  // ----- the field -----
  // It is drawn as one piece, so that it reads as a field and not as the beds of the
  // Crops page: one strip of earth with furrows running its whole length.
  const fieldLeft = plotX(0) - PLOT.width / 2;
  const fieldWidth = PLOT_COUNT * PLOT.width;
  const fieldTop = PLOT.y - PLOT.height / 2;
  const ground = add.graphics();
  ground.fillStyle(0x6b4423, 1).fillRoundedRect(fieldLeft - 8, fieldTop - 8, fieldWidth + 16, PLOT.height + 16, 22);
  ground.fillStyle(0x9a6a3a, 1).fillRoundedRect(fieldLeft, fieldTop, fieldWidth, PLOT.height, 14);
  // Watered soil is darker: each plot has its own patch, under the furrows.
  const patches = Array.from({ length: PLOT_COUNT }, (_, i) => {
    const wet = add.graphics().setAlpha(0);
    wet.fillStyle(0x5f3a1a, 1).fillRect(plotX(i) - PLOT.width / 2, fieldTop, PLOT.width, PLOT.height);
    return wet;
  });
  // The dark edge again over the ends, so a wet patch keeps the field's round corners.
  const rim = add.graphics();
  rim.lineStyle(8, 0x6b4423, 1).strokeRoundedRect(fieldLeft - 4, fieldTop - 4, fieldWidth + 8, PLOT.height + 8, 18);
  const furrows = add.graphics();
  furrows.fillStyle(0x7a4b22, 1);
  for (const row of WHEAT.rows) furrows.fillRoundedRect(fieldLeft + 12, PLOT.y + row + 16, fieldWidth - 24, 7, 3);
  furrows.fillRoundedRect(fieldLeft + 12, PLOT.y - 58, fieldWidth - 24, 5, 2);

  const plots = Array.from({ length: PLOT_COUNT }, (_, i) => {
    const cx = plotX(i);
    const cy = PLOT.y;
    // Seed, lying along the rows until it sprouts.
    const seeds = add.graphics().setAlpha(0);
    seeds.fillStyle(0xf2d9a0, 1);
    for (const row of WHEAT.rows) {
      for (let k = 0; k < 7; k++) seeds.fillCircle(cx - PLOT.width / 2 + 14 + k * 21.6, cy + row + 8, 3.5);
    }
    const plants = WHEAT.rows.flatMap((row) => WHEAT.across.map((dx) => put(cx + dx, cy + row, '🌱', 30).setScale(0)));
    return { cx, cy, wet: patches[i], seeds, plants, badge: null, sway: null, bob: null };
  });

  /** Draw plot `i` as the save says it is. */
  const show = (i, pop = false) => {
    const plot = state().plots[i];
    const { wet, seeds, plants, badge } = plots[i];
    wet.setAlpha(plot.watered ? 1 : 0);
    seeds.setAlpha(plot.stage === STAGE.SOWN ? 1 : 0);
    // Green and small while it grows; gold and tall when it is ripe.
    const look = {
      [STAGE.SPROUT]: ['🌱', 30, 1, null],
      [STAGE.GROWING]: ['🌿', 38, 1, null],
      [STAGE.TALL]: ['🌾', 42, 1, 0xb8e986],
      [STAGE.RIPE]: ['🌾', 52, 1, null],
    }[plot.stage];
    plots[i].sway?.stop();
    plots[i].sway = null;
    plants.forEach((plant) => {
      scene.tweens.killTweensOf(plant);
      plant.setAngle(0).clearTint();
      if (!look) return plant.setScale(0);
      plant.setText(look[0]).setFontSize(look[1]).setScale(look[2]);
      if (look[3]) plant.setTint(look[3]);
      if (pop) scene.tweens.add({ targets: plant, scale: { from: 0.5, to: look[2] }, duration: 240, ease: 'Back.out' });
    });
    if (plot.stage === STAGE.RIPE) {
      plots[i].sway = scene.tweens.add({ targets: plants, angle: { from: -8, to: 8 }, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
    // What it is waiting for.
    const wants = plotWants(plot);
    plots[i].bob?.stop();
    plots[i].bob = null;
    badge.setText({ water: '💧', night: '🌙', ready: '✨' }[wants] ?? '').setY(BADGE_Y).setScale(1);
    if (wants === 'water' || wants === 'ready') {
      plots[i].bob = scene.tweens.add({ targets: badge, y: badge.y - 10, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  };

  const drops = (i) => Promise.all([0, 1, 2].map(async (k) => {
    const drop = put(plots[i].cx - 44 + k * 44, plots[i].cy - PLOT.height / 2 - 36, '💧', 26);
    await tw(scene, { targets: drop, y: plots[i].cy, alpha: 0.2, delay: k * 90, duration: 380, ease: 'Quad.in' });
    drop.destroy();
  }));
  /** Water plot `i`, if it wants it. `byHand` brings the watering can. */
  const water = async (i, byHand) => {
    if (!waterPlot(state(), i)) return false;
    keep();
    if (byHand) {
      const can = wateringCan(add, plots[i].cx + 40, plots[i].cy - PLOT.height / 2 - 20);
      sfx.splash();
      await tw(scene, { targets: can, angle: -38, duration: 220, ease: 'Sine.out' });
      await drops(i);
      can.destroy();
    } else {
      sfx.splash();
      await drops(i);
    }
    sfx.pop(3);
    show(i);
    return true;
  };
  /** Cut plot `i`, if it is ripe: the wheat hops into the back of the truck. */
  const cut = async (i) => {
    if (!harvestPlot(state(), i)) return false;
    keep();
    plots[i].sway?.stop();
    plots[i].bob?.stop();
    plots[i].badge.setText('');
    sfx.rustle();
    // The wheat goes over to the truck one stalk after another, close behind each other.
    await Promise.all(plots[i].plants.map(async (plant, k) => {
      const home = { x: plant.x, y: plant.y };
      const at = load?.spot(FIELD_CROP);
      const m = origin.getWorldTransformMatrix();
      const to = at ? { x: (at.x - m.tx) / m.scaleX, y: (at.y - m.ty) / m.scaleY } : { x: home.x, y: home.y - 140 };
      const wait = k * 130;
      scene.time.delayedCall(wait, () => sfx.pop(k + 3));
      plant.setAngle(0);
      scene.tweens.add({ targets: plant, x: to.x, delay: wait, duration: 440, ease: 'Sine.inOut' });
      await tw(scene, { targets: plant, y: Math.min(home.y, to.y) - 110, scale: 0.8, delay: wait, duration: 220, ease: 'Quad.out' });
      await tw(scene, { targets: plant, y: to.y, scale: 0.6, duration: 220, ease: 'Quad.in' });
      plant.setScale(0).setPosition(home.x, home.y);
      // A plot fills half a heap, however many stalks are drawn in it.
      if (k < 4) load?.add(FIELD_CROP);
    }));
    show(i);
    return true;
  };

  // ----- the tractor, with its seeder hitched on behind -----
  const seeder = add.graphics();
  seeder.lineStyle(7, 0x37474f, 1).lineBetween(-96, -34, -128, -34);
  seeder.fillStyle(0xfdd835, 1).fillPoints([{ x: -190, y: -78 }, { x: -124, y: -78 }, { x: -136, y: -34 }, { x: -178, y: -34 }], true);
  seeder.lineStyle(4, 0xb28900, 1).strokePoints([{ x: -190, y: -78 }, { x: -124, y: -78 }, { x: -136, y: -34 }, { x: -178, y: -34 }], true);
  seeder.lineStyle(5, 0x546e7a, 1);
  for (const x of [-172, -157, -142]) seeder.lineBetween(x, -34, x, -8);
  seeder.fillStyle(0x263238, 1).fillCircle(-157, -16, 16);
  seeder.fillStyle(0xfdd835, 1).fillCircle(-157, -16, 6);
  const rig = add.container(0, 0, [seeder, vehicle(add, 0, 'tractor', [240, 200], 191)]);

  // ----- the tools that stand in for a vehicle he has not earned yet -----
  const can = wateringCan(add, 0, TOOL_Y).setScale(3).setVisible(false);
  // A sickle: a long wooden handle, and at the top of it a crescent blade that
  // curves over and comes to a point. It is drawn from where the blade meets the handle.
  const blade = add.graphics();
  const turn = (deg) => (deg * Math.PI) / 180;
  const crescent = [];
  // Round the outside, from the handle over the top to the point...
  for (let deg = 35; deg >= -172; deg -= 12) crescent.push({ x: -10 + Math.cos(turn(deg)) * 48, y: -6 + Math.sin(turn(deg)) * 48 });
  // ...and back along the inside, which is a tighter curve, so the blade tapers.
  for (let deg = -162; deg <= 35; deg += 12) crescent.push({ x: -3 + Math.cos(turn(deg)) * 36, y: 2 + Math.sin(turn(deg)) * 36 });
  blade.fillStyle(0xcfd8dc, 1).fillPoints(crescent, true);
  blade.lineStyle(5, 0x546e7a, 1).strokePoints(crescent, true);
  // The handle is about twice as long as the blade is tall, with a knob at the end.
  blade.fillStyle(0x8d5a2b, 1).fillRoundedRect(19, 16, 20, 104, 8);
  blade.fillCircle(29, 120, 13);
  blade.lineStyle(4, 0x5b3a1e, 1).strokeRoundedRect(19, 16, 20, 104, 8);
  blade.strokeCircle(29, 120, 13);
  blade.fillStyle(0x8d5a2b, 1).fillRect(22, 104, 14, 14);
  blade.lineStyle(3, 0x5b3a1e, 1).lineBetween(21, 44, 37, 44).lineBetween(21, 58, 37, 58);
  // A metal band where the blade is fixed on.
  blade.fillStyle(0x78909c, 1).fillRoundedRect(16, 14, 26, 14, 4);
  blade.lineStyle(3, 0x455a64, 1).strokeRoundedRect(16, 14, 26, 14, 4);
  const sickle = add.container(0, SICKLE_Y, [blade]).setScale(1.3).setVisible(false);
  // Where each tool hangs when it is not in use.
  can.homeY = TOOL_Y;
  sickle.homeY = SICKLE_Y;
  const tools = { water: can, harvest: sickle };

  // ----- the station: one vehicle, or its tool, is out at a time -----
  // Who does each job. The tractor sows; the water truck and the combine sign on
  // when they are earned (`register`), and until then a tool stands in.
  const crew = {};
  let out = null;       // what is standing at the station now: a vehicle or a tool
  let working = false;
  const homeY = (thing) => thing.homeY ?? 0;
  const standIn = (duty) => crew[duty]?.rig ?? tools[duty];
  /**
   * Put `next` at the station. The one that was there turns round and drives off to
   * the left, and then the new one drives in from the left: the digger is on the
   * right, and nothing should drive through it.
   */
  const bring = async (next, animate) => {
    if (next === out) return;
    const leaving = out;
    out = next;
    if (!animate) {
      leaving?.setVisible(false);
      next.setVisible(true).setPosition(0, homeY(next));
      return;
    }
    if (leaving) {
      scene.tweens.killTweensOf(leaving);
      const size = Math.abs(leaving.scaleX);
      leaving.setAngle(0).setScale(-size, size);
      sfx.engine(0.8);
      await tw(scene, { targets: leaving, x: -860, duration: 800, ease: 'Sine.in' });
      leaving.setVisible(false).setScale(size, size).setX(0);
    }
    scene.tweens.killTweensOf(next);
    next.setVisible(true).setPosition(-860, homeY(next)).setAngle(0);
    sfx.engine(0.9);
    await tw(scene, { targets: next, x: 0, duration: 900, ease: 'Sine.out' });
  };
  /** Whoever the field's job belongs to now comes out. */
  const refresh = (animate = true) => (working ? null : bring(standIn(dutyOf(state())), animate));

  const rev = async () => {
    sfx.engine(0.5);
    await tw(scene, { targets: rig, angle: { from: -3, to: 3 }, duration: 90, yoyo: true, repeat: 3 });
    rig.setAngle(0);
  };
  const sowAll = async () => {
    const bare = state().plots.map((plot, i) => (plot.stage === STAGE.BARE ? i : -1)).filter((i) => i >= 0);
    sowField(state());
    keep();
    await workTheField(scene, sfx, rig, origin, field, (i) => {
      if (!bare.includes(i)) return;
      // The seed is seen going in as the seeder passes.
      sfx.pop(2 + i);
      show(i, true);
      scene.tweens.add({ targets: plots[i].seeds, alpha: { from: 0, to: 1 }, duration: 300 });
    });
  };
  crew.sow = { rig, run: sowAll, idle: rev };

  /** With no vehicle for the job, the tool does one plot each tap. */
  const byHand = async (duty) => {
    const tool = tools[duty];
    const i = nextPlot(state(), duty);
    if (i < 0) return;
    const over = { x: plots[i].cx + (duty === 'water' ? 44 : 0), y: plots[i].cy - PLOT.height / 2 - 30 };
    await tw(scene, { targets: tool, x: over.x, y: over.y, duration: 420, ease: 'Sine.inOut' });
    if (duty === 'water') {
      await tw(scene, { targets: tool, angle: -38, duration: 200, ease: 'Sine.out' });
      await water(i, false);
    } else {
      await tw(scene, { targets: tool, angle: { from: -50, to: 40 }, duration: 160, yoyo: true, repeat: 1 });
      cut(i);
      await pause(scene, 300);
    }
    await tw(scene, { targets: tool, x: 0, y: homeY(tool), angle: 0, duration: 420, ease: 'Sine.inOut' });
  };
  const wobble = (thing) => tw(scene, { targets: thing, angle: { from: -10, to: 10 }, duration: 100, yoyo: true, repeat: 2, onComplete: () => thing.setAngle(0) });

  /** A tap on the station: whoever is out does their job, or says there is none today. */
  const tapStation = oneAtATime(async () => {
    if (working) return;
    const duty = dutyOf(state());
    const member = crew[duty];
    working = true;
    try {
      if (!hasWork(state())) {
        sfx.pop(1);
        await (member ? member.idle() : wobble(tools[duty]));
      } else if (member) {
        await member.run();
      } else {
        await byHand(duty);
      }
    } finally {
      working = false;
    }
    await refresh();
  });

  // Whoever is out, and has something to do, hops now and then: "tap me".
  scene.time.addEvent({
    delay: BECKON_MS, loop: true, callback: () => {
      if (working || !out || !hasWork(state()) || scene.tweens.isTweening(out)) return;
      const spark = put(0, -210, '✨', 44);
      scene.tweens.add({ targets: spark, y: spark.y - 36, alpha: 0, duration: 900, onComplete: () => spark.destroy() });
      scene.tweens.add({ targets: out, y: homeY(out) - 14, duration: 150, yoyo: true, repeat: 1, ease: 'Quad.out' });
    },
  });
  // What each plot is waiting for, at the top of the plot. They are drawn last, so
  // that whatever is at the station never hides one.
  plots.forEach((plot) => { plot.badge = put(plot.cx, BADGE_Y, '', 40); });

  const field = {
    count: PLOT_COUNT,
    needs: () => fieldNeeds(state()),
    wants: (i) => plotWants(state().plots[i]),
    /** The line the vehicles drive along, and each plot's place on it, in the wide world. */
    row: () => {
      const m = origin.getWorldTransformMatrix();
      return { from: m.tx + ROW.from * m.scaleX, to: m.tx + ROW.to * m.scaleX, y: m.ty + ROW.y * m.scaleY };
    },
    plotX: (i) => {
      const m = origin.getWorldTransformMatrix();
      return m.tx + plotX(i) * m.scaleX;
    },
    water: (i) => water(i, false),
    cut,
    /** A vehicle signs on for a job: `job` is 'water' or 'harvest', `member` is { rig, run, idle }. */
    register: (job, member) => {
      crew[job] = member;
      member.rig.setVisible(false);
      tools[job].setVisible(false);
      if (out === tools[job]) out = null;
      refresh(false);
    },
    tap: tapStation,
    /** A vehicle that has just been built drives in and shows itself, whatever the job of the day is. */
    showOff: async (job) => {
      const member = crew[job];
      if (!member || working) return;
      working = true;
      await bring(member.rig, true);
      await member.idle();
      await pause(scene, 900);
      working = false;
      await refresh();
    },
  };

  for (let i = 0; i < PLOT_COUNT; i++) show(i);
  rig.setVisible(false);
  refresh(false);

  return {
    zone: STATION,
    field,
    parts: [
      // The station: whoever is out does their job.
      { zone: STATION, tap: tapStation },
      // Each plot: water it, or cut it, by hand.
      ...plots.map((plot, i) => ({
        zone: rect(plot.cx - PLOT.width / 2, plot.cy - PLOT.height / 2, PLOT.width, PLOT.height),
        tap: oneAtATime(async () => {
          const wants = plotWants(state().plots[i]);
          if (wants === 'water') {
            await water(i, true);
            return refresh();
          }
          if (wants === 'ready') {
            await cut(i);
            return refresh();
          }
          if (wants === 'night') {
            // Nothing to do until tomorrow: the moon says so.
            sfx.pop(1);
            return wobble(plot.badge);
          }
          // Bare ground is the tractor's job: it gives a hop to say so.
          sfx.pop(2);
          return working || out !== rig ? null : tw(scene, { targets: rig, y: -16, duration: 150, yoyo: true, repeat: 1, ease: 'Quad.out' });
        }),
      })),
    ],
  };
}

// A field to draw if there is no save to keep one in.
const LOCAL_FIELD = newField();

/**
 * The water truck: it waters every plot that wants it, in one drive along the field.
 * It stands at the station only while watering is the field's job.
 */
function tanker(scene, { sfx, add, put, field }) {
  const origin = add.graphics();
  const rig = add.container(0, 0, [vehicle(add, 0, 'tanker', [260, 200], 191)]);
  const f = field?.();
  // With nothing to water, it squirts a little into the air instead.
  const squirt = async () => {
    sfx.splash();
    await Promise.all([0, 1, 2, 3, 4].map(async (k) => {
      const drop = put(-70 + k * 12, -150, '💧', 24);
      await tw(scene, { targets: drop, x: drop.x - 60 + k * 30, y: -230 + Math.abs(k - 2) * 20, duration: 350, ease: 'Quad.out' });
      await tw(scene, { targets: drop, y: -20, alpha: 0, duration: 420, ease: 'Quad.in' });
      drop.destroy();
    }));
  };
  f?.register('water', { rig, run: () => workTheField(scene, sfx, rig, origin, f, (i) => { f.water(i); }), idle: squirt });
  return {
    zone: STATION,
    tap: () => (f ? f.tap() : squirt()),
    // When it is first built it drives in and shows itself, whatever the day's job is.
    demo: () => (f ? f.showOff('water') : squirt()),
  };
}

// What the digger might turn up.
const BURIED = ['🦴', '💎', '🥔', '🪱', '👢', '🪙', '🥕'];

function digger(scene, { sfx, add, put }) {
  // It stands at the right-hand side of the yard and faces left, so it digs towards
  // the middle. Its drawing faces right, so everything here is the mirror of that.
  const spot = { x: -140, y: 12 };   // where it digs
  const heap = { x: -196, y: 14 };   // where the earth goes
  const hole = add.ellipse(spot.x, spot.y, 76, 26, 0x3b2414).setScale(0);
  const mound = add.ellipse(heap.x, heap.y, 66, 50, 0x8d5a2b).setOrigin(0.5, 1).setScale(0);
  const body = vehicle(add, 0, 'digger', [200, 180], 176).setFlipX(true);
  // The arm is one stiff piece that swings on the body: boom, stick and bucket.
  const joint = { x: -(150 - 100) * VEHICLE, y: body.y + (70 - 90) * VEHICLE };
  const arm = add.graphics();
  arm.lineStyle(16, 0x8d6e00, 1).lineBetween(0, 0, 62, -58).lineBetween(62, -58, 104, 14);
  arm.lineStyle(10, 0xfbc02d, 1).lineBetween(0, 0, 62, -58).lineBetween(62, -58, 104, 14);
  arm.fillStyle(0x455a64, 1).fillCircle(62, -58, 9);
  arm.fillStyle(0x546e7a, 1).fillPoints([{ x: 88, y: 10 }, { x: 122, y: 10 }, { x: 116, y: 40 }, { x: 96, y: 44 }, { x: 84, y: 30 }], true);
  arm.lineStyle(4, 0x263238, 1).strokePoints([{ x: 88, y: 10 }, { x: 122, y: 10 }, { x: 116, y: 40 }, { x: 96, y: 44 }, { x: 84, y: 30 }], true);
  // Mirrored, the arm turns the other way to come down.
  const UP = 18;
  const DOWN = -26;
  const swing = add.container(joint.x, joint.y, [arm]).setScale(-1, 1).setAngle(UP);
  return {
    zone: rect(-140, -158, 230, 168),
    // Three scoops: the hole gets deeper and the heap higher. Then something it has
    // dug up pops out, and the earth goes back.
    tap: oneAtATime(async () => {
      for (let scoop = 1; scoop <= 3; scoop++) {
        sfx.engine(0.35);
        await tw(scene, { targets: swing, angle: DOWN, duration: 380, ease: 'Sine.in' });
        sfx.thud();
        scene.tweens.add({ targets: hole, scale: scoop / 3, duration: 200 });
        // Earth flies from the bucket to the heap.
        for (let i = 0; i < 5; i++) {
          const clod = add.circle(spot.x + 10 - i * 5, spot.y - 6, 6, 0x8d5a2b);
          scene.tweens.add({ targets: clod, x: heap.x + 16 - i * 8, duration: 420, delay: i * 40, ease: 'Sine.inOut' });
          scene.tweens.add({ targets: clod, y: spot.y - 80, duration: 210, delay: i * 40, yoyo: true, ease: 'Quad.out', onComplete: () => clod.destroy() });
        }
        await tw(scene, { targets: swing, angle: UP, duration: 420, ease: 'Sine.out' });
        scene.tweens.add({ targets: mound, scale: scoop / 3, duration: 200, ease: 'Back.out' });
      }
      const find = put(spot.x, spot.y - 6, BURIED[Math.floor(Math.random() * BURIED.length)], 50).setScale(0);
      sfx.chime();
      await tw(scene, { targets: find, y: spot.y - 74, scale: 1, duration: 360, ease: 'Back.out' });
      await tw(scene, { targets: find, angle: { from: -12, to: 12 }, duration: 110, yoyo: true, repeat: 3 });
      await pause(scene, 900);
      await Promise.all([find, hole, mound].map((thing) => tw(scene, { targets: thing, scale: 0, duration: 400, ease: 'Quad.in' })));
      find.destroy();
    }),
  };
}

/**
 * The combine harvester: it cuts every ripe plot, in one drive along the field. It
 * stands at the station only while there is wheat to cut.
 */
function combine(scene, { sfx, add, put, field }) {
  const origin = add.graphics();
  const rig = add.container(0, 0, [vehicle(add, 0, 'combine', [300, 220], 210)]);
  const f = field?.();
  // With nothing ripe, it rumbles and shakes where it stands.
  const rumble = async () => {
    sfx.engine(0.7);
    await tw(scene, { targets: rig, angle: { from: -2.5, to: 2.5 }, duration: 90, yoyo: true, repeat: 5 });
    rig.setAngle(0);
  };
  f?.register('harvest', { rig, run: () => workTheField(scene, sfx, rig, origin, f, (i) => { f.cut(i); }), idle: rumble });
  return {
    zone: STATION,
    tap: () => (f ? f.tap() : rumble()),
    demo: () => (f ? f.showOff('harvest') : rumble()),
  };
}

// ---------- crops: beds he waters, grows, ripens and picks ----------

// One bed is one tap target, so it is as big as a building's door.
const BED = { width: 130, height: 150, gap: 12 };
// Where the four plants stand in a bed, from its middle.
const PLANTS = [[-30, -34], [30, -34], [-30, 28], [30, 28]];

/** A little watering can, drawn with its spout to the left, pivoting on its handle. */
function wateringCan(add, x, y) {
  const g = add.graphics();
  g.fillStyle(0x4f83cc, 1).fillRoundedRect(-18, -14, 36, 30, 6);
  g.lineStyle(6, 0x4f83cc, 1).lineBetween(-16, 4, -40, -12);
  g.fillStyle(0x3b6cb0, 1).fillCircle(-42, -14, 7);
  g.lineStyle(5, 0x3b6cb0, 1).strokeEllipse(20, 0, 18, 24);
  return add.container(x, y, [g]).setScale(1.5);
}

/**
 * A plot of beds lying flat in the field, centred on the builder's origin. Each bed
 * grows one crop, and each tap takes it one step on: water it, it grows, it ripens,
 * pick it. What is picked hops straight into the back of the robot's truck, which
 * is parked beside the beds: `load` is { spot(crop), add(crop) }, the scene's side of
 * that (where in the truck a crop goes, and putting one there).
 * `crops` is one picture per bed. A `boxed` plot is a wooden planter. `wheat` adds
 * a field of wheat along the back of the page.
 */
function plot(scene, { sfx, add, put, load }, { crops, boxed = false, wheat = false }) {
  const n = crops.length;
  const total = n * BED.width + (n - 1) * BED.gap;
  const left = -total / 2;
  const top = -BED.height / 2;

  if (wheat) {
    // Behind the buildings, from one end of the page to the other.
    const w = add.graphics();
    w.fillStyle(0xd9a93a, 1).fillRoundedRect(-330, -178, 980, 84, 26);
    w.fillStyle(0xe8c14a, 1).fillRoundedRect(-330, -178, 980, 70, 26);
    w.lineStyle(4, 0xd9a93a, 1);
    for (let x = -300; x < 640; x += 36) w.lineBetween(x, -170, x + 10, -116);
    for (let i = 0; i < 9; i++) {
      const ear = put(-290 + i * 112, -150, '🌾', 44);
      scene.tweens.add({ targets: ear, angle: { from: -7, to: 7 }, duration: 1500 + (i % 3) * 300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  // Something drawn at the plot's own origin, to measure the wide world against.
  const origin = add.graphics();

  const beds = crops.map((crop, b) => {
    const cx = left + BED.width / 2 + b * (BED.width + BED.gap);
    const g = add.graphics();
    const edge = boxed ? 0xb9793f : 0x6b4423;
    g.fillStyle(edge, 1).fillRoundedRect(cx - BED.width / 2, top, BED.width, BED.height, boxed ? 8 : 16);
    if (boxed) g.lineStyle(3, 0x8d5a2b, 1).strokeRoundedRect(cx - BED.width / 2, top, BED.width, BED.height, 8);
    const inset = boxed ? 12 : 8;
    g.fillStyle(0x8d5a2b, 1).fillRoundedRect(cx - BED.width / 2 + inset, top + inset, BED.width - inset * 2, BED.height - inset * 2, 10);
    // Watered soil is darker. It is drawn over the dry soil and faded in.
    const wet = add.graphics().setAlpha(0);
    wet.fillStyle(0x5f3a1a, 1).fillRoundedRect(cx - BED.width / 2 + inset, top + inset, BED.width - inset * 2, BED.height - inset * 2, 10);
    const furrows = add.graphics();
    furrows.fillStyle(0x7a4b22, 1);
    for (const dy of [-22, 40]) furrows.fillRoundedRect(cx - 44, dy, 88, 6, 3);
    const plants = PLANTS.map(([dx, dy]) => put(cx + dx, dy, '🌱', 34).setScale(0));

    let stage = 0; // 0 bare, 1 sprouting, 2 grown, 3 ripe
    const drops = () => Promise.all([0, 1, 2].map(async (i) => {
      const drop = put(cx - 30 + i * 30, top - 30, '💧', 24);
      await tw(scene, { targets: drop, y: 6, alpha: 0.2, delay: i * 90, duration: 380, ease: 'Quad.in' });
      drop.destroy();
    }));
    const show = (char, px, scale) => Promise.all(plants.map((plant, i) => {
      plant.setText(char).setFontSize(px);
      return tw(scene, { targets: plant, scale: { from: scale * 0.5, to: scale }, delay: i * 60, duration: 240, ease: 'Back.out' });
    }));
    /** One step on. `byHand` is a tap; otherwise it is the rain, which never picks. */
    const step = oneAtATime(async (byHand = true) => {
      if (stage === 0) {
        stage = 1;
        if (byHand) {
          const can = wateringCan(add, cx + 34, top - 20);
          sfx.splash();
          await tw(scene, { targets: can, angle: -38, duration: 220, ease: 'Sine.out' });
          await drops();
          can.destroy();
        } else {
          await drops();
        }
        scene.tweens.add({ targets: wet, alpha: 1, duration: 300 });
        sfx.pop(2);
        await show('🌱', 34, 1);
      } else if (stage === 1) {
        stage = 2;
        if (!byHand) await drops();
        sfx.pop(4);
        await show('🌿', 44, 1);
      } else if (stage === 2) {
        stage = 3;
        if (!byHand) await drops();
        sfx.chime();
        await show(crop, 46, 1.1);
      } else if (byHand) {
        // Picked: each one hops over into the truck, and the bed is bare and dry again.
        for (const [i, plant] of plants.entries()) {
          const home = { x: plant.x, y: plant.y };
          // Where this crop is heaped in the truck, measured in this plot's own space.
          const at = load?.spot(crop);
          const m = origin.getWorldTransformMatrix();
          const to = at ? { x: (at.x - m.tx) / m.scaleX, y: (at.y - m.ty) / m.scaleY } : { x: home.x, y: home.y - 120 };
          sfx.pop(i + 4);
          scene.tweens.add({ targets: plant, x: to.x, duration: 440, ease: 'Sine.inOut' });
          await tw(scene, { targets: plant, y: Math.min(home.y, to.y) - 110, scale: 0.8, duration: 220, ease: 'Quad.out' });
          await tw(scene, { targets: plant, y: to.y, scale: 0.6, duration: 220, ease: 'Quad.in' });
          plant.setScale(0).setPosition(home.x, home.y);
          load?.add(crop);
        }
        stage = 0;
        scene.tweens.add({ targets: wet, alpha: 0, duration: 500 });
      }
    });
    return { zone: rect(cx - BED.width / 2, top, BED.width, BED.height), tap: () => step(true), rain: () => step(false) };
  });

  return {
    zone: rect(left, top, total, BED.height),
    // Every bed is its own thing to tap.
    parts: beds.map(({ zone, tap }) => ({ zone, tap })),
    // The rain cloud takes every bed one step on, but leaves the picking to him.
    water: () => beds.forEach((bed) => bed.rain()),
  };
}

// The crops grow in four stages, each with one more bed and one more crop.
const planter = (scene, api) => plot(scene, api, { crops: ['🥕'], boxed: true });
const garden = (scene, api) => plot(scene, api, { crops: ['🥕', '🍅'] });
const field = (scene, api) => plot(scene, api, { crops: ['🥕', '🍅', '🌽'] });
const bigfield = (scene, api) => plot(scene, api, { crops: ['🥕', '🍅', '🌽', '🎃'], wheat: true });

function well(scene, { sfx, add, put }) {
  const x = 78;
  const y = 462;
  const d = depthAt(y + 34);
  const g = add.graphics().setDepth(d);
  g.fillStyle(0x6b4423, 1).fillRect(x - 42, y - 82, 8, 86).fillRect(x + 34, y - 82, 8, 86);
  g.fillStyle(0xa9442b, 1).fillTriangle(x - 58, y - 78, x, y - 116, x + 58, y - 78);
  g.fillStyle(0x263238, 1).fillEllipse(x, y, 84, 26);
  const rope = add.rectangle(x, y - 78, 4, 34, 0x5d4037).setOrigin(0.5, 0).setDepth(d);
  const bucket = put(x, y - 34, '🪣', 30).setDepth(d);
  // The stone wall is drawn last, so the bucket goes down behind it.
  const wall = add.graphics().setDepth(d + 0.01);
  wall.fillStyle(0x90a4ae, 1).fillRoundedRect(x - 44, y - 4, 88, 40, 8);
  wall.lineStyle(3, 0x607d8b, 1);
  for (const dy of [8, 22]) wall.lineBetween(x - 44, y + dy, x + 44, y + dy);
  return {
    zone: rect(x - 58, y - 116, 116, 156),
    // The bucket goes down, splashes, and comes back up with water.
    tap: oneAtATime(async () => {
      sfx.creak();
      scene.tweens.add({ targets: rope, scaleY: 2.4, duration: 500 });
      await tw(scene, { targets: bucket, y: y + 14, duration: 500, ease: 'Sine.in' });
      sfx.splash();
      await pause(scene, 300);
      scene.tweens.add({ targets: rope, scaleY: 1, duration: 600 });
      await tw(scene, { targets: bucket, y: y - 34, duration: 600, ease: 'Sine.out' });
      const drop = put(x + 24, y - 40, '💧', 26).setDepth(d + 0.03);
      await tw(scene, { targets: drop, y: y - 4, alpha: 0, duration: 500, ease: 'Quad.in' });
      drop.destroy();
    }),
  };
}

function beehive(scene, { sfx, add, put }) {
  const x = 1190;
  const y = 410;
  const d = depthAt(y + 30);
  const g = add.graphics().setDepth(d);
  g.fillStyle(0x6b4423, 1).fillRect(x - 30, y + 14, 8, 22).fillRect(x + 22, y + 14, 8, 22).fillRect(x - 38, y + 8, 76, 8);
  g.fillStyle(0xf2b632, 1);
  [[0, 56], [-14, 50], [-28, 40], [-40, 26]].forEach(([dy, w]) => g.fillEllipse(x, y + dy - 6, w, 20));
  g.lineStyle(3, 0xb9791a, 1);
  [0, -14, -28].forEach((dy) => g.strokeEllipse(x, y + dy - 6, 56 - Math.abs(dy) * 0.5, 20));
  g.fillStyle(0x3b2414, 1).fillEllipse(x, y - 4, 16, 12);
  return {
    zone: rect(x - 44, y - 62, 88, 100),
    // Bees fly out, loop around, and come home.
    tap: oneAtATime(async () => {
      sfx.buzz();
      await Promise.all([0, 1, 2].map(async (i) => {
        const bee = put(x, y - 4, '🐝', 26).setDepth(depthAt(600));
        const out = { x: x - 150 - i * 60, y: y - 60 + i * 50 };
        await tw(scene, { targets: bee, x: out.x, y: out.y, duration: 520 + i * 80, ease: 'Sine.inOut' });
        await tw(scene, { targets: bee, x: out.x - 40, y: out.y + 34, duration: 300, yoyo: true, ease: 'Sine.inOut' });
        await tw(scene, { targets: bee, x, y: y - 4, duration: 520 + i * 80, ease: 'Sine.inOut' });
        bee.destroy();
      }));
    }),
  };
}

function scarecrow(scene, { sfx, add, put }) {
  const x = 806;
  const y = 396;
  const d = depthAt(y + 40);
  const g = add.graphics();
  g.fillStyle(0x8d5a2b, 1).fillRect(-4, -70, 8, 110).fillRect(-44, -48, 88, 8);
  g.fillStyle(0x4f83cc, 1).fillRoundedRect(-22, -52, 44, 46, 8);
  g.fillStyle(0xf2c94c, 1).fillRect(-50, -50, 10, 12).fillRect(40, -50, 10, 12);
  g.fillStyle(0xf5deb3, 1).fillCircle(0, -70, 17);
  g.fillStyle(0x8d5a2b, 1).fillTriangle(-24, -80, 0, -108, 24, -80).fillRect(-28, -82, 56, 6);
  g.fillStyle(0x2b2118, 1).fillCircle(-6, -72, 2.5).fillCircle(6, -72, 2.5);
  const body = add.container(x, y, [g]).setDepth(d);
  const perch = { x: x + 44, y: y - 62 };
  const crow = put(perch.x, perch.y, '🐦‍⬛', 30).setDepth(d + 0.01);
  return {
    zone: rect(x - 52, y - 112, 104, 156),
    // The scarecrow wobbles and the crow flaps off, then sneaks back.
    tap: oneAtATime(async () => {
      scene.tweens.add({ targets: body, angle: { from: -9, to: 9 }, duration: 90, yoyo: true, repeat: 3, onComplete: () => body.setAngle(0) });
      sfx.caw();
      await tw(scene, { targets: crow, x: perch.x + 240, y: perch.y - 230, duration: 800, ease: 'Sine.in' });
      await pause(scene, 1400);
      await tw(scene, { targets: crow, x: perch.x, y: perch.y, duration: 900, ease: 'Sine.out' });
    }),
  };
}

function raincloud(scene, { sfx, add, put, water }) {
  const x = 560;
  const y = 86;
  const puffs = add.graphics();
  const draw = (colour) => {
    puffs.clear().fillStyle(colour, 1);
    puffs.fillEllipse(0, 0, 170, 62).fillEllipse(-56, 12, 110, 50).fillEllipse(60, 14, 120, 48).fillEllipse(8, -22, 96, 56);
  };
  draw(0xf5f7fa);
  const cloud = add.container(x, y, [puffs]).setDepth(0.3);
  scene.tweens.add({ targets: cloud, x: x + 18, duration: 4200, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  // The rainbow sits behind the ground, so only the arch above the horizon shows.
  const bow = add.graphics().setDepth(0.2).setAlpha(0);
  [0xef4444, 0xf59e0b, 0xfde047, 0x22c55e, 0x3b82f6, 0xa855f7].forEach((colour, i) => {
    bow.lineStyle(14, colour, 0.85);
    bow.beginPath();
    // Centred on the screen whatever part of the sky the cloud is in (see PLACE).
    bow.arc(680, 336, 280 - i * 14, Math.PI, 0, false);
    bow.strokePath();
  });
  return {
    zone: rect(x - 120, y - 56, 240, 106),
    // The cloud turns grey and rains, the crops below get a drink, and then a rainbow
    // comes out for a while.
    tap: oneAtATime(async () => {
      draw(0x9aa5b1);
      sfx.rain();
      scene.time.delayedCall(900, () => water?.());
      for (let i = 0; i < 26; i++) {
        const drop = add.rectangle(cloud.x - 90 + ((i * 53) % 180), y + 30, 4, 16, 0x4fc3f7).setDepth(0.35);
        scene.tweens.add({ targets: drop, y: HORIZON + 40, alpha: 0.2, delay: i * 70, duration: 520, ease: 'Quad.in', onComplete: () => drop.destroy() });
      }
      await pause(scene, 2200);
      draw(0xf5f7fa);
      sfx.chime();
      await tw(scene, { targets: bow, alpha: 1, duration: 900 });
      await pause(scene, 6000);
      await tw(scene, { targets: bow, alpha: 0, duration: 1200 });
    }),
  };
}

const UPGRADES = {
  tent, cabin, farmhouse, bighouse,
  fence, barn, silo, windmill, tree, garage, workshop, depot, coop, pigpen, stables,
  dock, boat, tractor, tanker, digger, combine, balloon, moon,
  pond, planter, garden, field, bigfield, well, beehive, scarecrow, raincloud,
};

// Where each upgrade stands on its page (rewards.json says which page that is).
// `anchor` is the middle of its foot in the builder's own coordinates, `at` is where
// that point goes on the page, and `scale` is how big it is drawn. Buildings are
// large and stand along the back of their page. The front right of every page is
// kept clear, because that is where the truck parks, and so are the two ends of the
// road, where the arrows to the next page are.
const PLACE = {
  // Home: the house, the tree, the well and the workshop, with the fence behind.
  tent: { anchor: [170, BASE], at: [215, 345], scale: 1.3 },
  cabin: { anchor: [170, BASE], at: [215, 345], scale: 1.3 },
  farmhouse: { anchor: [170, BASE], at: [215, 345], scale: 1.3 },
  bighouse: { anchor: [170, BASE], at: [218, 345], scale: 1.25 },
  tree: { anchor: [385, 304], at: [478, 330], scale: 1.2 },
  well: { anchor: [78, 498], at: [650, 358], scale: 1.25 },
  // The workshop's three stages are drawn around the middle of their foot. Each is
  // wider than the last and grows to the right, where the back row has room.
  garage: { anchor: [0, 0], at: [985, 345], scale: 1 },
  workshop: { anchor: [0, 0], at: [1000, 345], scale: 1 },
  depot: { anchor: [0, 0], at: [1035, 345], scale: 1 },
  // The fence runs along the back, behind everything.
  fence: { anchor: [640, BASE], at: [640, BASE], scale: 1 },
  // Animals: the coop, the stables and the barn along the back, each with its
  // animals' food in front or beside it, and the pig pen out in the field.
  coop: { anchor: [1178, 304], at: [245, 340], scale: 1.6 },
  stables: { anchor: [0, 0], at: [552, 352], scale: 1 },
  barn: { anchor: [560, BASE], at: [975, 352], scale: 1.18 },
  pigpen: { anchor: [0, 0], at: [475, 474], scale: 1 },
  // Crops. The plot of beds lies flat in the field, under anything he places.
  // The windmill stands a little in from the edge, so its sails clear the moon.
  windmill: { anchor: [840, BASE], at: [295, 330], scale: 1.25 },
  scarecrow: { anchor: [806, 436], at: [560, 372], scale: 1.3 },
  beehive: { anchor: [1190, 446], at: [780, 366], scale: 1.4 },
  silo: { anchor: [717, BASE], at: [1010, 326], scale: 1.2 },
  // The four stages of the plot are drawn around their own middle, so each new one
  // spreads out from the same spot.
  planter: { anchor: [0, 0], at: [468, 467], scale: 1, depth: 0.9 },
  garden: { anchor: [0, 0], at: [468, 467], scale: 1, depth: 0.9 },
  field: { anchor: [0, 0], at: [468, 467], scale: 1, depth: 0.9 },
  bigfield: { anchor: [0, 0], at: [468, 467], scale: 1, depth: 0.9 },
  // In the sky over the beds, behind the hills, so the rainbow's feet are hidden.
  raincloud: { anchor: [560, 86], at: [520, 56], scale: 1, depth: 0.3 },
  // The pond fills most of its page, and lies flat too. The dock runs out from its
  // left bank, seen from the side, and the boat is moored on the water.
  pond: { anchor: [400, 512], at: [500, 432], scale: 1.75, depth: 0.9 },
  dock: { anchor: [0, 0], at: [300, 424], scale: 1.3 },
  boat: { anchor: [0, 0], at: [650, 452], scale: 1.4 },
  // The balloon travels: it lands on one page at a time, at that page's pad (`pads`),
  // which is a clear patch of ground where its basket stands. `at` is the pad on
  // the page it is built on.
  balloon: {
    anchor: [0, 0], at: [520, 540], scale: 1.2,
    pads: { pond: [950, 380], animals: [1192, 374], home: [520, 540], crops: [1160, 374], yard: [96, 380] },
  },
  // The moon is in the sky: fixed to the screen (`sky`), so it is overhead on every
  // page, and `at` is a place on the screen, not on a page. It is at the top left,
  // because the top right is where the sun and the parent gate are, and it stays
  // bright at night.
  moon: { anchor: [0, 0], at: [112, 92], scale: 1, depth: NIGHT_DEPTH + 10, sky: true },
  // The yard. The three farming vehicles share one place, the station behind the
  // field, where only the one whose job it is stands (see `tractor`). The field's
  // plots are drawn by the tractor (see PLOT), which is the vehicle that brings the
  // field with it. The digger is a toy of its own, over at the right.
  tractor: { anchor: [0, 0], at: [476, 376], scale: 1 },
  tanker: { anchor: [0, 0], at: [476, 376], scale: 1 },
  combine: { anchor: [0, 0], at: [476, 376], scale: 1 },
  digger: { anchor: [0, 0], at: [1096, 376], scale: 1 },
};

export const UPGRADE_IDS = Object.keys(UPGRADES).filter((id) => PLACE[id]);

/** A stand-in for `scene.add` that puts everything it makes into `layer`. */
function addInto(scene, layer) {
  return new Proxy(scene.add, {
    get(target, name) {
      const make = target[name];
      if (typeof make !== 'function') return make;
      return (...args) => {
        const made = make.apply(target, args);
        // Anything that was handed to a container of its own is already inside the layer.
        if (made?.setPosition && !made.parentContainer) layer.add(made);
        return made;
      };
    },
  });
}

/**
 * Draw one upgrade on the farm and return { id, pivot, zone, depth, scale, parts, tap, water }.
 * `pivot` is the whole upgrade as one object, standing on its foot, so it can be
 * grown, shrunk or nudged as a unit. `parts` are its tap targets, each { zone, tap }:
 * most buildings have one, and a builder with several returns its own `parts`. `tap`
 * shows what the building does (its first part). `api` is { sfx, openWardrobe, water,
 * count, countTop, night, travel, load, fieldState, field } (see Home.js),
 * and `left` is where its page starts in the wide world. Something in the sky is
 * fixed to the screen instead: it comes back with `sky` set and belongs to no page.
 * `page` is the page it is on, which matters only to something that travels.
 */
export function buildUpgrade(scene, id, api, pageLeft = 0, page = null) {
  const found = PLACE[id];
  const build = UPGRADES[id];
  if (!found || !build) return null;
  // Something that travels stands on the pad of whichever page it is on.
  const place = { ...found, at: found.pads?.[page] ?? found.at };
  const sky = Boolean(place.sky);
  const left = sky ? 0 : pageLeft;
  const scale = place.scale ?? 1;
  const depth = place.depth ?? depthAt(place.at[1]);
  const pivot = scene.add.container(left + place.at[0], place.at[1]).setScale(scale).setDepth(depth);
  if (sky) pivot.setScrollFactor(0, 0, true);
  const layer = scene.add.container(-place.anchor[0], -place.anchor[1]);
  pivot.add(layer);
  const put = (x, y, char, px) => {
    const text = emoji(scene, x, y, char, px);
    layer.add(text);
    return text;
  };
  const built = build(scene, { ...api, add: addInto(scene, layer), put });
  // From the builder's own coordinates to the wide world.
  const toWorld = (z) => rect(
    left + place.at[0] + (z.x - place.anchor[0]) * scale,
    place.at[1] + (z.y - place.anchor[1]) * scale,
    z.width * scale,
    z.height * scale,
  );
  const parts = (built.parts ?? [{ zone: built.zone, tap: built.tap }]).map((part) => ({ zone: toWorld(part.zone), tap: part.tap }));
  // A building is tapped in front of itself but behind anything he has placed.
  // `tap` is what it does when it is first built, to show what it is for.
  return { id, pivot, zone: toWorld(built.zone), depth: depth + 0.5, scale, parts, tap: built.demo ?? parts[0].tap, water: built.water, field: built.field, sky };
}

/** Is this upgrade in the sky, fixed to the screen and over every page? */
export const isSky = (id) => Boolean(PLACE[id]?.sky);
/** Does this upgrade travel from page to page? */
export const travels = (id) => Boolean(PLACE[id]?.pads);

/**
 * Where an upgrade stands: { x, y } of its foot. `left` is where its page starts,
 * or for something in the sky, where the view is. `page` picks the pad of something
 * that travels.
 */
export function upgradeSpot(id, left = 0, page = null) {
  const place = PLACE[id];
  if (!place) return null;
  const at = place.pads?.[page] ?? place.at;
  return { x: left + at[0], y: at[1], scale: place.scale ?? 1 };
}

// The dirt road the truck drives along, from one page to the next.
export const ROAD = { top: 548, bottom: 602 };

/**
 * The home farm with nothing on it yet: sky and sun, which stay put while the view
 * slides, and grass and the road, which run the whole width of the farm. Returns
 * { setNight }, which brings night down over all of it, or lifts it again.
 */
export function drawHomeBackdrop(scene) {
  const { width, height } = scene.scale;
  const world = PAGES.length * PAGE_WIDTH;
  const sky = scene.add.graphics().setDepth(0).setScrollFactor(0);
  sky.fillGradientStyle(0x6ebcf0, 0x6ebcf0, 0xcdeeff, 0xcdeeff, 1);
  sky.fillRect(0, 0, width, HORIZON + 60);
  const sun = scene.add.graphics().setDepth(0.05).setScrollFactor(0);
  sun.fillStyle(0xfff3b0, 0.6).fillCircle(1160, 90, 78);
  sun.fillStyle(0xffd94a, 1).fillCircle(1160, 90, 56);

  // Night: a dark wash over the farm. The shelf and the buttons are in front of it,
  // so they stay easy to see. The stars are in the sky itself, behind the hills and
  // the buildings, and big enough to shine through the wash.
  const dark = scene.add.rectangle(width / 2, height / 2, width, height, 0x0b1445).setScrollFactor(0).setDepth(NIGHT_DEPTH).setAlpha(0);
  const stars = scene.add.graphics().setScrollFactor(0).setDepth(0.06).setAlpha(0);
  stars.fillStyle(0xffffff, 1);
  for (let i = 0; i < 46; i++) stars.fillCircle(30 + ((i * 197) % 1220), 12 + ((i * 89) % 228), 3 + (i % 3));
  let twinkle = null;
  const setNight = (on) => new Promise((resolve) => {
    twinkle?.stop();
    twinkle = null;
    scene.tweens.add({ targets: sun, alpha: on ? 0 : 1, duration: 900 });
    scene.tweens.add({ targets: dark, alpha: on ? 0.55 : 0, duration: 900 });
    scene.tweens.add({
      targets: stars, alpha: on ? 1 : 0, duration: 900,
      onComplete: () => {
        if (on) twinkle = scene.tweens.add({ targets: stars, alpha: 0.6, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        resolve();
      },
    });
  });

  // Clouds slide past more slowly than the ground, so driving feels like going somewhere.
  const drift = 0.35;
  const clouds = scene.add.graphics().setDepth(0.1).setScrollFactor(drift, 0);
  clouds.fillStyle(0xffffff, 0.9);
  for (let x = 200, i = 0; x < width + world * drift; x += 330 + (i % 3) * 90, i++) {
    const y = 40 + (i % 4) * 14;
    const s = 0.65 + (i % 3) * 0.14;
    clouds.fillEllipse(x, y, 150 * s, 56 * s);
    clouds.fillEllipse(x - 50 * s, y + 12 * s, 100 * s, 44 * s);
    clouds.fillEllipse(x + 56 * s, y + 14 * s, 110 * s, 42 * s);
  }

  const ground = scene.add.graphics().setDepth(0.5);
  ground.fillStyle(0x9bd67a, 1);
  for (let i = 0; i < PAGES.length; i++) ground.fillEllipse(i * PAGE_WIDTH + 640, HORIZON + 60, 1700, 190);
  ground.fillStyle(0x7ec850, 1).fillRect(0, HORIZON + 50, world, height - HORIZON - 50);
  ground.fillStyle(0x8ad45c, 1);
  for (let i = 0; i < PAGES.length; i++) {
    const left = i * PAGE_WIDTH;
    // Not the same on every page, or driving would look like standing still.
    ground.fillEllipse(left + 300 + (i % 2) * 140, 470 - (i % 3) * 14, 520, 120);
    ground.fillEllipse(left + 880 - (i % 2) * 120, 500 + (i % 3) * 10, 560, 110);
  }

  const road = scene.add.graphics().setDepth(0.6);
  road.fillStyle(0xc9a877, 1).fillRect(0, ROAD.top, world, ROAD.bottom - ROAD.top);
  road.fillStyle(0xd9b98a, 1).fillRect(0, ROAD.top + 5, world, ROAD.bottom - ROAD.top - 10);
  road.fillStyle(0xc7a474, 1);
  for (let x = 40, i = 0; x < world; x += 118, i++) road.fillEllipse(x, ROAD.top + 16 + (i % 3) * 11, 30, 9);
  return { setNight };
}
