// Pure game logic for Wordbrew: no DOM here, only state. The renderer reads this
// state; the loop in main.js drives tick() and the input handlers call the verbs below.
//
// Rules: a rack of 7 letters. Brew a word of 3-8 letters from the rack. A valid word
// scores by length plus a combo bonus, and x2 when it uses the golden letter. Used
// letters are replaced from the bag. 5 brews seal a flask; 3 flasks in 150 seconds.
import { WORDS, WORD_SET } from './words.js';

export const RACK_SIZE = 7;
export const GAME_SECONDS = 150;
export const MIN_WORD = 3;
export const MAX_WORD = 8;
export const SHUFFLES_PER_GAME = 3;
export const BREWS_PER_FLASK = 5;
export const FLASK_COUNT = 3;

/** Score target each flask carries; sealing a flask at or above target pays a bonus. */
export const FLASKS = [
  { name: 'FLASK I — EMBER', target: 120 },
  { name: 'FLASK II — TIDE', target: 300 },
  { name: 'FLASK III — AURORA', target: 550 },
];

export const WORD_POINTS = { 3: 10, 4: 20, 5: 35, 6: 55, 7: 80, 8: 110 };
export const FLASK_BONUS_HIT = 75;
export const FLASK_BONUS_SEAL = 25;

/**
 * A weighted letter bag, roughly English frequency (Scrabble-like counts, 98 tiles):
 * common letters are drawn far more often, so the rack almost always holds a word.
 */
const BAG =
  'AAAAAAAAA' + 'BB' + 'CC' + 'DDDD' + 'EEEEEEEEEEEE' + 'FF' + 'GGG' + 'HH' +
  'IIIIIIIII' + 'J' + 'K' + 'LLLL' + 'MM' + 'NNNNNN' + 'OOOOOOOO' + 'PP' +
  'Q' + 'RRRRRR' + 'SSSS' + 'TTTTTT' + 'UUUU' + 'VV' + 'WW' + 'X' + 'YY' + 'Z';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Points for a word of `length` at the given combo (combo counts the brew itself). */
export function pointsFor(length, combo, golden) {
  const base = WORD_POINTS[length] ?? 0;
  const total = base + (combo - 1) * 5;
  return golden ? total * 2 : total;
}

/** True when the rack's letters can spell `word` (letter counts, case-insensitive). */
export function canForm(word, letters) {
  const counts = new Map();
  for (const letter of letters) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  for (const letter of word) {
    const left = counts.get(letter) ?? 0;
    if (left === 0) return false;
    counts.set(letter, left - 1);
  }
  return true;
}

/** Best word the rack can spell, preferring golden use then length then points. */
export function bestWordFrom(letters, goldenLetter) {
  let best = null;
  let bestScore = -1;
  for (const word of WORDS) {
    if (word.length < MIN_WORD || word.length > letters.length) continue;
    if (!canForm(word, letters)) continue;
    const golden = goldenLetter !== null && word.includes(goldenLetter);
    const score = pointsFor(word.length, 1, golden) + (golden ? 500 : 0) + word.length;
    if (score > bestScore) {
      bestScore = score;
      best = word;
    }
  }
  return best;
}

