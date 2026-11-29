// The parent area's Audio tab: a parent's own letter sounds, and their own recording
// of any line the game says. Everything here is kept on this device only.

import { letterClipId, isLetterClip, isLineClip, prepareClip, MAX_FILE_BYTES } from '../systems/customAudio.js';
import { lineClipId } from '../systems/lines.js';
import { canRecord, startRecording, recordingProblem } from './recorder.js';

const RECORD_MAX_MS = 10000;

/** Pure: "3 of 26 recorded." */
export function tally(count, total, what) {
  return `${count} of ${total} ${what}.`;
}

/** Pure: does a line match what was typed in the search box? Every word must be in it. */
export function lineMatches(line, search) {
  const text = line.toLowerCase();
  return search.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}

/**
 * Build the tab. `el` is the panel's element helper, `draft` the settings being
 * edited, `voice` is { lines, speak(text), playClip(id), setTtsOnly(on) } and `mine`
 * is the custom-audio API from connectCustomAudio.
 * Returns { node, stop }: `stop()` ends any recording when the panel closes.
 */
export function buildAudioTab({ el, draft, content, voice, mine }) {
  const node = el('div', 'parent-tab');
  const rows = [];
  let recording = null; // { row, stop } while the microphone is on
  let pickingFor = null;

  // One file chooser for the whole tab; `pickingFor` is the row that asked for it.
  const chooser = el('input');
  chooser.type = 'file';
  chooser.accept = 'audio/*';
  chooser.hidden = true;
  node.appendChild(chooser);

  // ----- which voice -----
  const which = el('section', 'parent-section parent-first');
  const builtRow = el('label', 'parent-row');
  builtRow.appendChild(el('span', 'parent-label', 'Use the built-in voice only'));
  const built = el('input', 'parent-check');
  built.type = 'checkbox';
  built.checked = draft.ttsOnly;
  built.addEventListener('change', () => {
    draft.ttsOnly = built.checked;
    // Heard at once, so a line played from this tab is what he would hear.
    voice.setTtsOnly(draft.ttsOnly);
  });
  builtRow.appendChild(built);
  which.append(builtRow, el('p', 'parent-hint',
    'On: your own recordings of lines are left out. Letter sounds are always used, because there is no built-in voice for them.'));
  node.appendChild(which);

  // ----- one thing that can be recorded -----
  /** `play()` plays what he would hear for it now; `hint` says how to say it. */
  function clipRow({ id, label, hint, play, big = false }) {
    const row = { id, label };
    const box = el('div', 'parent-clip');
    const name = el('button', `parent-clip-name${big ? ' parent-clip-big' : ''}`);
    name.type = 'button';
    name.appendChild(el('span', 'parent-clip-label', label));
    if (hint) name.appendChild(el('span', 'parent-clip-hint', hint));
    name.title = 'Play';
    name.addEventListener('click', () => row.play());

    const record = el('button', 'parent-button parent-small', 'Record');
    const file = el('button', 'parent-button parent-small parent-quiet', 'Choose file');
    const remove = el('button', 'parent-button parent-small parent-quiet', 'Remove');
    record.type = file.type = remove.type = 'button';
    const note = el('p', 'parent-clip-note');
    note.setAttribute('aria-live', 'polite');
    const buttons = el('div', 'parent-clip-buttons');
    buttons.append(record, file, remove);
    box.append(name, buttons, note);

    row.box = box;
    row.say = (text) => { note.textContent = text; };
    row.play = () => {
      if (isLetterClip(id) && !mine.has(id)) return row.say('Not recorded yet.');
      play();
    };
    row.refresh = () => {
      box.classList.toggle('parent-clip-mine', mine.has(id));
      remove.hidden = !mine.has(id);
    };
    row.setRecording = (on, seconds = 0) => {
      record.textContent = on ? `Stop  ${Math.floor(seconds)}s` : 'Record';
      record.classList.toggle('parent-danger', on);
    };
    row.lock = (on) => { record.disabled = on; file.disabled = on; remove.disabled = on; };

    record.addEventListener('click', () => toggleRecording(row));
    file.addEventListener('click', () => {
      pickingFor = row;
      chooser.value = '';
      chooser.click();
    });
    remove.addEventListener('click', async () => {
      await mine.remove(id);
      row.refresh();
      row.say(isLetterClip(id) ? 'Removed.' : 'Removed. The built-in voice is back.');
      recount();
    });
    row.refresh();
    rows.push(row);
    return row;
  }

  /** Tidy a recording or a chosen file and keep it for this row. */
  async function keep(row, blob, recorded) {
    row.say('Tidying…');
    let clip;
    try {
      clip = await prepareClip(blob, { recorded });
    } catch {
      return row.say('That could not be read.');
    }
    if (clip.seconds === 0) return row.say('Nothing was heard. Try again, a little louder.');
    // A chosen file the browser cannot read for trimming is kept as it is, if it is audio at all.
    if (clip.seconds === null && !String(blob.type).startsWith('audio/')) return row.say('That file is not audio.');
    await mine.save(row.id, clip.blob);
    row.refresh();
    recount();
    row.say(
      (clip.seconds === null ? 'Saved as it is.' : `Saved, ${clip.seconds.toFixed(1)} seconds.`) +
      (mine.lasting ? '' : ' This browser will not keep it once the game is closed.'));
    row.play();
  }

  async function toggleRecording(row) {
    if (recording) return recording.row === row ? recording.stop() : undefined;
    if (!canRecord()) return row.say(recordingProblem(null));
    let session;
    try {
      session = await startRecording({ maxMs: RECORD_MAX_MS, onTick: (seconds) => row.setRecording(true, seconds) });
    } catch (error) {
      return row.say(recordingProblem(error));
    }
    recording = { row, stop: session.stop };
    rows.forEach((other) => other.lock(other !== row));
    row.setRecording(true);
    row.say(isLetterClip(row.id) ? 'Say just the sound, then tap Stop.' : 'Say the line, then tap Stop.');
    const blob = await session.done;
    recording = null;
    rows.forEach((other) => other.lock(false));
    row.setRecording(false);
    // The panel may have been closed while it was recording.
    if (node.isConnected) await keep(row, blob, true);
  }

  chooser.addEventListener('change', async () => {
    const picked = chooser.files?.[0];
    const row = pickingFor;
    pickingFor = null;
    if (!picked || !row) return;
    if (picked.size > MAX_FILE_BYTES) return row.say('That file is too big. Choose one under 2 MB.');
    await keep(row, picked, false);
  });

  // ----- letter sounds -----
  const letters = el('section', 'parent-section');
  letters.appendChild(el('h2', '', 'Letter sounds'));
  const lettersCount = el('p', 'parent-hint');
  letters.append(lettersCount, el('p', 'parent-hint',
    'The built-in voice cannot say a letter\'s sound, so the "box that says…" requests are only asked for letters recorded here, ' +
    'once he knows that letter\'s name. Say only the sound, short and clean: "mmm", not "em"; a clipped "b", not "buh".'));
  const letterRows = content.letters.map((letter) => clipRow({
    id: letterClipId(letter.id),
    label: `${letter.id}  ${letter.id.toLowerCase()}`,
    // Some notes already give their example word.
    hint: [letter.say, letter.example && !/as in/.test(letter.say ?? '') ? `as in ${letter.example}` : ''].filter(Boolean).join(', '),
    play: () => voice.playClip(letterClipId(letter.id)),
    big: true,
  }));
  letterRows.forEach((row) => letters.appendChild(row.box));
  node.appendChild(letters);

  // ----- spoken lines -----
  const lines = el('section', 'parent-section');
  lines.appendChild(el('h2', '', 'Spoken lines'));
  const linesCount = el('p', 'parent-hint');
  lines.append(linesCount, el('p', 'parent-hint',
    'Every line the game can say. Tap one to hear it as he would. Record your own and it is used instead of the built-in voice. ' +
    'If a built-in line just sounds wrong, note its exact words: it can be respelled in content/voice.json.'));
  const tools = el('div', 'parent-row');
  const search = el('input', 'parent-input parent-search');
  search.type = 'search';
  search.placeholder = 'Search the lines';
  search.autocomplete = 'off';
  const onlyMineLabel = el('label', 'parent-inline');
  const onlyMine = el('input', 'parent-check');
  onlyMine.type = 'checkbox';
  onlyMineLabel.append(onlyMine, el('span', '', 'Only mine'));
  tools.append(search, onlyMineLabel);
  lines.appendChild(tools);
  const list = el('div', 'parent-clips');
  const lineRows = voice.lines.map((text) => clipRow({ id: lineClipId(text), label: text, play: () => voice.speak(text) }));
  lineRows.forEach((row) => list.appendChild(row.box));
  lines.appendChild(list);
  const nothing = el('p', 'parent-hint', 'No line matches.');
  nothing.hidden = true;
  lines.appendChild(nothing);
  const filter = () => {
    let shown = 0;
    for (const row of lineRows) {
      const show = lineMatches(row.label, search.value) && (!onlyMine.checked || mine.has(row.id));
      row.box.hidden = !show;
      if (show) shown++;
    }
    nothing.hidden = shown > 0;
  };
  search.addEventListener('input', filter);
  onlyMine.addEventListener('change', filter);
  node.appendChild(lines);

  // ----- remove everything -----
  const clear = el('section', 'parent-section');
  const clearAll = el('button', 'parent-button parent-quiet', 'Remove all my recordings…');
  clearAll.type = 'button';
  const confirm = el('div', 'parent-confirm');
  confirm.hidden = true;
  confirm.appendChild(el('p', '', 'This removes every letter sound and line you have recorded on this device. It cannot be undone.'));
  const yes = el('button', 'parent-button parent-danger', 'Yes, remove them all');
  const no = el('button', 'parent-button parent-quiet', 'Keep them');
  yes.type = no.type = 'button';
  confirm.append(yes, no);
  clearAll.addEventListener('click', () => { confirm.hidden = false; clearAll.hidden = true; });
  no.addEventListener('click', () => { confirm.hidden = true; clearAll.hidden = false; });
  yes.addEventListener('click', async () => {
    await mine.clear();
    rows.forEach((row) => { row.refresh(); row.say(''); });
    confirm.hidden = true;
    clearAll.hidden = false;
    recount();
    filter();
  });
  clear.append(clearAll, confirm);
  node.appendChild(clear);

  function recount() {
    const ids = mine.ids();
    lettersCount.textContent = tally(ids.filter(isLetterClip).length, letterRows.length, 'letter sounds recorded');
    linesCount.textContent = tally(ids.filter(isLineClip).length, lineRows.length, 'lines are your own recording');
    clearAll.disabled = ids.length === 0;
  }
  recount();

  return { node, stop: () => recording?.stop() };
}
