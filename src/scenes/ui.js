// Small drawing and animation helpers shared by the scenes.

/** One look for every numeral and letter: big, dark, with a white edge so it reads on anything. */
export function numberStyle(px) {
  return {
    fontFamily: '"Arial Rounded MT Bold", "Nunito", "Arial", sans-serif',
    fontStyle: 'bold',
    fontSize: `${px}px`,
    color: '#2b2118',
    stroke: '#ffffff',
    strokeThickness: Math.round(px / 9),
    // Drawn at twice the size so text stays sharp when the canvas is scaled up.
    resolution: 2,
  };
}

// The logo's disc inside its 512-pixel drawing: where its middle is, and how wide.
const LOGO = { size: 512, discX: 256, discY: 258, discRadius: 238 };

/**
 * The one "go" button: the Sprout Bot logo. It starts the game and leads back to the
 * animals. `radius` is the radius of the yellow disc.
 */
export function makeGoButton(scene, x, y, radius) {
  const k = radius / LOGO.discRadius;
  const image = scene.add.image((LOGO.size / 2 - LOGO.discX) * k, (LOGO.size / 2 - LOGO.discY) * k, 'logo')
    .setDisplaySize(LOGO.size * k, LOGO.size * k);
  return scene.add.container(x, y, [image]);
}

export function tween(scene, config) {
  return new Promise((resolve) => scene.tweens.add({ ...config, onComplete: resolve }));
}

export function wait(scene, ms) {
  return new Promise((resolve) => scene.time.delayedCall(ms, resolve));
}

export function bounce(scene, target, dy = -24, duration = 130) {
  return tween(scene, { targets: target, y: target.y + dy, duration, yoyo: true, ease: 'Quad.out' });
}

/** A big numeral that pops up where something is being counted aloud, then floats away. */
export function popNumber(scene, x, y, n) {
  const text = scene.add.text(x, y, String(n), numberStyle(110)).setOrigin(0.5).setDepth(15).setScale(0);
  scene.tweens.add({ targets: text, scale: 1, duration: 160, ease: 'Back.out' });
  scene.tweens.add({
    targets: text, y: y - 60, alpha: 0, delay: 520, duration: 320,
    onComplete: () => text.destroy(),
  });
  return text;
}

export function makeConfetti(scene) {
  if (!scene.textures.exists('confetti')) {
    const g = scene.make.graphics({ add: false });
    g.fillStyle(0xffffff, 1).fillRect(0, 0, 16, 10);
    g.generateTexture('confetti', 16, 10);
    g.destroy();
  }
  return scene.add.particles(0, 0, 'confetti', {
    speed: { min: 250, max: 620 },
    angle: { min: 200, max: 340 },
    gravityY: 900,
    lifespan: 1800,
    rotate: { min: 0, max: 360 },
    scale: { start: 1.2, end: 0.6 },
    tint: [0xff5252, 0xffd740, 0x40c4ff, 0x69f0ae, 0xff80ab, 0xffffff],
    emitting: false,
  }).setDepth(20);
}

const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

/** An emoji drawn with the device's own emoji font. The padding stops it being clipped. */
export function emoji(scene, x, y, char, px) {
  return scene.add.text(x, y, char, {
    fontFamily: EMOJI_FONT,
    fontSize: `${px}px`,
    padding: { x: Math.round(px * 0.15), y: Math.round(px * 0.22) },
  }).setOrigin(0.5);
}

/**
 * One picture from a spec: `art` (a drawing) or `emoji`, with an optional `tint`,
 * `angle` in degrees and `flipX`. `size` is how many pixels across it is drawn.
 * Requests, choices and the day's row all describe pictures this way.
 */
export function drawPicture(scene, x, y, spec, size) {
  let picture;
  if (spec.emoji) {
    picture = emoji(scene, x, y, spec.emoji, Math.round(size * 0.82));
  } else {
    picture = scene.add.image(x, y, spec.art).setDisplaySize(size, size);
    if (spec.tint !== undefined) picture.setTint(spec.tint);
  }
  if (spec.angle) picture.setAngle(spec.angle);
  if (spec.flipX) picture.setFlipX(true);
  return picture;
}