export function createGame(random) {
  const state = {
    screen: SCREEN_TITLE,
    random,
    rack: [], // { id, letter } — ids stay with tiles across shuffles
    nextTileId: 1,
    goldenTileId: null,
    current: [], // rack indices, in pick order
    score: 0,
    combo: 0,
    bestCombo: 0,
    timeLeft: GAME_SECONDS,
    flask: 0, // 0..2 while playing; 3 when every flask is sealed
    flaskBrews: 0,
    shufflesLeft: SHUFFLES_PER_GAME,
    wordsBrewed: 0,
    longestWord: '',
    goldenWords: 0,
    log: [], // newest first: { word, points, golden }
    feedback: { text: 'Brew your first word — 3 letters or more.', kind: 'info' },
    won: false,
    muted: false,
  };

  function drawLetter() {
    return BAG[Math.floor(random() * BAG.length)];
  }

  function dealRack() {
    state.rack = [];
    for (let i = 0; i < RACK_SIZE; i += 1) {
      state.rack.push({ id: state.nextTileId, letter: drawLetter() });
      state.nextTileId += 1;
    }
  }

  function pickGolden() {
    const index = Math.floor(random() * state.rack.length);
    state.goldenTileId = state.rack[index].id;
  }

  function goldenLetter() {
    const tile = state.rack.find((t) => t.id === state.goldenTileId);
    return tile ? tile.letter : null;
  }

  function currentWord() {
    return state.current.map((i) => state.rack[i].letter).join('');
  }

  function reset() {
    state.score = 0;
    state.combo = 0;
    state.bestCombo = 0;
    state.timeLeft = GAME_SECONDS;
    state.flask = 0;
    state.flaskBrews = 0;
    state.shufflesLeft = SHUFFLES_PER_GAME;
    state.wordsBrewed = 0;
    state.longestWord = '';
    state.goldenWords = 0;
    state.log = [];
    state.current = [];
    state.won = false;
    state.feedback = { text: 'Brew your first word — 3 letters or more.', kind: 'info' };
    dealRack();
    pickGolden();
  }

  function start() {
    reset();
    state.screen = SCREEN_PLAY;
  }

  /** Advance the clock; returns true when time just ran out. */
  function tick(dt) {
    if (state.screen !== SCREEN_PLAY) return false;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.screen = SCREEN_OVER;
      return true;
    }
    return false;
  }

  function selectTile(index) {
    if (state.screen !== SCREEN_PLAY) return false;
    if (index < 0 || index >= state.rack.length) return false;
    if (state.current.includes(index)) return false;
    if (state.current.length >= MAX_WORD) return false;
    state.current.push(index);
    return true;
  }

  /** Pick the first unused tile holding `letter` (keyboard typing). */
  function typeLetter(letter) {
    const upper = letter.toUpperCase();
    for (let i = 0; i < state.rack.length; i += 1) {
      if (state.rack[i].letter === upper && !state.current.includes(i)) return selectTile(i);
    }
    return false;
  }

  function deselectLast() {
    state.current.pop();
  }

  function clearWord() {
    state.current = [];
  }

  function shuffle() {
    if (state.screen !== SCREEN_PLAY || state.shufflesLeft <= 0) return false;
    state.shufflesLeft -= 1;
    clearWord();
    // Fisher-Yates on the tiles; ids (and the golden tile) travel with their letters.
    for (let i = state.rack.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [state.rack[i], state.rack[j]] = [state.rack[j], state.rack[i]];
    }
    state.feedback = { text: `Rack shuffled — ${state.shufflesLeft} shuffle${state.shufflesLeft === 1 ? '' : 's'} left.`, kind: 'info' };
    return true;
  }

  /**
   * Brew the current word. Returns 'ok' | 'short' | 'invalid'.
   * A valid word scores, replaces its letters, grows the combo and fills the flask;
   * an invalid one shakes the word line, resets the combo and keeps the letters.
   */
  function brew() {
    if (state.screen !== SCREEN_PLAY) return 'idle';
    const word = currentWord();
    if (word.length < MIN_WORD) {
      state.combo = 0;
      state.feedback = { text: `"${word || '…'}" is too short — words need ${MIN_WORD} letters or more.`, kind: 'bad' };
      return 'short';
    }
    if (!WORD_SET.has(word)) {
      state.combo = 0;
      state.feedback = { text: `"${word}" is not in the book of words. Try another brew.`, kind: 'bad' };
      return 'invalid';
    }
    const golden = state.current.some((i) => state.rack[i].id === state.goldenTileId);
    state.combo += 1;
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    const points = pointsFor(word.length, state.combo, golden);
    state.score += points;
    state.wordsBrewed += 1;
    if (word.length > state.longestWord.length) state.longestWord = word;
    if (golden) state.goldenWords += 1;
    state.log.unshift({ word, points, golden });
    if (state.log.length > 8) state.log.length = 8;

    const goldenUsed = golden;
    // Replace the brewed letters with fresh ones from the bag.
    const used = new Set(state.current);
    for (const index of [...used].sort((a, b) => a - b)) {
      state.rack[index] = { id: state.nextTileId, letter: drawLetter() };
      state.nextTileId += 1;
    }
    state.current = [];
    if (goldenUsed) pickGolden();

    let message = golden
      ? `Golden brew! "${word}" +${points} (×2 golden letter)`
      : `"${word}" brewed! +${points}`;
    state.feedback = { text: message, kind: 'good' };

    // Flask progress: 5 brews seal the current flask.
    state.flaskBrews += 1;
    if (state.flaskBrews >= BREWS_PER_FLASK && state.flask < FLASK_COUNT) {
      const target = FLASKS[state.flask].target;
      const hit = state.score >= target;
      const bonus = hit ? FLASK_BONUS_HIT : FLASK_BONUS_SEAL;
      state.score += bonus;
      state.flask += 1;
      state.flaskBrews = 0;
      state.feedback = {
        text: hit
          ? `Flask ${state.flask} sealed — target ${target} smashed! +${bonus} bonus`
          : `Flask ${state.flask} sealed! +${bonus} bonus`,
        kind: 'good',
      };
      if (state.flask >= FLASK_COUNT) {
        state.won = true;
        state.screen = SCREEN_OVER;
      }
    }
    return 'ok';
  }

  reset();
  return {
    state,
    start,
    reset,
    tick,
    selectTile,
    typeLetter,
    deselectLast,
    clearWord,
    shuffle,
    brew,
    currentWord,
    goldenLetter,
  };
}
