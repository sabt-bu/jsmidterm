// =================================================================
// multiplayer.js - EXTERNAL LIBRARY MODULE (playhtml)
// this is the only file that talks to playhtml (https://playhtml.fun, MIT license,
// by Spencer Chang). main.js calls the functions this file gives back
// and never uses playhtml directly, kind of like how I wrapped jQuery in
// class 11. if I ever swap playhtml for another real-time service,
// this is the only file I'd have to change.
//
// playhtml gives me three shared things:
//   1. element data   -> the leaderboard and portraits (saved on playhtml's server, synced live)
//   2. presence       -> who's on the page, which article they're reading, and their cursors
//   3. events         -> a one-time "someone won!" message sent to everyone online
//
// why I needed a library: syncing live between browsers needs a server and
// a sync protocol. plain JS (fetch, localStorage) can't share live state
// between different people's browsers on its own.
// =================================================================

// I import the playhtml object from the playhtml library (installed with npm).
import { playhtml } from 'playhtml';

// the name of my win event; every player's browser has to use this exact same string.
export const WIN_EVENT_TYPE = 'rabbit-hole-win';
// the most scores I keep on the shared leaderboard, so it can't grow forever.
export const MAX_SCORES = 100;
// the most portraits I keep (each one holds small page pictures); when it's full, the oldest goes first.
export const MAX_PORTRAITS = 12;

