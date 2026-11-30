// The field on the Yard: plots of wheat that grow over farm days. Pure functions
// over `farm.field`, which is { day, plots: [{ stage, watered }] }.
//
// A plot is sown, and the next day it has sprouted. Then it needs watering on three
// days, and is bigger the day after each. The day after the third it is ripe.
// Nothing is ever lost: a plot that is not watered simply waits.
//
// A "day" is a finished farm day, so helping the animals is what makes it grow.

export const PLOT_COUNT = 4;
// What is grown here, as it is heaped in the truck.
export const FIELD_CROP = '🌾';

export const STAGE = { BARE: 0, SOWN: 1, SPROUT: 2, GROWING: 3, TALL: 4, RIPE: 5 };

export function newField() {
  return { day: 0, plots: Array.from({ length: PLOT_COUNT }, () => ({ stage: STAGE.BARE, watered: false })) };
}

/** Does this plot want watering today? */
export const needsWater = (plot) => plot.stage >= STAGE.SPROUT && plot.stage <= STAGE.TALL && !plot.watered;
export const isBare = (plot) => plot.stage === STAGE.BARE;
export const isRipe = (plot) => plot.stage === STAGE.RIPE;

/**
 * A new day has come: what was sown has sprouted, and what was watered has grown.
 * It moves on once, however many days have gone by, because each step needs its own
 * watering. Changes the field and returns the plots that grew, by number.
 */
export function growField(field, today) {
  if (!(today > field.day)) return [];
  const grew = [];
  field.plots.forEach((plot, i) => {
    const sprouts = plot.stage === STAGE.SOWN;
    const grows = plot.stage >= STAGE.SPROUT && plot.stage <= STAGE.TALL && plot.watered;
    if (sprouts || grows) {
      plot.stage += 1;
      grew.push(i);
    }
    plot.watered = false;
  });
  field.day = today;
  return grew;
}

/** Sow every bare plot. Returns the plots that were sown, by number. */
export function sowField(field) {
  const sown = [];
  field.plots.forEach((plot, i) => {
    if (!isBare(plot)) return;
    plot.stage = STAGE.SOWN;
    plot.watered = false;
    sown.push(i);
  });
  return sown;
}

/** Water one plot. Returns false if it did not want it. */
export function waterPlot(field, i) {
  const plot = field.plots[i];
  if (!plot || !needsWater(plot)) return false;
  plot.watered = true;
  return true;
}

/** Cut one ripe plot, leaving it bare. Returns false if it was not ripe. */
export function harvestPlot(field, i) {
  const plot = field.plots[i];
  if (!plot || !isRipe(plot)) return false;
  plot.stage = STAGE.BARE;
  plot.watered = false;
  return true;
}

/** How many plots are waiting for each job: { sow, water, harvest }. */
export function fieldNeeds(field) {
  return {
    sow: field.plots.filter(isBare).length,
    water: field.plots.filter(needsWater).length,
    harvest: field.plots.filter(isRipe).length,
  };
}

/**
 * Which job the field is on: 'sow', 'water' or 'harvest'. One vehicle (or the tool
 * that stands in for it) is out at a time, and this says which. Ripe wheat is cut
 * first, then bare ground is sown, then what is thirsty is watered. With nothing to
 * do until tomorrow, whoever did the last job stays out: the tractor on the day of
 * sowing, the waterer after that.
 */
export function dutyOf(field) {
  const needs = fieldNeeds(field);
  if (needs.harvest > 0) return 'harvest';
  if (needs.sow > 0) return 'sow';
  if (needs.water > 0) return 'water';
  return field.plots.some((plot) => plot.stage > STAGE.SOWN) ? 'water' : 'sow';
}

/** Is there anything for that job to do right now, or is it waiting for tomorrow? */
export function hasWork(field) {
  const needs = fieldNeeds(field);
  return needs[dutyOf(field)] > 0;
}

/** The next plot wanting a job done by hand, by number, or -1. `job` is 'water' or 'harvest'. */
export function nextPlot(field, job) {
  return field.plots.findIndex(job === 'water' ? needsWater : isRipe);
}

/**
 * What a plot is waiting for, for the little picture over it: 'water' (tap me),
 * 'ready' (cut me), 'night' (nothing to do until tomorrow), or null for bare ground,
 * which is the tractor's job.
 */
export function plotWants(plot) {
  if (isBare(plot)) return null;
  if (isRipe(plot)) return 'ready';
  return needsWater(plot) ? 'water' : 'night';
}

/** Repair a field read from a save, or make a new one. */
export function migrateField(raw) {
  const field = newField();
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.plots)) return field;
  if (Number.isFinite(raw.day)) field.day = Math.max(0, Math.round(raw.day));
  field.plots.forEach((plot, i) => {
    const saved = raw.plots[i];
    if (!saved || typeof saved !== 'object' || !Number.isFinite(saved.stage)) return;
    plot.stage = Math.max(STAGE.BARE, Math.min(STAGE.RIPE, Math.round(saved.stage)));
    plot.watered = saved.watered === true && needsWater({ ...plot, watered: false });
  });
  return field;
}
