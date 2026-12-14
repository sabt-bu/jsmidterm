// =================================================================
// validation.js - FORM VALIDATION MODULE
// pure checks for what the player types. each function gives back a result
// object instead of touching the form, so main.js decides how to show errors.
// =================================================================

// the longest name I allow; playhtml trims names and cuts them off at 32 characters, so I matched that.
export const NAME_MAX_LENGTH = 32;
// my regular expression: from start (^) to end ($), only letters in any language (\p{L}), numbers (\p{N}),
// spaces, and _ . ' - characters; the "u" flag is what turns on those Unicode categories.
const NAME_PATTERN = /^[\p{L}\p{N} _.'-]+$/u;

// checks a player name for the leaderboard.
// @param {string} raw - whatever the player typed
// @returns {{valid: boolean, value: string, error: string}}
// raw defaults to an empty string if nothing gets passed in.
export function validatePlayerName(raw = '') {
  // I trim the spaces off both ends, then squish any run of spaces/tabs (\s+) into one space.
  const value = raw.trim().replace(/\s+/g, ' ');

  // if there's nothing left after trimming...
  if (value.length === 0) {
    // ...I return a fail with a message (value is shorthand for value: value).
    return { valid: false, value, error: 'Please enter a name.' };
  }
  // if the name is longer than the limit...
  if (value.length > NAME_MAX_LENGTH) {
    // ...I return a fail; the backticks (template literal) let me put the limit in the message.
    return { valid: false, value, error: `Names can be at most ${NAME_MAX_LENGTH} characters.` };
  }
  // if the name has a character my pattern doesn't allow (.test() gives true/false)...
  if (!NAME_PATTERN.test(value)) {
    // ...I return a fail (\' is how I put a quote mark inside a single-quoted string).
    return { valid: false, value, error: 'Use letters, numbers, spaces, or - _ . \' only.' };
  }
  // everything passed, so I return a success with the cleaned-up name.
  return { valid: true, value, error: '' };
}

// regular expression for the characters Wikipedia doesn't allow in titles: # < > [ ] | { }.
const TITLE_FORBIDDEN = /[#<>[\]|{}]/;
// the longest custom target I allow.
export const TARGET_MAX_LENGTH = 100;

// I check the format of a custom target before asking Wikipedia if it exists.
// @param {string} raw - whatever the player typed
// @returns {{valid: boolean, value: string, error: string}}
// raw defaults to an empty string here too.
export function validateTargetInput(raw = '') {
  // I trim both ends and squish runs of spaces into one.
  const value = raw.trim().replace(/\s+/g, ' ');

  // if the box was empty...
  if (value.length === 0) {
    // ...I return a fail asking for a target.
    return { valid: false, value, error: 'Type the Wikipedia article you want to reach.' };
  }
  // if the target is longer than the limit...
  if (value.length > TARGET_MAX_LENGTH) {
    // ...I return a fail with the limit in the message.
    return { valid: false, value, error: `Targets can be at most ${TARGET_MAX_LENGTH} characters.` };
  }
  // if the target has a character Wikipedia doesn't allow...
  if (TITLE_FORBIDDEN.test(value)) {
    // ...I return a fail that lists those characters.
    return { valid: false, value, error: 'Wikipedia titles can\'t contain # < > [ ] | or { }.' };
  }
  // everything passed, so I return a success with the cleaned-up target.
  return { valid: true, value, error: '' };
}
