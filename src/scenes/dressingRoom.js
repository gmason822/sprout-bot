// The dressing room: what opens from a door of the workshop. It fills the screen.
// On the left is the truck as it would look; on the right, a section for each kind
// of thing that door offers (paint, hats, wheels...), each a band of its own colour
// with a picture of the kind at its left end, so it is plain where one kind stops
// and the next starts. Tapping a choice only tries it on. The big tick keeps what he
// has chosen; the cross, or a tap outside, leaves the truck as it was.

import { makeTruck, drawWheel, trailerPicture, emoji, TRAILER } from './ui.js';

const DEPTH = 700;
const PANEL = { x: 40, y: 26, width: 1200, height: 668 };
// The truck's side of the panel.
const STAGE = { x: 58, y: 44, width: 372, height: 440 };
const TICK = { x: 318, y: 584, radius: 66 };
const CROSS = { x: 150, y: 590, radius: 46 };
// The choices' side: one band for each kind of thing.
const BAND = { x: 446, width: 778, height: 196, gap: 14, tab: 84 };
const SLOT = 112;
const PICTURE = 92;

const PLAIN_GREEN = '#4caf50';
const RAINBOW = [0xef4444, 0xf59e0b, 0xfde047, 0x22c55e, 0x3b82f6, 0xa855f7];

// Each kind has its own colour: the band, and the darker tab at its left end.
const KIND = {
  paint: { band: 0xfde2e4, tab: 0xf4a6ae },
  hat: { band: 0xe3ecf8, tab: 0xa9c1e6 },
  wheels: { band: 0xe5f3d6, tab: 0xa9d18a },
  horn: { band: 0xfff3c4, tab: 0xf2d264 },
  flag: { band: 0xece0f9, tab: 0xc4a6ea },
  trailer: { band: 0xd8f1ec, tab: 0x8fd0c3 },
};

/** A paint choice: a big disc of the colour itself, which reads faster than a pot. */
function colourDisc(scene, x, y, value, r) {
  const g = scene.add.graphics();
  if (value === 'rainbow') {
    RAINBOW.forEach((colour, i) => {
      g.fillStyle(colour, 1);
      g.slice(0, 0, r, (i / RAINBOW.length) * Math.PI * 2, ((i + 1) / RAINBOW.length) * Math.PI * 2, false);
      g.fillPath();
    });
  } else {
    g.fillStyle(parseInt(String(value).slice(1), 16) || 0x4caf50, 1).fillCircle(0, 0, r);
  }
  g.fillStyle(0xffffff, 0.35).fillEllipse(-r * 0.3, -r * 0.35, r * 0.6, r * 0.4);
  g.lineStyle(5, 0x2b2118, 1).strokeCircle(0, 0, r);
  return scene.add.container(x, y, [g]);
}

/**
 * One choice. `item` is null for "none", which is shown as what the truck has without
 * it: plain green paint, the plain wheel, the plain horn, or a crossed-out circle
 * where there is simply nothing.
 */
function choicePicture(scene, type, item, x, y, size = PICTURE) {
  if (type === 'paint') return colourDisc(scene, x, y, item?.value ?? PLAIN_GREEN, size / 2 - 2);
  if (type === 'wheels') return drawWheel(scene, x, y, { ...item, size: 1 }, size / 2 - 3);
  if (type === 'trailer' && item) return scene.add.container(x, y, [trailerPicture(scene, item.value, size)]);
  return emoji(scene, x, y, item?.emoji ?? (type === 'horn' ? '📢' : '🚫'), size - 10);
}

/** The picture that stands for a whole kind, on the tab at the left of its band. */
function kindPicture(scene, type, x, y) {
  const size = 58;
  if (type === 'wheels') return drawWheel(scene, x, y, {}, size / 2);
  if (type === 'trailer' && scene.textures.exists('trailer-hay')) return scene.add.container(x, y, [trailerPicture(scene, 'trailer-hay', size)]);
  return emoji(scene, x, y, { paint: '🎨', hat: '🎩', horn: '📯', flag: '🚩', trailer: '🛒' }[type] ?? '❓', size - 6);
}

