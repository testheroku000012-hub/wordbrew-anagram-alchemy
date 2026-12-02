// DOM rendering only: reads the game state and paints it into the static skeleton in
// index.html. Text is rebuilt only when its value changes, so a frame allocates little.
import { FLASKS, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './state.js';

export { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE };

function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function createRenderer(game, best) {
  const $ = (id) => document.getElementById(id);
  const screens = {
    [SCREEN_TITLE]: $('screen-title'),
    [SCREEN_PLAY]: $('screen-play'),
    [SCREEN_PAUSED]: $('screen-paused'),
    [SCREEN_OVER]: $('screen-over'),
  };
  const hudScore = $('hud-score');
  const hudTime = $('hud-time');
  const hudCombo = $('hud-combo');
  const hudShuffles = $('hud-shuffles');
  const timerBox = document.querySelector('.hud-box.timer');
  const flasksEl = $('flasks');
  const wordLine = $('word-line');
  const rackEl = $('rack');
  const feedbackEl = $('feedback');
  const brewLog = $('brew-log');
  const bestLine = $('best-line');
  const overBest = $('over-best');
  const overTitle = $('over-title');
  const overSub = $('over-sub');

  // Flask cards are built once; only their fill and state change.
  const flaskCards = FLASKS.map((flask, index) => {
    const card = document.createElement('div');
    card.className = 'flask';
    card.innerHTML =
      `<span class="flask-name">${flask.name}</span><span class="flask-target">target ${flask.target}</span>` +
      `<div class="flask-bar"><div class="flask-fill"></div></div><div class="flask-count"></div>`;
    flasksEl.appendChild(card);
    return { card, fill: card.querySelector('.flask-fill'), count: card.querySelector('.flask-count'), index };
  });

  // Rack tiles are built once; letters and classes are updated in place.
  const tiles = [];
  for (let i = 0; i < 7; i += 1) {
    const tile = document.createElement('button');
    tile.className = 'tile';
    tile.type = 'button';
    tile.addEventListener('click', () => game.selectTile(i));
    rackEl.appendChild(tile);
    tiles.push(tile);
  }

  const cache = new Map();
  function setText(el, key, value) {
    if (cache.get(key) !== value) {
      cache.set(key, value);
      el.textContent = value;
    }
  }

  function drawFlasks(state) {
    for (const { card, fill, count, index } of flaskCards) {
      const done = index < state.flask;
      const active = index === state.flask && state.screen === SCREEN_PLAY;
      const brews = done ? 5 : active ? state.flaskBrews : 0;
      card.classList.toggle('done', done);
      card.classList.toggle('active', active);
      fill.style.width = `${(brews / 5) * 100}%`;
      setText(count, `flask-count-${index}`, done ? 'SEALED' : `${brews} / 5 brews`);
    }
  }

  function drawWord(state) {
    const word = game.currentWord();
    const goldenId = state.goldenTileId;
    const key = `${word}|${state.current.map((i) => (state.rack[i].id === goldenId ? 'G' : '.')).join('')}`;
    if (cache.get('word') === key) return;
    cache.set('word', key);
    wordLine.innerHTML = '';
    if (word.length === 0) {
      const span = document.createElement('span');
      span.className = 'word-empty';
      span.textContent = 'Pick letters to spell a word…';
      wordLine.appendChild(span);
      return;
    }
    for (const index of state.current) {
      const tile = state.rack[index];
      const span = document.createElement('span');
      span.textContent = tile.letter;
      if (tile.id === goldenId) span.className = 'wl-gold';
      wordLine.appendChild(span);
    }
  }

  function drawRack(state) {
    for (let i = 0; i < tiles.length; i += 1) {
      const tile = tiles[i];
      const data = state.rack[i];
      if (!data) continue;
      const used = state.current.includes(i);
      const golden = data.id === state.goldenTileId;
      const key = `${data.id}:${data.letter}:${used ? 'u' : ''}:${golden ? 'g' : ''}`;
      if (cache.get(`tile-${i}`) === key) continue;
      cache.set(`tile-${i}`, key);
      tile.textContent = data.letter;
      tile.classList.toggle('used', used);
      tile.classList.toggle('golden', golden);
      tile.setAttribute('aria-label', `Letter ${data.letter}${golden ? ', golden letter' : ''}${used ? ', used' : ''}`);
    }
  }

  function drawLog(state) {
    const key = state.log.map((e) => `${e.word}:${e.points}:${e.golden ? 'g' : ''}`).join('|');
    if (cache.get('log') === key) return;
    cache.set('log', key);
    brewLog.innerHTML = '';
    for (const entry of state.log) {
      const li = document.createElement('li');
      const word = document.createElement('b');
      word.textContent = entry.word;
      li.appendChild(word);
      li.appendChild(document.createTextNode(entry.golden ? ' — golden ×2' : ''));
      const pts = document.createElement('span');
      pts.className = 'pts';
      pts.textContent = `+${entry.points}`;
      li.appendChild(pts);
      brewLog.appendChild(li);
    }
    if (state.log.length === 0) {
      const li = document.createElement('li');
      li.textContent = 'No brews yet — your words will appear here.';
      brewLog.appendChild(li);
    }
  }

  function draw(state) {
    const screen = state.screen;
    for (const [name, el] of Object.entries(screens)) el.hidden = name !== screen;
    setText(bestLine, 'best', `Best score: ${best.value}`);
    if (screen === SCREEN_TITLE) return;

    setText(hudScore, 'score', String(state.score));
    setText(hudTime, 'time', formatTime(state.timeLeft));
    setText(hudCombo, 'combo', `×${Math.max(1, state.combo)}`);
    setText(hudShuffles, 'shuffles', String(state.shufflesLeft));
    timerBox.classList.toggle('low', state.timeLeft <= 30 && screen === SCREEN_PLAY);
    drawFlasks(state);
    drawWord(state);
    drawRack(state);
    if (cache.get('feedback') !== state.feedback.text) {
      cache.set('feedback', state.feedback.text);
      feedbackEl.textContent = state.feedback.text;
      feedbackEl.className = `feedback ${state.feedback.kind}`;
    }
    drawLog(state);
    if (screen === SCREEN_OVER) {
      setText(overTitle, 'over-title', state.won ? 'ALL FLASKS SEALED!' : "TIME'S UP!");
      setText(overSub, 'over-sub', state.won
        ? 'Every flask is full of golden words. The alchemist bows to you.'
        : 'The cauldron cools — but the rack is ready for another round.');
      setText($('stat-score'), 'stat-score', String(state.score));
      setText($('stat-words'), 'stat-words', String(state.wordsBrewed));
      setText($('stat-longest'), 'stat-longest', state.longestWord || '—');
      setText($('stat-combo'), 'stat-combo', `×${Math.max(1, state.bestCombo)}`);
      setText($('stat-golden'), 'stat-golden', String(state.goldenWords));
      setText($('stat-flasks'), 'stat-flasks', `${state.flask} / 3`);
      setText(overBest, 'over-best', `Best score: ${best.value}`);
    }
  }

  return { draw, wordLine };
}
