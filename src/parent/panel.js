// The parent area: settings, a parent's own audio, the progress view and the tools
// for testing. Plain HTML over the game, because a parent needs to read and type,
// which the child's screens never ask for. It is four tabs, one shown at a time.

import { DELIVERIES_MIN, DELIVERIES_MAX, DAYS_MAX } from '../systems/save.js';
import { buildingsAt } from '../systems/dayTravel.js';
import { gameList } from '../systems/tryGame.js';
import { progressGroups, progressSummary } from './progress.js';
import { buildAudioTab } from './audioTab.js';
import { overlayRoot } from './gate.js';
import { VERSION } from '../systems/version.js';

const BOX_NOTE = ['', 'new or struggling', 'getting there', 'solid', 'strong', 'mastered'];

// The tabs, in the order they are shown. The first is the one that opens.
export const TABS = [
  { id: 'settings', label: 'Settings' },
  { id: 'audio', label: 'Audio' },
  { id: 'progress', label: 'Progress' },
  { id: 'testing', label: 'Testing' },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Open the panel. `onPreview({ volume })` lets a setting be heard before saving.
 * `voice` is { lines, speak(text), playClip(id), setTtsOnly(on) }: every line the game
 * can say and ways to hear things. `customAudio` is the parent's own clips (see
 * connectCustomAudio in customAudio.js).
 * `trying` is the game being tried just now ({ skill, allLevels }), or null.
 * `onClose({ settings, reset, days, restore, keep, tryGame })` gets the new settings (or
 * null if unchanged), `reset: true` if the parent chose to wipe everything, `days` if
 * the farm should move to that many finished days (else null), `restore: true` to put
 * his real farm back, `keep: true` to make the farm being tested the real one, and
 * `tryGame`: a game to try, null to stop trying, or undefined for no change.
 */