const hexInt = (hex, fallback) => (/^#[0-9a-f]{6}$/i.test(hex ?? '') ? parseInt(hex.slice(1), 16) : fallback);

/**
 * One wheel, drawn from a wheels reward: `tyre` and `hub` colours, `size` (1 is the
 * truck's own wheel), `tread` (a colour, for knobbly tyres) and an `emoji` for the
 * hub cap. With nothing given it is the plain wheel. `radius` is the size-1 radius.
 */
export function drawWheel(scene, x, y, spec = {}, radius = 38) {
  const r = radius * (spec.size ?? 1);
  const g = scene.add.graphics();
  if (spec.tread) {
    g.fillStyle(hexInt(spec.tread, 0x111111), 1);
    for (let i = 0; i < 12; i++) g.fillCircle(Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r, r * 0.17);
  }
  g.fillStyle(hexInt(spec.tyre, 0x263238), 1).fillCircle(0, 0, r);
  g.lineStyle(r * 0.13, 0x111111, 1).strokeCircle(0, 0, r);
  g.fillStyle(hexInt(spec.hub, 0xb0bec5), 1).fillCircle(0, 0, r * 0.44);
  g.lineStyle(r * 0.1, 0x37474f, 1).strokeCircle(0, 0, r * 0.44);
  const parts = [g];
  if (spec.emoji) parts.push(emoji(scene, 0, 0, spec.emoji, Math.round(r * 0.62)));
  return scene.add.container(x, y, parts);
}

// Where things go on the truck, measured from its middle (the truck is 440 x 240).
const TRUCK_WHEELS = { x: [-128, 132], y: 76, radius: 38 };
const TRUCK_HAT = { x: -116, y: -104 };
const TRUCK_FLAG = { x: -52, foot: -70, top: -128 };
// A trailer is drawn in the same frame as the truck and hitches on behind the bed.
export const TRAILER = { width: 140, x: 220 + 4 + 70 };

/**
 * A trailer by itself, `width` pixels across and centred on (0, 0). Its drawing is a
 * tall frame, to match the truck's, with the trailer in the lower part of it.
 */
export function trailerPicture(scene, art, width) {
  const height = (width * 240) / TRAILER.width;
  return scene.add.image(0, -height * 0.11, art).setDisplaySize(width, height);
}

/**
 * What the farm is wearing of one kind (see WEAR_TYPES in home.js), or undefined.
 * `wearing` overrides the farm for the kinds it names: it is what is being tried on.
 */
function worn(scene, type, wearing = null) {
  const farm = scene.registry.get('state')?.farm ?? {};
  const content = scene.registry.get('content');
  const id = wearing && type in wearing ? wearing[type] : farm[type];
  return [...(content?.rewards ?? []), ...(content?.small ?? [])].find((r) => r.id === id && r.type === type);
}

/**
 * The robot's truck: a container, so things loaded into it ride along.
 * It wears whatever he has chosen on the farm: paint, a hat, wheels and a flag. The
 * trailer is only hitched on where there is room for it (`trailer: true`). `wearing`
 * shows it in something he has not chosen yet (see the dressing room).
 */
export function makeTruck(scene, x, y, { trailer = false, wearing = null } = {}) {
  const paint = worn(scene, 'paint', wearing);
  const painted = `truck-${paint?.id}`;
  const truck = scene.add.container(x, y).setDepth(5);
  const towed = trailer ? worn(scene, 'trailer', wearing) : null;
  // The trailer goes on first, so the truck's bed overlaps its hitch.
  if (towed && scene.textures.exists(towed.value)) truck.add(scene.add.image(TRAILER.x, 0, towed.value).setDisplaySize(TRAILER.width, 240));
  truck.add(scene.add.image(0, 0, paint && scene.textures.exists(painted) ? painted : 'truck').setDisplaySize(440, 240));
  const wheels = worn(scene, 'wheels', wearing);
  if (wheels) {
    // Bigger wheels stand on the same ground, so they reach further up, not down.
    const lift = ((wheels.size ?? 1) - 1) * TRUCK_WHEELS.radius;
    for (const wx of TRUCK_WHEELS.x) truck.add(drawWheel(scene, wx, TRUCK_WHEELS.y - lift, wheels, TRUCK_WHEELS.radius));
  }
  const flag = worn(scene, 'flag', wearing);
  if (flag?.emoji) {
    // The flag flies from a pole at the back of the cab.
    const pole = scene.add.graphics();
    pole.lineStyle(5, 0x5f6b7a, 1).lineBetween(TRUCK_FLAG.x, TRUCK_FLAG.foot, TRUCK_FLAG.x, TRUCK_FLAG.top);
    truck.add([pole, emoji(scene, TRUCK_FLAG.x + 24, TRUCK_FLAG.top + 16, flag.emoji, 46)]);
  }
  const hat = worn(scene, 'hat', wearing);
  // The hat sits on the robot's head, over the antenna.
  if (hat?.emoji) truck.add(emoji(scene, TRUCK_HAT.x, TRUCK_HAT.y, hat.emoji, 74));
  return truck;
}

/** Sound the truck's horn: the one he has chosen, or the plain honk. */
export function soundHorn(scene) {
  const sfx = scene.registry.get('sfx');
  if (!sfx.animal(worn(scene, 'horn')?.sound)) sfx.honk();
}

const RAINBOW = [0xef4444, 0xf59e0b, 0xfde047, 0x22c55e, 0x3b82f6, 0xa855f7];

/**
 * How a reward looks: its emoji, or for the kinds that have none, a pot of paint in
 * its colour, the wheel itself, or the trailer's drawing.
 */
export function rewardPicture(scene, x, y, reward, size) {
  if (reward.type === 'wheels') return drawWheel(scene, x, y, { ...reward, size: 1 }, size * 0.44);
  if (reward.type === 'trailer') {
    return scene.add.container(x, y, [trailerPicture(scene, reward.value, size * 0.9)]);
  }
  if (reward.type !== 'paint') return emoji(scene, x, y, reward.emoji, size);
  const g = scene.add.graphics();
  const r = size / 2;
  g.fillStyle(0x5f6b7a, 1).fillRoundedRect(-r * 0.8, -r * 0.55, r * 1.6, r * 1.5, r * 0.2);
  if (reward.value === 'rainbow') {
    RAINBOW.forEach((c, i) => g.fillStyle(c, 1).fillRect(-r * 0.8 + (i * r * 1.6) / RAINBOW.length, -r * 0.75, (r * 1.6) / RAINBOW.length + 1, r * 0.5));
  } else {
    g.fillStyle(parseInt(String(reward.value).slice(1), 16) || 0x4caf50, 1).fillEllipse(0, -r * 0.5, r * 1.6, r * 0.6);
  }
  g.lineStyle(4, 0x37474f, 1).strokeRoundedRect(-r * 0.8, -r * 0.55, r * 1.6, r * 1.5, r * 0.2);
  return scene.add.container(x, y, [g]);
}

/** One delivery as a small picture: the thing, plus its letter or how many. */
export function deliveryIcon(scene, x, y, delivery, size) {
  const icon = scene.add.container(x, y);
  if (delivery.emoji || scene.textures.exists(delivery.art)) icon.add(drawPicture(scene, 0, 0, delivery, size));
  if (delivery.label) icon.add(scene.add.text(0, 0, delivery.label, numberStyle(size * 0.5)).setOrigin(0.5));
  if (delivery.numeral !== undefined) {
    icon.add(scene.add.text(size * 0.36, size * 0.3, String(delivery.numeral), numberStyle(size * 0.5)).setOrigin(0.5));
  }
  return icon;
}

/**
 * The row of today's deliveries. Empty rings are deliveries still to come, so he
 * can see how much of the day is left without reading a number.
 */
export function drawDayRow(scene, today, deliveriesPerDay, { y = 52, size = 58, depth = 4 } = {}) {
  const gap = size * 1.45;
  const count = Math.max(deliveriesPerDay, today.length);
  const x0 = scene.scale.width / 2 - ((count - 1) * gap) / 2;
  const rings = scene.add.graphics().setDepth(depth);
  const icons = [];
  for (let i = 0; i < count; i++) {
    const x = x0 + i * gap;
    rings.fillStyle(0xffffff, 0.55).fillCircle(x, y, size * 0.62);
    rings.lineStyle(4, 0x5b4636, 0.6).strokeCircle(x, y, size * 0.62);
    if (today[i]) icons.push(deliveryIcon(scene, x, y, today[i], size).setDepth(depth));
  }
  return { rings, icons };
}

/** A yellow ring for the keyboard / button-box highlight. */
export function drawFocusRing(graphics, target) {
  if (!target) return graphics.setVisible(false);
  graphics.clear().lineStyle(10, 0xffeb3b, 1).strokeCircle(target.x, target.y, target.r + 6);
  graphics.lineStyle(4, 0x5b4636, 1).strokeCircle(target.x, target.y, target.r + 12);
  return graphics.setVisible(true);
}