// I connect to playhtml and set up the leaderboard, presence, and win event.
// @param {Object} options
// @param {string} options.leaderboardId - id of the element that holds the shared leaderboard
// @param {function(Array<Object>): void} options.onScoresChange - runs with every score whenever the leaderboard changes
// @param {function(Array<Object>): void} options.onPlayersChange - runs with everyone on the page whenever someone joins, leaves, or moves
// @param {function(Object): void} options.onRemoteWin - runs when ANOTHER player wins
// @param {string} options.portraitsId - id of the element that holds everyone's finished-run portraits
// @param {function(Array<Object>): void} options.onPortraitsChange - runs with every saved portrait whenever they change
// @param {function(Array<{id: string, color: string, x: number, y: number}>): void} [options.onCursorsMove]
//   runs when other players' cursors move (positions on this player's screen, where playhtml draws them)
// @param {boolean} [options.cursors] - show everyone's cursors
// @param {HTMLElement} [options.cursorContainer] - element to draw cursors into (defaults to <body>)
// @returns {Promise<Object>} an object of functions main.js can call (see bottom)
// it's async, and its one parameter is an options object that I destructure into separate variables.
export async function initMultiplayer({
  // the id of the leaderboard element.
  leaderboardId,
  // gets called with the scores whenever the leaderboard changes.
  onScoresChange,
  // gets called with everyone on the page whenever someone joins, leaves, or moves to another article.
  onPlayersChange,
  // gets called when another player wins.
  onRemoteWin,
  // the id of the portraits element.
  portraitsId,
  // gets called with every saved run whenever the portraits change.
  onPortraitsChange,
  // gets called with other players' cursor positions (optional).
  onCursorsMove,
  // whether to show everyone's cursors (true by default).
  cursors = true,
  // the element I draw cursors into (optional).
  cursorContainer,
}) {
  // 1. ELEMENT DATA: I register the leaderboard element with playhtml and keep the "handle" it gives back.
  const leaderboard = playhtml.register(leaderboardId, {
    // the starting data, only used the very first time before anyone's saved a score.
    defaultData: { scores: [] },
    // runs now and every time anyone changes the data; ?. and ?? fall back to an empty list if the data's missing.
    update: ({ data }) => onScoresChange(data?.scores ?? []),
  });

  // I register the portraits element the same way: one recorded run per finished game.
  const portraits = playhtml.register(portraitsId, {
    // starts with no runs.
    defaultData: { runs: [] },
    // sends every saved run to main.js whenever anyone adds one.
    update: ({ data }) => onPortraitsChange(data?.runs ?? []),
  });

  // 3. EVENTS: I connect to playhtml's server and wait for it; the event listeners have to go in here.
  await playhtml.init({
    // I turn cursors on, and only add a container option if one was given (spreading false adds nothing).
    cursors: { enabled: cursors, ...(cursorContainer && { container: cursorContainer }) },
    // the events my page listens for.
    events: {
      // playhtml registers each listener under its object KEY (not its `type`), so the key has to be
      // the exact event name; the [square brackets] let me use the constant's value as the key.
      [WIN_EVENT_TYPE]: {
        // the event's name, as it gets sent over the network.
        type: WIN_EVENT_TYPE,
        // runs when any player sends a win event; payload has the details they sent.
        onEvent: payload => {
          // I skip my own announcement (pid = player id) since I already show my own victory message.
          if (payload && payload.pid !== playhtml.people.me.pid) onRemoteWin(payload);
        },
      },
    },
  });

  // 2. PRESENCE: I pull people out of playhtml (it only exists after init() is done).
  const { people } = playhtml;
  // I call onPlayersChange now, then whenever someone joins/leaves, renames, or changes their "article";
  // onChange gives back a function that stops listening, so I save it for later.
  const stopWatchingPlayers = people.onChange('article', everyone => onPlayersChange(everyone));
  // if main.js wants cursor positions (for the faint live trails)...
  const stopWatchingCursors = onCursorsMove
    // ...I listen for cursor moves and pass along a simpler list...
    ? people.onChange('cursor', everyone => onCursorsMove(
      // ...starting with everyone on the page...
      everyone
        // ...keeping only OTHER players who have a cursor position...
        .filter(person => !person.isMe && person.presence?.cursor)
        // ...and turning each one into { id, color, x, y }.
        .map(person => ({ id: person.pid, color: person.color, x: person.presence.cursor.x, y: person.presence.cursor.y })),
    ))
    // otherwise I use a function that does nothing, so stopWatchingCursors() is always safe to call.
    : () => {};

  // I return the functions main.js can use; each one gives back something useful.
  return {
    // @returns {string} the current player's name
    // gives back this player's name, or an empty string if they haven't set one.
    getMyName: () => people.me.name || '',

    // I change the current player's name (everyone sees it).
    // @param {string} name - already validated
    // @returns {string} the saved name
    // arrow function that sets the name.
    setMyName: name => {
      // setting this saves the name and shows it to everyone.
      people.me.name = name;
      // I return the name playhtml actually saved.
      return people.me.name;
    },

    // I tell everyone which article this player is reading.
    // @param {string|null} title - null removes it
    // @returns {string|null}
    // arrow function that shares the current article.
    setCurrentArticle: title => {
      // I set this player's "article" presence value (everyone's "Down the Rabbit Hole Now" list updates).
      people.setMyPresence('article', title);
      // I return the title I shared.
      return title;
    },

    // I add a score to the shared leaderboard.
    // the mutator version of setData merges changes, so if two players finish
    // at the exact same moment they both keep their scores.
    // @param {Object} score - from gameState.toScore()
    // @returns {Object} the score
    // arrow function that saves a score.
    submitScore: score => {
      // I change the shared data through a "draft" that playhtml syncs to everyone.
      leaderboard.setData(draft => {
        // I add the new score to the end of the list.
        draft.scores.push(score);
        // if the list is over the limit now...
        if (draft.scores.length > MAX_SCORES) {
          // ...I start by assuming the first score is the worst...
          let worst = 0;
          // ...then look at each score and remember where the one with the most steps is...
          draft.scores.forEach((s, i) => { if (s.steps > draft.scores[worst].steps) worst = i; });
          // ...and remove just that one.
          draft.scores.splice(worst, 1);
        }
      });
      // I return the score I saved.
      return score;
    },

    // I send a one-time "I won!" message to everyone online right now.
    // events don't get saved, so people who join later won't see it (the leaderboard covers that).
    // @param {Object} details - name, steps, start, target
    // @returns {Object} what was sent
    // arrow function that announces a win.
    announceWin: details => {
      // I copy the details and add this player's id, so their own browser can skip the message.
      const eventPayload = { ...details, pid: people.me.pid };
      // I send the win event to everyone on the page.
      playhtml.dispatchPlayEvent({ type: WIN_EVENT_TYPE, eventPayload });
      // I return what I sent.
      return eventPayload;
    },

    // @returns {string} this player's color (the same color as their cursor)
    // gives back the color playhtml assigned this player.
    getMyColor: () => people.me.color,

    // I share a finished run so everyone can see its portrait.
    // @param {Object} run - from the run builder in main.js (pages packed with portraits.packPage)
    // @returns {Object} the run
    // arrow function that saves a run.
    addPortrait: run => {
      // I change the shared portraits data through a draft.
      portraits.setData(draft => {
        // I add the new run to the end of the list.
        draft.runs.push(run);
        // I figure out how many runs are over the limit (0 or less if none).
        const extra = draft.runs.length - MAX_PORTRAITS;
        // if there are too many, I remove that many from the front (the oldest ones).
        if (extra > 0) draft.runs.splice(0, extra);
      });
      // I return the run I saved.
      return run;
    },

    // I stop listening for player changes. @returns {void}
    // arrow function that turns off both listeners.
    disconnect: () => {
      // I stop listening for player changes.
      stopWatchingPlayers();
      // I stop listening for cursor moves.
      stopWatchingCursors();
    },
  };
}
