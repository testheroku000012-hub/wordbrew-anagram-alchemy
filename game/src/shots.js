// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh game for a fixed script, steered by a simple autopilot (find the
// best word the rack can spell, brew it, repeat), so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { bestWordFrom } from './state.js';

/** Pick rack tiles, in order, that spell `word` from the current rack. */
function pickTilesFor(game, word) {
  const used = new Set();
  const picks = [];
  for (const letter of word) {
    for (let i = 0; i < game.state.rack.length; i += 1) {
      if (!used.has(i) && game.state.rack[i].letter === letter) {
        used.add(i);
        picks.push(i);
        break;
      }
    }
  }
  return picks.length === word.length ? picks : null;
}

/** Brew the best word the rack can spell right now; false when nothing can be brewed. */
function autopilotBrew(game) {
  const state = game.state;
  const letters = state.rack.map((t) => t.letter);
  const word = bestWordFrom(letters, game.goldenLetter());
  if (!word) return false;
  const picks = pickTilesFor(game, word);
  if (!picks) return false;
  for (const index of picks) game.selectTile(index);
  return game.brew() === 'ok';
}

/**
 * Set `game` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it.
 */
export function stageShot(name, game) {
  const state = game.state;
  game.start();
  if (name !== 'play' && name !== 'end') {
    // Title: a fresh game, nothing brewed yet.
    game.reset();
    state.screen = SCREEN_TITLE;
    return { screen: SCREEN_TITLE };
  }

  // Play: brew a few words, let some seconds pass, stay mid-game with the log,
  // a golden brew and a partly filled flask visible.
  const targetBrews = name === 'play' ? 6 : 999;
  let brews = 0;
  let guard = 0;
  while (brews < targetBrews && guard < 400 && state.screen === SCREEN_PLAY) {
    guard += 1;
    if (autopilotBrew(game)) {
      brews += 1;
      game.tick(4); // a few seconds of thinking between brews
    } else if (!game.shuffle()) {
      break;
    }
  }
  if (name === 'play') {
    // Leave the clock mid-game, the feedback of the last brew on screen, and a
    // word half-spelled on the word line, as if the player is mid-turn.
    state.timeLeft = 118;
    const next = bestWordFrom(state.rack.map((t) => t.letter), game.goldenLetter());
    if (next) {
      const picks = pickTilesFor(game, next);
      if (picks) for (const index of picks.slice(0, 3)) game.selectTile(index);
    }
    return { screen: SCREEN_PLAY };
  }

  // End: keep brewing until the clock runs out (or the flasks are all sealed).
  guard = 0;
  while (state.screen === SCREEN_PLAY && guard < 400) {
    guard += 1;
    if (!autopilotBrew(game) && !game.shuffle()) break;
    game.tick(9);
  }
  // If the autopilot somehow survived, drain the clock for real.
  while (state.screen === SCREEN_PLAY) game.tick(30);
  return { screen: state.screen === SCREEN_OVER ? SCREEN_OVER : SCREEN_PLAY };
}
