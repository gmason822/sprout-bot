import { describe, it, expect } from 'vitest';
import {
  newField, growField, sowField, waterPlot, harvestPlot, fieldNeeds, plotWants, migrateField, needsWater, STAGE, PLOT_COUNT,
  dutyOf, hasWork, nextPlot,
} from './field.js';

const stages = (field) => field.plots.map((p) => p.stage);
const waterAll = (field) => field.plots.forEach((_, i) => waterPlot(field, i));

describe('the field', () => {
  it('starts bare, waiting for the tractor', () => {
    const field = newField();
    expect(stages(field)).toEqual(Array(PLOT_COUNT).fill(STAGE.BARE));
    expect(fieldNeeds(field)).toEqual({ sow: PLOT_COUNT, water: 0, harvest: 0 });
    expect(field.plots.map(plotWants)).toEqual(Array(PLOT_COUNT).fill(null));
  });

  it('goes from seed to ripe: sow, a night, then three days of watering', () => {
    const field = newField();
    growField(field, 10);
    expect(sowField(field)).toEqual([0, 1, 2, 3]);
    // Sown today: nothing to do but wait for the night.
    expect(field.plots.map(plotWants)).toEqual(Array(PLOT_COUNT).fill('night'));
    expect(waterPlot(field, 0)).toBe(false);

    expect(growField(field, 11)).toEqual([0, 1, 2, 3]);
    expect(stages(field)).toEqual(Array(PLOT_COUNT).fill(STAGE.SPROUT));
    for (const [day, stage] of [[12, STAGE.GROWING], [13, STAGE.TALL], [14, STAGE.RIPE]]) {
      expect(field.plots.map(plotWants)).toEqual(Array(PLOT_COUNT).fill('water'));
      waterAll(field);
      expect(field.plots.map(plotWants)).toEqual(Array(PLOT_COUNT).fill('night'));
      growField(field, day);
      expect(stages(field)).toEqual(Array(PLOT_COUNT).fill(stage));
    }
    expect(field.plots.map(plotWants)).toEqual(Array(PLOT_COUNT).fill('ready'));
    expect(fieldNeeds(field)).toEqual({ sow: 0, water: 0, harvest: PLOT_COUNT });
  });

  it('waits, and loses nothing, when a plot is not watered', () => {
    const field = newField();
    sowField(field);
    growField(field, 1);
    waterPlot(field, 0);
    expect(growField(field, 2)).toEqual([0]);
    expect(stages(field)).toEqual([STAGE.GROWING, STAGE.SPROUT, STAGE.SPROUT, STAGE.SPROUT]);
    // Days go by with no watering at all: everything stays as it was.
    expect(growField(field, 3)).toEqual([]);
    expect(growField(field, 9)).toEqual([]);
    expect(stages(field)).toEqual([STAGE.GROWING, STAGE.SPROUT, STAGE.SPROUT, STAGE.SPROUT]);
  });

  it('grows once for a new day, not once for every day that went by', () => {
    const field = newField();
    sowField(field);
    growField(field, 1);
    waterAll(field);
    growField(field, 20);
    expect(stages(field)).toEqual(Array(PLOT_COUNT).fill(STAGE.GROWING));
    // Watering has to be done again each day.
    expect(field.plots.every(needsWater)).toBe(true);
  });

  it('does not grow twice in one day', () => {
    const field = newField();
    sowField(field);
    expect(growField(field, 5)).toHaveLength(PLOT_COUNT);
    expect(growField(field, 5)).toEqual([]);
    expect(growField(field, 4)).toEqual([]);
  });

  it('waters a plot only once a day, and only when it wants it', () => {
    const field = newField();
    expect(waterPlot(field, 0)).toBe(false);   // bare
    sowField(field);
    growField(field, 1);
    expect(waterPlot(field, 0)).toBe(true);
    expect(waterPlot(field, 0)).toBe(false);   // already watered today
    expect(waterPlot(field, 9)).toBe(false);   // no such plot
    expect(fieldNeeds(field).water).toBe(PLOT_COUNT - 1);
  });

  it('is cut plot by plot, and only bare ground is sown again', () => {
    const field = newField();
    field.plots.forEach((plot) => { plot.stage = STAGE.RIPE; });
    expect(waterPlot(field, 0)).toBe(false);   // ripe wheat wants no water
    expect(harvestPlot(field, 1)).toBe(true);
    expect(harvestPlot(field, 1)).toBe(false);
    expect(sowField(field)).toEqual([1]);
    expect(stages(field)).toEqual([STAGE.RIPE, STAGE.SOWN, STAGE.RIPE, STAGE.RIPE]);
  });
});

describe('dutyOf', () => {
  it('follows the crop round: sow, then water from the next day, then harvest', () => {
    const field = newField();
    const seen = [];
    const note = () => seen.push(`${dutyOf(field)}${hasWork(field) ? '!' : ''}`);
    note();                              // bare ground: the tractor has work
    sowField(field); note();             // sown today: the tractor stays, with nothing to do
    growField(field, 1); note();         // sprouted: the waterer comes out
    waterAll(field); note();             // watered: the waterer stays until tomorrow
    growField(field, 2); waterAll(field);
    growField(field, 3); waterAll(field);
    growField(field, 4); note();         // ripe: the harvester comes out
    field.plots.forEach((_, i) => harvestPlot(field, i)); note();
    expect(seen).toEqual(['sow!', 'sow', 'water!', 'water', 'harvest!', 'sow!']);
  });
  it('cuts what is ripe before anything else, then sows, then waters', () => {
    const field = newField();
    field.plots[0].stage = STAGE.RIPE;
    field.plots[1].stage = STAGE.BARE;
    field.plots[2].stage = STAGE.SPROUT;
    field.plots[3].stage = STAGE.SPROUT;
    expect(dutyOf(field)).toBe('harvest');
    harvestPlot(field, 0);
    expect(dutyOf(field)).toBe('sow');
    sowField(field);
    expect(dutyOf(field)).toBe('water');
    expect(nextPlot(field, 'water')).toBe(2);
    waterPlot(field, 2);
    expect(nextPlot(field, 'water')).toBe(3);
    waterPlot(field, 3);
    expect(nextPlot(field, 'water')).toBe(-1);
    expect(hasWork(field)).toBe(false);
    expect(nextPlot(field, 'harvest')).toBe(-1);
  });
});

describe('migrateField', () => {
  it('makes a new field from nothing', () => {
    expect(migrateField(undefined)).toEqual(newField());
    expect(migrateField({ plots: 'lots' })).toEqual(newField());
  });
  it('keeps a good field and repairs a bad one plot by plot', () => {
    const good = { day: 7, plots: [{ stage: 3, watered: true }, { stage: 5, watered: false }, { stage: 0, watered: false }, { stage: 1, watered: false }] };
    expect(migrateField(JSON.parse(JSON.stringify(good)))).toEqual(good);
    const bad = migrateField({ day: -3.5, plots: [{ stage: 99, watered: true }, 'junk', { stage: 2.2, watered: 'yes' }] });
    expect(bad.day).toBe(0);
    // Ripe wheat cannot be "watered", and neither can a plot that never said so.
    expect(bad.plots).toEqual([
      { stage: STAGE.RIPE, watered: false }, { stage: STAGE.BARE, watered: false },
      { stage: STAGE.SPROUT, watered: false }, { stage: STAGE.BARE, watered: false },
    ]);
  });
});
