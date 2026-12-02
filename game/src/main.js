// Boot and the one loop: input is handled as it arrives, the clock advances in real
// time while playing, and the renderer paints the state every frame. The game moves
// between four screens: title, play, paused and game over.
//
// ?seed=N fixes the rack and the golden letters. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { createRandom } from './random.js';
import { createGame, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './state.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { createSound } from './sound.js';

const BEST_KEY = 'wordbrew.best';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const game = createGame(createRandom(seed));
const sound = createSound();
const best = { value: readBest() };
const renderer = createRenderer(game, best);
const status = document.getElementById('status');

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function announce(message) {
  status.textContent = message;
}

function endGame() {
  if (game.state.score > best.value) {
    best.value = game.state.score;
    saveBest(best.value);
  }
  sound.over();
  announce(`Game over. Score ${game.state.score}. Best ${best.value}.`);
}

function runShot(name) {
  const scene = stageShot(name, game);
  if (scene.screen === SCREEN_OVER && game.state.score > best.value) best.value = game.state.score;
  let painted = 0;
  function paint() {
    renderer.draw(game.state);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let last = performance.now();

  function startGame() {
    sound.unlock();
    game.start();
    announce('Playing. Brew words to fill the flasks before time runs out.');
  }

  function brew() {
    const before = game.state.score;
    const flaskBefore = game.state.flask;
    const result = game.brew();
    if (result === 'ok') {
      const entry = game.state.log[0];
      sound.brew(entry.golden);
      if (game.state.flask > flaskBefore) sound.flask();
      if (game.state.screen === SCREEN_OVER) endGame();
      else announce(game.state.feedback.text);
    } else if (result === 'invalid' || result === 'short') {
      sound.invalid();
      const wordLine = renderer.wordLine;
      wordLine.classList.remove('shake');
      void wordLine.offsetWidth; // restart the shake animation
      wordLine.classList.add('shake');
      announce(game.state.feedback.text);
    }
    return result;
  }

  function togglePause() {
    if (game.state.screen === SCREEN_PLAY) {
      game.state.screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (game.state.screen === SCREEN_PAUSED) {
      game.state.screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function toggleMute() {
    sound.setMuted(!sound.isMuted());
    document.getElementById('btn-mute').textContent = sound.isMuted() ? 'SOUND: OFF' : 'SOUND: ON';
  }

  // Buttons.
  document.getElementById('btn-start').addEventListener('click', startGame);
  document.getElementById('btn-again').addEventListener('click', startGame);
  document.getElementById('btn-resume').addEventListener('click', togglePause);
  document.getElementById('btn-brew').addEventListener('click', brew);
  document.getElementById('btn-clear').addEventListener('click', () => game.clearWord());
  document.getElementById('btn-shuffle').addEventListener('click', () => {
    if (game.shuffle()) sound.pick();
  });
  document.getElementById('btn-pause').addEventListener('click', togglePause);
  document.getElementById('btn-mute').addEventListener('click', toggleMute);

  // Keyboard: letters pick tiles, Enter brews, Backspace undoes, S shuffles,
  // P / Esc pauses, M mutes.
  window.addEventListener('keydown', (event) => {
    const screen = game.state.screen;
    if (event.code === 'KeyM') {
      toggleMute();
      return;
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        startGame();
      }
      return;
    }
    if (event.code === 'KeyP' || event.code === 'Escape') {
      togglePause();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (event.code === 'Enter') {
      event.preventDefault();
      brew();
    } else if (event.code === 'Backspace') {
      event.preventDefault();
      game.deselectLast();
    } else if (event.code === 'KeyS') {
      if (game.shuffle()) sound.pick();
    } else if (/^Key[A-Z]$/.test(event.code)) {
      if (game.typeLetter(event.code.slice(3))) sound.pick();
    }
  });

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state.screen === SCREEN_PLAY) {
      game.state.screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    if (game.state.screen === SCREEN_PLAY) {
      if (game.tick(dt)) endGame();
    }
    renderer.draw(game.state, game.state.screen);
  }

  announce('Wordbrew. Press Enter or click Start Brewing to play.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
