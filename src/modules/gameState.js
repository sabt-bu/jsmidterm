// =================================================================
// gameState.js - GAME LOGIC MODULE
// only pure functions here: each one takes the current state and gives back
// a NEW state object (I never change the one passed in). no DOM, no
// network, no globals. this replaced my old stepCount / pathHistory /
// currentTitle global variables.
// =================================================================

// I export the default target ('Cat') because it's a hub article with tons of links pointing to it.
export const FIXED_TARGET = 'Cat';

// I compare two article titles without caring about capitalization.
// @param {string} a
// @param {string} b
// @returns {boolean}
// arrow function: I lowercase both titles and check if they match ('' is the default if one is missing).
export const titlesMatch = (a = '', b = '') => a.toLowerCase() === b.toLowerCase();

// I make a fresh game.
// @param {string} [target]
// @returns {{target: string, start: string, current: string, steps: number, path: Array<string>, gaveUp: boolean}}
// arrow function that returns a new game object; the target is 'Cat' if I don't pass one.
export const createGame = (target = FIXED_TARGET) => ({
  // the article the player is trying to reach (shorthand for target: target).
  target,
  // the first article of the game, I fill it in on the first visit.
  start: '',
  // the article the player is looking at right now.
  current: '',
  // how many clicks the player has made.
  steps: 0,
  // every article they visited, in order.
  path: [],
  // turns true if the player hits Give Up.
  gaveUp: false,
});

// I record that the player landed on an article.
// @param {Object} state
// @param {string} title - the article that loaded
// @param {{countStep?: boolean, gaveUp?: boolean}} [options]
//   countStep: true when the player clicked to get here (the starting article is free)
// @returns {Object} new state
// takes the old state, the new title, and options (destructured with defaults), and gives back a new state.
export const visitPage = (state, title, { countStep = false, gaveUp = false } = {}) => ({
  // I copy everything from the old state into the new object (spread syntax).
  ...state,
  // I keep the start article if there is one, otherwise this title becomes the start.
  start: state.start || title,
  // the new article becomes the current one.
  current: title,
  // I only add 1 step if they got here by clicking (ternary: condition ? if true : if false).
  steps: state.steps + (countStep ? 1 : 0),
  // I make a NEW array with the old path plus this title (the old array stays the same).
  path: [...state.path, title],
  // once the player gives up, it stays true for the rest of the game.
  gaveUp: state.gaveUp || gaveUp,
});

// @returns {boolean} true once a game has a starting article
// I use Boolean() to turn the current title into true (has a title) or false (empty string).
export const hasStarted = state => Boolean(state.current);

// @returns {boolean} true when the player is on the target article
// only true if a game started AND the current article matches the target.
export const isAtTarget = state => hasStarted(state) && titlesMatch(state.current, state.target);

// @returns {boolean} true only for a real win (reached the target without giving up)
// a win means being on the target without having used Give Up (! means "not").
export const isWin = state => isAtTarget(state) && !state.gaveUp;

// I build the score record that gets saved to the shared leaderboard.
// @param {Object} state
// @param {string} playerName
// @returns {{id: string, name: string, start: string, target: string, steps: number, date: string}}
// arrow function that turns the finished game into a score object for the leaderboard.
export const toScore = (state, playerName) => ({
  // a random unique id (browsers have this built in) so I can tell each score apart.
  id: crypto.randomUUID(),
  // the player's name.
  name: playerName,
  // the article the game started on.
  start: state.start,
  // the article they were racing to.
  target: state.target,
  // how many clicks it took.
  steps: state.steps,
  // the date and time in a standard text format, like "2026-11-22T18:30:00.000Z".
  date: new Date().toISOString(),
});