export function openParentPanel({ state, content, voice, customAudio, trying = null, onPreview, onClose }) {
  const draft = { ...state.settings };
  const overlay = el('div', 'parent-overlay');
  const card = el('div', 'parent-card parent-tabbed');
  overlay.appendChild(card);
  let days = state.days;
  let audioTab = null;

  const finish = (result) => {
    audioTab?.stop();
    overlay.remove();
    onClose(result);
  };
  // What every way of closing reports, other than wiping everything.
  const closing = () => {
    draft.childName = draft.childName.trim();
    const changed = Object.keys(draft).some((key) => draft[key] !== state.settings[key]);
    return { settings: changed ? draft : null, reset: false, days: null, restore: false, keep: false };
  };

  // ----- the top: title, Done and the tabs. It stays put while a tab scrolls. -----
  const head = el('div', 'parent-head');
  const titleRow = el('div', 'parent-title');
  const title = el('h1', '', 'Parent area');
  const version = el('span', 'parent-hint parent-version', `Sprout Bot ${VERSION}`);
  const done = el('button', 'parent-button parent-done', 'Done');
  done.type = 'button';
  done.addEventListener('click', () => finish({ ...closing(), days: days === state.days ? null : days }));
  titleRow.append(title, version, done);
  const bar = el('div', 'parent-tabs');
  bar.setAttribute('role', 'tablist');
  head.append(titleRow, bar);
  card.appendChild(head);

  // ----- a test that is switched on shows above every tab, with its way back -----
  const games = gameList(content);
  if (state.bookmark) {
    const testing = el('div', 'parent-testing');
    testing.appendChild(el('p', '',
      `You are testing a different farm day. His real farm (${state.bookmark.days} ${state.bookmark.days === 1 ? 'day' : 'days'} finished) is kept safe.`));
    const back = el('button', 'parent-button', 'Return to his real farm');
    const keep = el('button', 'parent-button parent-quiet', 'Keep this farm instead');
    back.type = keep.type = 'button';
    back.addEventListener('click', () => finish({ ...closing(), restore: true }));
    keep.addEventListener('click', () => finish({ ...closing(), keep: true }));
    testing.append(back, keep);
    card.appendChild(testing);
  }
  if (trying) {
    const now = el('div', 'parent-testing');
    const label = games.find((g) => g.skill === trying.skill)?.label ?? trying.skill;
    now.appendChild(el('p', '', `You are trying one game: ${label}${trying.allLevels ? ', every level' : ''}. Nothing he does is recorded.`));
    const stop = el('button', 'parent-button', 'Back to all the games');
    stop.type = 'button';
    stop.addEventListener('click', () => finish({ ...closing(), tryGame: null }));
    now.appendChild(stop);
    card.appendChild(now);
  }

  // ----- the tabs -----
  const builders = { settings: settingsTab, audio: audioTabNode, progress: progressTab, testing: testingTab };
  const built = {};
  const buttons = {};
  const show = (id) => {
    // Built the first time it is opened: the Audio tab alone is a few hundred rows.
    if (!built[id]) {
      built[id] = builders[id]();
      card.appendChild(built[id]);
    }
    for (const tab of TABS) {
      if (built[tab.id]) built[tab.id].hidden = tab.id !== id;
      buttons[tab.id].classList.toggle('parent-tab-on', tab.id === id);
      buttons[tab.id].setAttribute('aria-selected', String(tab.id === id));
    }
    overlay.scrollTop = 0;
  };
  for (const tab of TABS) {
    const button = el('button', 'parent-tab-button', tab.label);
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.addEventListener('click', () => show(tab.id));
    buttons[tab.id] = button;
    bar.appendChild(button);
  }

  // ----- Settings -----
  function settingsTab() {
    const tab = el('div', 'parent-tab');
    const settings = el('section', 'parent-section parent-first');

    const nameRow = el('label', 'parent-row');
    nameRow.appendChild(el('span', 'parent-label', "Child's name"));
    const name = el('input', 'parent-input');
    name.type = 'text';
    name.maxLength = 20;
    name.autocomplete = 'off';
    name.value = draft.childName;
    name.placeholder = 'Optional';
    name.addEventListener('input', () => { draft.childName = name.value; });
    nameRow.appendChild(name);
    settings.appendChild(nameRow);
    settings.appendChild(el('p', 'parent-hint', 'Letters start with the letters in his name. It is kept on this device only.'));

    const dayRow = el('div', 'parent-row');
    dayRow.appendChild(el('span', 'parent-label', 'Deliveries in a farm day'));
    const stepper = el('div', 'parent-stepper');
    const less = el('button', 'parent-button parent-step', '−');
    const count = el('span', 'parent-count', String(draft.deliveriesPerDay));
    const more = el('button', 'parent-button parent-step', '+');
    less.type = more.type = 'button';
    const step = (by) => {
      draft.deliveriesPerDay = Math.max(DELIVERIES_MIN, Math.min(DELIVERIES_MAX, draft.deliveriesPerDay + by));
      count.textContent = String(draft.deliveriesPerDay);
    };
    less.addEventListener('click', () => step(-1));
    more.addEventListener('click', () => step(1));
    stepper.append(less, count, more);
    dayRow.appendChild(stepper);
    settings.appendChild(dayRow);
    settings.appendChild(el('p', 'parent-hint', `A day ends at sunset after this many (${DELIVERIES_MIN} to ${DELIVERIES_MAX}). Five is about 3 to 5 minutes.`));

    const volumeRow = el('label', 'parent-row');
    volumeRow.appendChild(el('span', 'parent-label', 'Volume'));
    const volume = el('input', 'parent-range');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '100';
    volume.step = '5';
    volume.value = String(Math.round(draft.volume * 100));
    volume.addEventListener('input', () => { draft.volume = Number(volume.value) / 100; });
    volume.addEventListener('change', () => onPreview?.({ volume: draft.volume }));
    volumeRow.appendChild(volume);
    settings.appendChild(volumeRow);
    settings.appendChild(el('p', 'parent-hint', 'The voice, and your own recordings of it, are on the Audio tab.'));
    tab.appendChild(settings);
    return tab;
  }

  // ----- Audio -----
  function audioTabNode() {
    audioTab = buildAudioTab({ el, draft, content, voice, mine: customAudio });
    return audioTab.node;
  }

  // ----- Progress -----
  function progressTab() {
    const tab = el('div', 'parent-tab');
    const progress = el('section', 'parent-section parent-first');
    const groups = progressGroups(content, state.mastery);
    const { met, solid, total } = progressSummary(groups);
    const rewards = state.farm.rewards.length;
    progress.appendChild(el('p', 'parent-hint',
      `${state.days} farm ${state.days === 1 ? 'day' : 'days'} finished, ${rewards} ${rewards === 1 ? 'reward' : 'rewards'} earned. ` +
      `${met} of ${total} items met, ${solid} solid.`));

    const legend = el('p', 'parent-legend');
    legend.appendChild(el('span', 'parent-dot parent-box-none'));
    legend.appendChild(el('span', '', 'not met yet'));
    for (let box = 1; box <= 5; box++) {
      legend.appendChild(el('span', `parent-dot parent-box-${box}`));
      legend.appendChild(el('span', '', BOX_NOTE[box]));
    }
    progress.appendChild(legend);

    for (const group of groups) {
      progress.appendChild(el('h3', '', group.title));
      const chips = el('div', 'parent-chips');
      for (const item of group.items) {
        const chip = el('span', 'parent-chip');
        chip.appendChild(el('span', `parent-dot parent-box-${item.box ?? 'none'}`));
        chip.appendChild(el('span', '', item.label));
        chip.title = item.box === null
          ? 'Not met yet'
          : `Asked ${item.seen} ${item.seen === 1 ? 'time' : 'times'}, right first time ${item.correct}`;
        chips.appendChild(chip);
      }
      progress.appendChild(chips);
    }
    progress.appendChild(el('p', 'parent-hint',
      'Only the first try at each request counts. Left and right has two answers, so half of all guesses are right: read it as a trend.'));
    tab.appendChild(progress);
    return tab;
  }

  // ----- Testing: the farm day, one game on its own, and starting again -----
  function testingTab() {
    const tab = el('div', 'parent-tab');

    const travel = el('section', 'parent-section parent-first');
    travel.appendChild(el('h2', '', 'Farm day'));
    const travelRow = el('div', 'parent-row');
    travelRow.appendChild(el('span', 'parent-label', 'Farm days finished'));
    const dayStepper = el('div', 'parent-stepper');
    const earlier = el('button', 'parent-button parent-step', '−');
    const dayInput = el('input', 'parent-input parent-number');
    const later = el('button', 'parent-button parent-step', '+');
    earlier.type = later.type = 'button';
    dayInput.type = 'number';
    dayInput.min = '0';
    dayInput.max = String(DAYS_MAX);
    dayInput.inputMode = 'numeric';
    const forecast = el('p', 'parent-hint');
    const setDays = (value, typed = false) => {
      days = Number.isFinite(value) ? Math.max(0, Math.min(DAYS_MAX, Math.round(value))) : state.days;
      // Leave the box alone while it is being typed in, or the cursor jumps.
      if (!typed) dayInput.value = String(days);
      const { have, next, total } = buildingsAt(content.rewards, days);
      forecast.textContent =
        (days === state.days ? 'Now: ' : `At ${days}: `) +
        (have.length === 0 ? 'an empty field' : `${have.length} of ${total} buildings (${have.map((r) => r.name).join(', ')})`) + '. ' +
        (next
          ? `Next is the ${next.name}, built at the end of day ${next.day}: set this to ${next.day - 1} and play one day to watch it go up.`
          : 'Every building is built.');
    };
    earlier.addEventListener('click', () => setDays(days - 1));
    later.addEventListener('click', () => setDays(days + 1));
    dayInput.addEventListener('input', () => setDays(dayInput.valueAsNumber, true));
    dayInput.addEventListener('blur', () => setDays(days));
    setDays(days);
    dayStepper.append(earlier, dayInput, later);
    travelRow.appendChild(dayStepper);
    travel.append(travelRow, forecast);
    travel.appendChild(el('p', 'parent-hint',
      'Going forward gives every skipped day its reward; going back takes away what was earned after that day. ' +
      'The first change keeps a copy of his real farm, so you can always return to it. It takes effect when you press Done.'));
    tab.appendChild(travel);

    const tryIt = el('section', 'parent-section');
    tryIt.appendChild(el('h2', '', 'Try a game'));
    tryIt.appendChild(el('p', 'parent-hint',
      'Pick a game and the animals screen offers only that one, over and over. ' +
      'Nothing he does is recorded while it is on, and it switches itself off when the game is closed.'));
    const levelsRow = el('label', 'parent-row');
    levelsRow.appendChild(el('span', 'parent-label', 'Include the harder levels'));
    const levels = el('input', 'parent-check');
    levels.type = 'checkbox';
    levels.checked = trying?.allLevels ?? true;
    levelsRow.appendChild(levels);
    tryIt.appendChild(levelsRow);
    tryIt.appendChild(el('p', 'parent-hint', 'On: every level of the game is mixed in. Off: it asks what he would be asked today.'));
    const gameButtons = el('div', 'parent-games');
    for (const game of games) {
      const button = el('button', 'parent-button parent-quiet', game.label);
      button.type = 'button';
      button.addEventListener('click', () => finish({ ...closing(), tryGame: { skill: game.skill, allLevels: levels.checked } }));
      gameButtons.appendChild(button);
    }
    tryIt.appendChild(gameButtons);
    tab.appendChild(tryIt);

    const danger = el('section', 'parent-section');
    danger.appendChild(el('h2', '', 'Start again'));
    const reset = el('button', 'parent-button parent-danger', 'Reset everything…');
    reset.type = 'button';
    const confirm = el('div', 'parent-confirm');
    confirm.hidden = true;
    confirm.appendChild(el('p', '',
      'This wipes his farm, rewards, progress and the settings on this device. It cannot be undone. ' +
      'Your own recordings on the Audio tab are kept.'));
    const yes = el('button', 'parent-button parent-danger', 'Yes, wipe it all');
    const no = el('button', 'parent-button parent-quiet', 'Keep everything');
    yes.type = no.type = 'button';
    confirm.append(yes, no);
    reset.addEventListener('click', () => { confirm.hidden = false; reset.hidden = true; });
    no.addEventListener('click', () => { confirm.hidden = true; reset.hidden = false; });
    yes.addEventListener('click', () => finish({ settings: null, reset: true, days: null, restore: false, keep: false }));
    danger.append(reset, confirm);
    tab.appendChild(danger);
    return tab;
  }

  show(TABS[0].id);
  overlayRoot().appendChild(overlay);
  return overlay;
}