/**
 * Open the dressing room. `sections` is [{ type, options }], where `options` is
 * [null, item, item...] (null is "none"), and `wearing` is what the truck has on now,
 * by kind. `input` is the scene's input. `onPick(type, item)` is called as each thing
 * is tried on, for a sound.
 * Returns { tap(id), close(), chosen() }. Taps come back as ids beginning "wear:";
 * `tap` returns 'apply' or 'cancel' when the room should close, and null otherwise.
 */
export function openDressingRoom(scene, { sections, wearing, input, onPick }) {
  const objects = [];
  const fixed = (object) => {
    object.setScrollFactor?.(0, 0, true);
    objects.push(object);
    return object;
  };
  const pending = Object.fromEntries(sections.map(({ type }) => [type, wearing[type] ?? null]));
  const slots = new Map(); // "type:id" → { x, y }

  // A dim wash over the farm. Tapping it is the same as the cross.
  const wash = fixed(scene.add.rectangle(640, 360, 1280, 720, 0x0b1445, 0.6).setDepth(DEPTH - 1));
  input.tappable(wash, 'wear:cancel');
  // The panel itself swallows taps, so a near miss does not close it.
  const panel = fixed(scene.add.graphics().setDepth(DEPTH));
  panel.fillStyle(0x6b4423, 1).fillRoundedRect(PANEL.x - 6, PANEL.y - 6, PANEL.width + 12, PANEL.height + 12, 34);
  panel.fillStyle(0xfff6e0, 1).fillRoundedRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height, 28);
  input.tappable(fixed(scene.add.zone(PANEL.x + PANEL.width / 2, PANEL.y + PANEL.height / 2, PANEL.width, PANEL.height).setDepth(DEPTH)), 'wear:panel');

  // ----- the stage: sky, grass, and the truck as it would look -----
  const stage = fixed(scene.add.graphics().setDepth(DEPTH + 1));
  stage.fillStyle(0xbfe6fb, 1).fillRoundedRect(STAGE.x, STAGE.y, STAGE.width, STAGE.height, 22);
  stage.fillStyle(0x8ad45c, 1).fillRoundedRect(STAGE.x, STAGE.y + STAGE.height - 120, STAGE.width, 120, { tl: 0, tr: 0, bl: 22, br: 22 });
  stage.fillStyle(0xd9b98a, 1).fillRect(STAGE.x, STAGE.y + STAGE.height - 86, STAGE.width, 40);
  stage.lineStyle(5, 0x6b4423, 1).strokeRoundedRect(STAGE.x, STAGE.y, STAGE.width, STAGE.height, 22);
  let truck = null;
  const showTruck = () => {
    truck?.destroy();
    // Towing, the whole rig has to fit the stage, so it is drawn smaller.
    const towing = Boolean(pending.trailer ?? wearing.trailer);
    const scale = towing ? 0.6 : 0.78;
    const middle = STAGE.x + STAGE.width / 2 - (towing ? ((TRAILER.width + 4) / 2) * scale : 0);
    truck = makeTruck(scene, middle, STAGE.y + STAGE.height - 66 - 112 * scale, { trailer: true, wearing: pending })
      .setScale(scale).setScrollFactor(0, 0, true).setDepth(DEPTH + 2);
    scene.tweens.add({ targets: truck, y: truck.y - 10, duration: 110, yoyo: true, ease: 'Quad.out' });
  };

  // ----- one band for each kind -----
  const total = sections.length * BAND.height + (sections.length - 1) * BAND.gap;
  const top = PANEL.y + (PANEL.height - total) / 2;
  const bands = fixed(scene.add.graphics().setDepth(DEPTH + 1));
  sections.forEach(({ type, options }, s) => {
    const y = top + s * (BAND.height + BAND.gap);
    const colour = KIND[type] ?? KIND.hat;
    bands.fillStyle(colour.band, 1).fillRoundedRect(BAND.x, y, BAND.width, BAND.height, 24);
    bands.fillStyle(colour.tab, 1).fillRoundedRect(BAND.x, y, BAND.tab, BAND.height, { tl: 24, bl: 24, tr: 0, br: 0 });
    bands.lineStyle(4, colour.tab, 1).strokeRoundedRect(BAND.x, y, BAND.width, BAND.height, 24);
    fixed(kindPicture(scene, type, BAND.x + BAND.tab / 2, y + BAND.height / 2).setDepth(DEPTH + 2));

    options.forEach((item, i) => {
      const x = BAND.x + BAND.tab + 10 + SLOT / 2 + i * SLOT;
      const cy = y + BAND.height / 2;
      const id = item?.id ?? 'none';
      slots.set(`${type}:${id}`, { x, y: cy });
      const picture = fixed(choicePicture(scene, type, item, x, cy).setDepth(DEPTH + 3));
      picture.setScale(0);
      scene.tweens.add({ targets: picture, scale: 1, duration: 180, delay: (s * 3 + i) * 30, ease: 'Back.out' });
      // The tap target is the whole slot, whatever shape the picture is.
      input.tappable(fixed(scene.add.zone(x, cy, SLOT, BAND.height - 16).setDepth(DEPTH + 4)), `wear:pick:${type}:${id}`);
    });
  });

  // A ring round what is chosen in each band.
  const rings = fixed(scene.add.graphics().setDepth(DEPTH + 2));
  const showRings = () => {
    rings.clear();
    for (const { type } of sections) {
      const at = slots.get(`${type}:${pending[type] ?? 'none'}`);
      if (!at) continue;
      rings.fillStyle(0xffffff, 0.9).fillCircle(at.x, at.y, SLOT / 2 - 5);
      rings.lineStyle(8, 0x22a045, 1).strokeCircle(at.x, at.y, SLOT / 2 - 5);
    }
  };

  // ----- keep it, or leave things as they were -----
  const tick = scene.add.graphics();
  tick.fillStyle(0x1b5e20, 1).fillCircle(0, 5, TICK.radius + 4);
  tick.fillStyle(0x22a045, 1).fillCircle(0, 0, TICK.radius);
  tick.lineStyle(16, 0xffffff, 1).beginPath();
  tick.moveTo(-30, 2);
  tick.lineTo(-8, 26);
  tick.lineTo(32, -24);
  tick.strokePath();
  const keep = fixed(scene.add.container(TICK.x, TICK.y, [tick]).setDepth(DEPTH + 3));
  input.tappable(fixed(scene.add.zone(TICK.x, TICK.y, TICK.radius * 2 + 20, TICK.radius * 2 + 20).setDepth(DEPTH + 4)), 'wear:apply');
  scene.tweens.add({ targets: keep, scale: 1.07, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });

  const cross = scene.add.graphics();
  cross.fillStyle(0x5f6b7a, 1).fillCircle(0, 4, CROSS.radius + 3);
  cross.fillStyle(0x90a4ae, 1).fillCircle(0, 0, CROSS.radius);
  cross.lineStyle(12, 0xffffff, 1).lineBetween(-18, -18, 18, 18).lineBetween(18, -18, -18, 18);
  fixed(scene.add.container(CROSS.x, CROSS.y, [cross]).setDepth(DEPTH + 3));
  input.tappable(fixed(scene.add.zone(CROSS.x, CROSS.y, CROSS.radius * 2 + 20, CROSS.radius * 2 + 20).setDepth(DEPTH + 4)), 'wear:cancel');

  showRings();
  showTruck();

  return {
    /** Handle a tap inside the room. Returns 'apply', 'cancel' or null. */
    tap(id) {
      if (id === 'wear:apply') return 'apply';
      if (id === 'wear:cancel') return 'cancel';
      if (!id.startsWith('wear:pick:')) return null;
      const [, , type, choice] = id.split(':');
      const item = sections.find((section) => section.type === type)?.options.find((option) => (option?.id ?? 'none') === choice);
      if (item === undefined) return null;
      pending[type] = item?.id ?? null;
      showRings();
      showTruck();
      onPick?.(type, item);
      return null;
    },
    /** What he has chosen, by kind: an id, or null for none. */
    chosen: () => ({ ...pending }),
    close() {
      truck?.destroy();
      objects.forEach((object) => object.destroy());
    },
  };
}
