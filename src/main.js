import Phaser from 'phaser';
import { Boot } from './scenes/Boot.js';
import { Farm } from './scenes/Farm.js';
import { Home } from './scenes/Home.js';
import { Request } from './scenes/Request.js';
import { Sunset } from './scenes/Sunset.js';
import { createAudio } from './systems/audio.js';
import { createClipStore, connectCustomAudio } from './systems/customAudio.js';
import { createSfx } from './systems/sfx.js';
import { watchForUpdates } from './systems/update.js';
import { setInputSuspended } from './systems/input.js';
import { allLines } from './systems/lines.js';
import { installParentGate } from './parent/gate.js';
import { openParentPanel } from './parent/panel.js';
import { travelToDay, keepBookmark, restoreBookmark } from './systems/dayTravel.js';
import { saveTrying } from './systems/tryGame.js';
import './parent/parent.css';
import voiceClips from 'virtual:voice-clips';

export const WIDTH = 1280;
export const HEIGHT = 720;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#7cc4f0',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: WIDTH,
    height: HEIGHT,
  },
  input: {
    // One finger at a time: a resting palm must not count as extra taps.
    activePointers: 1,
  },
  scene: [Boot, Farm, Home, Request, Sunset],
});

// Handy in the browser console while developing; left out of the real build.
if (import.meta.env.DEV) window.__game = game;

// One audio and one sfx service for the whole game, shared through the registry.
const voice = createAudio(voiceClips);
game.registry.set('audio', voice);
game.registry.set('sfx', createSfx());
// A parent's own recordings, kept on this device, are handed to the voice as soon as
// they have been read. Boot waits for that before the first request.
game.registry.set('customAudio', connectCustomAudio(createClipStore(), voice));

// A newer version is ready. The Boot and Farm scenes reload for it, because those are
// the two moments when a reload loses nothing.
game.registry.set('updateReady', false);
watchForUpdates(() => game.registry.set('updateReady', true));

// A long press must never bring up the browser's own menu over the game.
window.addEventListener('contextmenu', (event) => event.preventDefault());

// ---------- the hidden parent area ----------

let pausedScenes = [];

function pauseGame() {
  setInputSuspended(true);
  game.registry.get('audio').stop();
  pausedScenes = game.scene.getScenes(true);
  pausedScenes.forEach((scene) => scene.scene.pause());
}

function resumeGame() {
  pausedScenes.forEach((scene) => scene.scene.resume());
  pausedScenes = [];
  setInputSuspended(false);
}

installParentGate({
  // Nothing to show until the save has been loaded.
  canOpen: () => Boolean(game.registry.get('state')),
  onOpen: pauseGame,
  onCancel: resumeGame,
  onPass: () => {
    const state = game.registry.get('state');
    const store = game.registry.get('store');
    const audio = game.registry.get('audio');
    const content = game.registry.get('content');
    openParentPanel({
      state,
      content,
      trying: game.registry.get('trying') ?? null,
      // Lets a parent hear any line, or one of their own clips, as he would.
      voice: {
        lines: allLines(content),
        speak: (text) => audio.say([], text),
        playClip: (id) => audio.say([id], null),
        setTtsOnly: (on) => audio.setTtsOnly(on),
      },
      customAudio: game.registry.get('customAudio'),
      // Let the parent hear the volume they have just chosen.
      onPreview: ({ volume }) => {
        const sfx = game.registry.get('sfx');
        sfx.setVolume(volume * 0.6);
        sfx.pop(3);
      },
      onClose: ({ settings, reset, days, restore, keep, tryGame }) => {
        const moved = !restore && !keep && days !== null && days !== state.days;
        if (reset) {
          store.reset();
        } else {
          if (restore) restoreBookmark(state);
          if (keep) state.bookmark = null;
          if (moved) {
            // His real farm is copied once, before the first change, so testing can
            // never lose it.
            keepBookmark(state);
            travelToDay(state, days, content.rewards, content.small);
          }
          if (settings) state.settings = settings;
          if (settings || restore || keep || moved) store.save(state);
        }
        // A changed name, day length or farm affects what is already on screen, so
        // start cleanly from the saved state rather than patching a running scene.
        // Trying a game is remembered only for this sitting, apart from his save.
        if (tryGame !== undefined) saveTrying(tryGame);
        if (reset || settings || restore || keep || moved || tryGame !== undefined) return window.location.reload();
        const sfx = game.registry.get('sfx');
        sfx.setVolume(state.settings.volume * 0.6);
        // The Audio tab may have been trying the built-in voice out.
        audio.setTtsOnly(state.settings.ttsOnly);
        resumeGame();
      },
    });
  },
});
