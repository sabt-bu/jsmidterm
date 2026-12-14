// =================================================================
// main.js - THE ONE MAIN SCRIPT
// this finds the page elements, holds the current game state, and connects
// the modules to each other. the modules never import main.js and never
// reach into its variables: I pass in whatever they need from here.
//
//   wikiApi.js      -> gets data from Wikipedia
//   articleParser.js -> cleans article HTML and turns article links into game links
//   gameState.js    -> pure game rules (steps, path, win check)
//   hints.js        -> pure hint matching
//   render.js       -> draws things on the page
//   validation.js   -> checks the name form
//   multiplayer.js  -> shared leaderboard, presence, win events, and portraits (playhtml)
//   portraits.js    -> records cursor movement and replays each run as an animated <canvas> portrait
//   pageSnapshot.js -> takes a small picture of the page for the portrait background (html-to-image library)
//   gifExport.js    -> saves a portrait as an animated .gif (gifenc library)
//   liveTrails.js   -> really faint, fading trails behind other players' cursors while you play
//
// AI ASSISTANCE DISCLOSURE
// I troubleshot parts of this project with Claude (Anthropic's AI assistant).
// for the midterm:
//   1. setting up the hint flow (provideHint() here + hints.js)
//   2. building the clickable links (originally a grid of buttons; now links inside the article text,
//      see articleParser.js and onArticleLinkClick() in render.js)
// for the final:
//   3. bypassing CORS when calling the Wikipedia API (buildUrl() in wikiApi.js)
//   4. making the animated GIFs and downloading them (portraitToGif() and downloadFile() in gifExport.js)
//   5. splitting the project into ES6 modules, the Vite setup, and the playhtml integration
// I marked each of these spots with "AI ASSISTANCE".
// =================================================================

// I import the stylesheet; Vite bundles and minifies the CSS when it sees this.
import './style.css';
// the four Wikipedia request functions.
import { fetchRandomArticles, fetchArticle, fetchBacklinksToTarget, resolveArticleTitle } from './modules/wikiApi.js';
// the function that cleans article HTML.
import { parseArticleHtml } from './modules/articleParser.js';
// the default target and the game-rule functions.
import { FIXED_TARGET, createGame, visitPage, hasStarted, isAtTarget, isWin, toScore } from './modules/gameState.js';
// the two hint-matching functions.
import { findDirectLink, findGatewayLinks } from './modules/hints.js';
// the drawing functions (one import spread over a few lines).
import {
  // status, article, link clicks, target links, banner, and hint highlights.
  updateStatus, renderArticle, onArticleLinkClick, markTargetLinks, renderBanner, highlightLinks,
  // lists, leaderboard, players, and pop-ups.
  renderList, renderLeaderboard, renderPlayers, showToast,
  // the end-screen card, sidebar thumbnails, and overlay.
  renderPortraitCard, renderPortraitThumbs, renderLightbox,
} from './modules/render.js';
// the two form-checking functions.
import { validatePlayerName, validateTargetInput } from './modules/validation.js';
// the function that connects to playhtml.
import { initMultiplayer } from './modules/multiplayer.js';
// the portrait functions (recording, measuring, packing, and drawing).
import { startRecorder, captureLayout, snapshotArea, packPage, unpackRun, createPortrait, playPortraits } from './modules/portraits.js';
// the page-snapshot function.
import { captureRegion } from './modules/pageSnapshot.js';
// the faint live trails.
import { createLiveTrails } from './modules/liveTrails.js';
// the GIF maker and the download helper.
import { portraitToGif, downloadFile } from './modules/gifExport.js';

// =================================================================
// DOM ELEMENT REFERENCES (the only place I use getElementById)
// =================================================================
// one object holding every element the game uses; I find them all by id once when the page loads.
const els = {
  // the Start New Game button.
  startBtn: document.getElementById('start-btn'),
  // the Get Hint button.
  hintBtn: document.getElementById('hint-btn'),
  // the Give Up button.
  giveUpBtn: document.getElementById('giveup-btn'),
  // where "Racing to Cat" shows the target.
  targetTitle: document.getElementById('target-title'),
  // where the step count shows.
  stepCount: document.getElementById('step-count'),
  // the article's big title heading.
  currentTitle: document.getElementById('current-title'),
  // the "(Redirected from ...)" note.
  redirectNote: document.getElementById('redirect-note'),
  // the container the article goes into.
  articleBody: document.getElementById('article-body'),
  // the victory / gave-up banner.
  banner: document.getElementById('end-banner'),
  // the link to the original Wikipedia article in the credits line.
  sourceLink: document.getElementById('source-link'),
  // the status message under the game bar.
  status: document.getElementById('status-message'),
  // the "Your Path" list.
  trailList: document.getElementById('trail-list'),
  // the player name form.
  nameForm: document.getElementById('name-form'),
  // the name text box.
  nameInput: document.getElementById('player-name'),
  // the target picker form.
  targetForm: document.getElementById('target-form'),
  // the custom target text box.
  customTarget: document.getElementById('custom-target'),
  // where custom target errors show up.
  targetError: document.getElementById('target-error'),
  // where name errors show up.
  nameError: document.getElementById('name-error'),
  // the "Down the Rabbit Hole Now" list.
  playersList: document.getElementById('players-list'),
  // the leaderboard table's body.
  leaderboardBody: document.getElementById('leaderboard-body'),
  // where pop-up messages appear.
  toasts: document.getElementById('toasts'),
  // the layer playhtml draws other players' cursors into.
  cursorLayer: document.getElementById('cursor-layer'),
  // the canvas for the faint live trails.
  liveTrails: document.getElementById('live-trails'),
  // the article column (<main>); querySelector finds the first element that matches a CSS selector.
  main: document.querySelector('main'),
  // the end-screen section.
  portraits: document.getElementById('portraits'),
  // where the end-screen card goes.
  endPortrait: document.getElementById('end-portrait'),
  // the sidebar grid of other players' portraits.
  otherPortraits: document.getElementById('other-portraits'),
  // the overlay (<dialog>).
  lightbox: document.getElementById('portrait-lightbox'),
  // where the overlay's portrait goes.
  lightboxStage: document.getElementById('lightbox-stage'),
  // the overlay's player name.
  lightboxName: document.getElementById('lightbox-name'),
  // the overlay's "from A → B".
  lightboxRoute: document.getElementById('lightbox-route'),
  // the overlay's step count.
  lightboxDetail: document.getElementById('lightbox-detail'),
  // the overlay's step-by-step list.
  lightboxSteps: document.getElementById('lightbox-steps'),
  // the overlay's "2 / 7" counter.
  lightboxCounter: document.getElementById('lightbox-counter'),
  // the overlay's Prev button.
  lightboxPrev: document.getElementById('lightbox-prev'),
  // the overlay's Next button.
  lightboxNext: document.getElementById('lightbox-next'),
  // the overlay's × button.
  lightboxClose: document.getElementById('lightbox-close'),
  // the overlay's Download GIF button.
  lightboxDownload: document.getElementById('lightbox-download'),
};

// =================================================================
// APP STATE (I keep it here and only change it by replacing it with a new object)
// =================================================================
// the current game (target, start, current article, steps, path, gave up), starting empty.
let game = createGame();
// the article links on screen right now (hints use these).
let currentLinks = [];
// true while a page is loading, so double clicks don't do anything.
let isLoading = false;
// the multiplayer functions; I fill this in once playhtml connects (the game works without it).
let multiplayer = null;
// turns true if playhtml couldn't connect.
let multiplayerFailed = false;

// this game's journey: one entry per page visited, with its cursor points.
let journey = [];
// everyone's saved runs (from playhtml).
let savedRuns = [];

// I set up the faint trails behind other players' cursors (drawn live, never saved).
const liveTrails = createLiveTrails(els.liveTrails, {
  // tells the module how far the page is scrolled.
  getScroll: () => ({ x: window.scrollX, y: window.scrollY }),
  // tells the module the screen size...
  getScreen: () => ({
    // ...its width (not counting the scrollbar)...
    width: document.documentElement.clientWidth,
    // ...its height...
    height: document.documentElement.clientHeight,
    // ...and pixel density (2 on retina screens; 1 if the browser doesn't say).
    pixelRatio: window.devicePixelRatio || 1,
  }),
});

// a short helper so I don't have to pass the element every time I update the status.
const status = (message, type) => updateStatus(els.status, message, type);

// "1 step" / "3 steps" @param {number} n
// I add an "s" unless the number is exactly 1.
const stepsText = n => `${n} step${n === 1 ? '' : 's'}`;

// =================================================================
// CORE GAME LOGIC
// =================================================================

// I start a new game: random start article, chosen target.
// @param {string} [target] - exact Wikipedia title of the target
// async function; the target is 'Cat' by default.
async function startNewGame(target = FIXED_TARGET) {
  // I swap the game for a fresh one with this target.
  game = createGame(target);
  // I clear the links I was remembering.
  currentLinks = [];
  // I show the target in the game bar.
  els.targetTitle.textContent = game.target;
  // I reset the step count to 0.
  els.stepCount.textContent = game.steps;
  // I empty the "Your Path" list.
  renderList(els.trailList, []);
  // I hide the banner (an empty message hides it).
  renderBanner(els.banner, '');
  // I start a new, empty journey.
  journey = [];
  // I hide the last game's end-screen card.
  hideEndCard();

  // I show a loading message.
  status(`Fetching a random starting article... Target is "${game.target}"!`, 'info');

  // try/catch: if anything below throws an error, the catch block runs instead of everything crashing.
  try {
    // I get one random title (array destructuring grabs the first item).
    const [randomTitle] = await fetchRandomArticles(1);
    // I load that article and wait for it.
    await navigateToPage(randomTitle);
  // this runs if fetching failed.
  } catch (error) {
    // I log the details in the browser's developer console.
    console.error('API Error during game setup:', error);
    // I show the player a red error message.
    status('Error starting new game. Please try again.', 'error');
  }
}

// I load an article, update the page, and check for a win.
// @param {string} pageTitle
// @param {{countStep?: boolean, gaveUp?: boolean}} [options]
//   countStep: true when the player is leaving a page (clicked a link or gave up)
// async function; options is an empty object by default.
async function navigateToPage(pageTitle, options = {}) {
  // if a page is already loading, I ignore this click.
  if (isLoading) return;
  // I mark that loading has started.
  isLoading = true;
  // I show a loading message.
  status(`Loading "${pageTitle}"...`, 'info');

  // try/catch/finally handles errors and always resets isLoading at the end.
  try {
    // Promise.all runs both at the same time and waits for both: downloading the next article,
    // and (when leaving a page) taking the snapshot of the page being left. I don't replace
    // the page until both are done, so the snapshot shows what the player actually saw.
    const [page] = await Promise.all([
      // the next article.
      fetchArticle(pageTitle),
      // the snapshot, only when leaving a page (null means "nothing to wait for").
      options.countStep ? snapshotCurrentPage() : null,
    ]);
    // I clean the article's HTML and get its list of links.
    const { content, links } = parseArticleHtml(page.html);

    // I only update the game once the page actually loaded, so a failed load doesn't cost a step.
    game = visitPage(game, page.title, options);
    // I remember this page's links for hints.
    currentLinks = links;

    // I show the title, redirect note, and article content ({ ...page, content } adds the cleaned content to the page data).
    renderArticle({ title: els.currentTitle, redirect: els.redirectNote, body: els.articleBody }, { ...page, content });
    // I mark any links to the target in green.
    markTargetLinks(els.articleBody, game.target);
    // I update the "Your Path" list.
    renderList(els.trailList, game.path);
    // I update the step count.
    els.stepCount.textContent = game.steps;
    // I point the credits link at the real Wikipedia article (spaces become underscores, then it gets safely encoded).
    els.sourceLink.href = `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
    // I show the article's name in the credits link.
    els.sourceLink.textContent = `"${page.title}"`;
    // a new article starts at the top, like following a link on Wikipedia.
    window.scrollTo({ top: 0 });

    // if this isn't the target page (I don't count the target as part of the journey)...
    if (!isAtTarget(game)) {
      // ...I start recording this page for the portrait: its title, start time, no points yet, its layout, and no click yet.
      journey.push({ title: page.title, start: performance.now(), points: [], layout: captureLayout(els.main), click: null });
    }

    // I tell the other players which article this player is on (?. skips this if multiplayer isn't connected).
    multiplayer?.setCurrentArticle(page.title);

    // a real win (reached the target without giving up)...
    if (isWin(game)) {
      // ...runs the victory stuff.
      handleWin();
    // reached the target by giving up...
    } else if (isAtTarget(game)) {
      // ...I show how many steps it took...
      status(`You gave up after ${stepsText(game.steps)}.`, 'info');
      // ...show an orange banner...
      renderBanner(els.banner, `You gave up. Here is "${game.target}". Click "Start New Game" to try again.`, 'info');
      // ...and save the run so it gets a portrait.
      finishRun();
    // a page with no links to other articles...
    } else if (links.length === 0) {
      // ...is a dead end.
      status('Dead end! This article has no links to other articles. Use Give Up or start a new game.', 'error');
    // otherwise the game keeps going...
    } else {
      // ...with a reminder of what to do.
      status(`Click any blue link in the article to get closer to "${game.target}".`, 'info');
    }
  // this runs if loading failed.
  } catch (error) {
    // I log the details in the developer console.
    console.error('Navigation Error:', error);
    // I show the error to the player.
    status(`Failed to load page: ${error.message}`, 'error');
  // finally runs whether the load worked or not, so the game never gets stuck.
  } finally {
    // loading is over.
    isLoading = false;
  }
}

// runs when a link in the article gets clicked.
// @param {string} title
// @param {{x: number, y: number}} screenPoint - where the click happened (for the portrait)
// render.js calls this for every game-link click.
function onLinkClick(title, screenPoint) {
  // I ignore clicks before a game has started (like on the instructions).
  if (!hasStarted(game)) return;
  // if the game is over...
  if (isAtTarget(game)) {
    // ...I say so...
    status('This game is over. Click "Start New Game" to play again.', 'info');
    // ...and stop.
    return;
  }
  // the page being played right now (.at(-1) gets the last item of an array).
  const page = journey.at(-1);
  // if there is one and I know where the click happened...
  if (page && screenPoint) {
    // ...I get the article column's position on screen...
    const origin = els.main.getBoundingClientRect();
    // ...and remember the click relative to the column (for the click ring in the portrait).
    page.click = [Math.round(screenPoint.x - origin.left), Math.round(screenPoint.y - origin.top)];
  }
  // I load the clicked article and count it as a step.
  navigateToPage(title, { countStep: true });
}

// I save the score to the shared leaderboard and tell everyone online.
// runs when the player reaches the target.
function handleWin() {
  // I show a green victory message in the game bar, with how to play again.
  status(`Victory! You reached "${game.target}" in ${stepsText(game.steps)}! Click "Start New Game" to play again.`, 'success');
  // I save the run and show its portrait.
  finishRun();

  // if multiplayer isn't connected there's nothing to share, so I stop here.
  if (!multiplayer) return;
  // the player's name, or "Anonymous".
  const name = multiplayer.getMyName() || 'Anonymous';
  // I add the score to the shared leaderboard.
  multiplayer.submitScore(toScore(game, name));
  // I send the "someone won!" pop-up to everyone online.
  multiplayer.announceWin({ name, steps: game.steps, start: game.start, target: game.target });
}

// Smart Hint: I highlight article links that lead straight to the target.
// AI ASSISTANCE: I troubleshot this hint flow with Claude (see hints.js for the steps).
// async function that runs when Get Hint is clicked.
async function provideHint() {
  // if no game is running...
  if (!hasStarted(game)) {
    // ...I say so...
    status('Start a game first to get a hint!', 'error');
    // ...and stop.
    return;
  }

  // 1. I look for a link to the target itself on this page.
  const direct = findDirectLink(currentLinks, game.target);
  // if there is one...
  if (direct) {
    // ...I highlight it in green and scroll to it...
    highlightLinks(els.articleBody, [direct], 'hint-direct');
    // ...tell the player...
    status(`Hint: This article links straight to "${game.target}"! Look for the link highlighted in green.`, 'success');
    // ...and stop (no need to ask Wikipedia).
    return;
  }

  // I show that the hint is searching.
  status(`Searching Wikipedia to see which links lead directly to "${game.target}"...`, 'info');

  // try/catch in case the request fails.
  try {
    // 2. I get every page that links to the target.
    const backlinks = await fetchBacklinksToTarget(game.target);
    // 3. I keep the links on this page that are in that list.
    const gateways = findGatewayLinks(currentLinks, backlinks);

    // if I found any...
    if (gateways.length > 0) {
      // ...I highlight them in gold and scroll to the first one...
      highlightLinks(els.articleBody, gateways, 'hint-gateway');
      // ...and show a "warm" hint with an example.
      status(`Warm Hint: Highlighted ${gateways.length} link(s) in gold (e.g., "${gateways[0]}") that link directly to "${game.target}"!`, 'success');
    // otherwise...
    } else {
      // ...I show a "cold" hint with general advice.
      status(`Cold Hint: None of the links in this article link directly to "${game.target}" in 1 step. Try moving toward broader topics that are more likely to link to it.`, 'info');
    }
  // this runs if the request failed.
  } catch (error) {
    // I log the details.
    console.error('Hint error:', error);
    // I tell the player.
    status('Could not check Wikipedia backlinks for a hint right now.', 'error');
  }
}

// Give Up: I jump straight to the target (it counts as one step, and it's not a leaderboard win).
// async function that runs when Give Up is clicked.
async function giveUpGame() {
  // if no game is running...
  if (!hasStarted(game)) {
    // ...I say so...
    status('Start a game first before giving up!', 'error');
    // ...and stop.
    return;
  }
  // if the player's already on the target...
  if (isAtTarget(game)) {
    // ...I say so...
    status('You are already at the target page!', 'info');
    // ...and stop.
    return;
  }
  // I show that it's jumping to the target.
  status(`Giving up! Auto-navigating directly to "${game.target}"...`, 'info');
  // I load the target, count one step, and mark the game as given up.
  await navigateToPage(game.target, { countStep: true, gaveUp: true });
}

// =================================================================
// TARGET FORM ("Cat" or a custom target, checked before the game starts)
// =================================================================

// I show (or clear) the custom target error, using the browser's form validation too.
// an empty message clears the error.
function showTargetError(message) {
  // I tell the browser's built-in validation whether the box is valid (empty message = valid).
  els.customTarget.setCustomValidity(message);
  // I show the message under the game bar.
  els.targetError.textContent = message;
  // if there's an error, I show the browser's own error bubble next to the box.
  if (message) els.customTarget.reportValidity();
}

// I only turn the custom target box on when "Custom" is picked.
// runs when the Cat / Custom choice changes.
function onTargetModeChange() {
  // I read which radio button is picked (form.elements lets me get inputs by name).
  const custom = els.targetForm.elements.targetMode.value === 'custom';
  // I only enable the text box for "Custom".
  els.customTarget.disabled = !custom;
  // I clear any old error.
  showTargetError('');
  // I put the typing cursor in the box when "Custom" is picked.
  if (custom) els.customTarget.focus();
}

// I start a game toward the chosen target. @param {SubmitEvent} event
// async function that runs when the target form is submitted (Start New Game).
async function onTargetSubmit(event) {
  // I stop the browser's normal form submit, which would reload the page.
  event.preventDefault();
  // if "Cat" is picked...
  if (els.targetForm.elements.targetMode.value !== 'custom') {
    // ...I start right away...
    startNewGame(FIXED_TARGET);
    // ...and stop here.
    return;
  }

  // 1. I check the format first (pure and instant).
  const result = validateTargetInput(els.customTarget.value);
  // if the format's wrong...
  if (!result.valid) {
    // ...I show the error...
    showTargetError(result.error);
    // ...and stop.
    return;
  }

  // 2. I ask Wikipedia if that article exists (async) and get its exact title.
  const startBtn = els.startBtn;
  // I disable the button so it can't get clicked twice while checking.
  startBtn.disabled = true;
  // I show that it's checking.
  status(`Checking Wikipedia for "${result.value}"...`, 'info');
  // try/catch/finally in case the request fails; finally turns the button back on.
  try {
    // I wait for Wikipedia's answer: the exact title, or null.
    const title = await resolveArticleTitle(result.value);
    // if there's no such article...
    if (!title) {
      // ...I clear the "Checking..." message...
      status('', 'info');
      // ...show an error...
      showTargetError(`There's no Wikipedia article called "${result.value}". Check the spelling or try another.`);
      // ...and stop.
      return;
    }
    // the article exists, so I clear any error.
    showTargetError('');
    // I show the real title in the box, like "pizza" becomes "Pizza".
    els.customTarget.value = title;
    // I start the game with that target.
    startNewGame(title);
  // this runs if the request failed.
  } catch (error) {
    // I log the details.
    console.error('Target check failed:', error);
    // I tell the player.
    status('Could not reach Wikipedia to check that target. Please try again.', 'error');
  // this always runs at the end.
  } finally {
    // I turn the button back on.
    startBtn.disabled = false;
  }
}

// =================================================================
// NAME FORM (I validate it before it gets shared with other players)
// =================================================================

// @param {SubmitEvent} event
// runs when the name form is submitted (Save).
function onNameSubmit(event) {
  // I stop the page from reloading.
  event.preventDefault();

  // I check the name.
  const result = validatePlayerName(els.nameInput.value);
  // I hook my rules into the browser's built-in form validation (an empty error = valid).
  els.nameInput.setCustomValidity(result.error);
  // I show the error message (or clear it).
  els.nameError.textContent = result.error;
  // if the name isn't valid...
  if (!result.valid) {
    // ...I show the browser's error bubble...
    els.nameInput.reportValidity();
    // ...and stop.
    return;
  }

  // I put the cleaned-up name back in the box (extra spaces removed).
  els.nameInput.value = result.value;
  // if multiplayer is connected...
  if (multiplayer) {
    // ...I save the name so everyone sees it...
    multiplayer.setMyName(result.value);
    // ...and confirm it.
    status(`Saved! Other players now see you as "${result.value}".`, 'success');
  // otherwise...
  } else {
    // ...I explain that it couldn't be shared.
    status('Multiplayer is offline, so your name could not be shared.', 'error');
  }
}

// I clear the error as soon as the player starts fixing it.
function onNameInput() {
  // I mark the box as valid again.
  els.nameInput.setCustomValidity('');
  // I clear the error message.
  els.nameError.textContent = '';
}

// =================================================================
// PORTRAITS (cursor replays that only show up at the end of a game)
// =================================================================

// the color I use if playhtml hasn't given this player one.
const FALLBACK_COLOR = '#3366cc';
// really long runs only keep their last 10 pages (keeps the shared data small).
const MAX_JOURNEY_PAGES = 10;
// how many of the other players' portraits the sidebar shows.
const OTHERS_SHOWN = 12;
// the size of the end-screen card and the overlay portrait (CSS pixels).
const BIG_PORTRAIT = { width: 300, height: 400 };
// I draw sidebar thumbnails at 40% resolution since they're shown small.
const THUMB_SCALE = 0.4;

// the ids of runs finished in this browser session (I leave them out of "other players").
let myRunIds = new Set();
// a function that stops the end-screen animation (null when nothing's playing).
let stopEndCard = null;
// the other players' runs shown in the sidebar, newest first.
let otherRuns = [];
// which runs the sidebar shows right now, joined into one string (so I can skip pointless rebuilds).
let thumbsKey = '';
// a function that stops the sidebar animations.
let stopThumbs = null;
// which of otherRuns the overlay is showing.
let lightboxIndex = 0;
// that run, unpacked (the overlay's Download button uses it).
let lightboxRun = null;
// a function that stops the overlay animation.
let stopLightbox = null;

// screen pixel density (2 on most retina screens).
// I return the density, or 1 if the browser doesn't say.
const pixelDensity = () => window.devicePixelRatio || 1;

// the caption text for a run: name, "Start → Target", and steps.
// arrow function that returns an object (the parentheses around { } mean "return this object").
const describeRun = run => ({
  // the name, or "Anonymous".
  name: run.name || 'Anonymous',
  // "Kitten → Cat" (older runs didn't save a target, and they were all Cat).
  route: `${run.start} → ${run.target || FIXED_TARGET}`,
  // "4 steps" (I mark a give-up on the last line of the breakdown instead).
  detail: stepsText(run.steps),
  // one line per click, like "Manitoba → Canada" (see stepBreakdown below).
  breakdown: stepBreakdown(run),
});

// I list every click of a run as "From → To", like ["Kitten → Felidae", "Felidae → Cat"].
// @param {Object} run - a saved or unpacked run
// @returns {Array<string>}
// describeRun uses this.
function stepBreakdown(run) {
  // the target (older runs without one were all Cat).
  const target = run.target || FIXED_TARGET;
  // I use the saved path if the run has one; for older runs I rebuild it from their pages' titles plus the target.
  const path = run.path?.length ? run.path : [...(run.pages || []).map(page => page.title), target];
  // I pair each article with the next one (slice(1) skips the first, so i points at the one before).
  return path.slice(1).map((title, i) => {
    // the give-up jump is the last click of a run that gave up.
    const isGiveUp = run.gaveUp && i === path.length - 2;
    // "From → To", with "(gave up)" on the jump.
    return `${path[i]} → ${title}${isGiveUp ? ' (gave up)' : ''}`;
  });
}

// I add a cursor point to the page being played (only while a game is going).
// the point comes in as [x, y] and I destructure it into x and y.
function recordPoint([x, y]) {
  // the page being played right now.
  const page = journey.at(-1);
  // I ignore points if there's no page, a page is loading, or the game is over.
  if (!page || isLoading || isAtTarget(game)) return;
  // I save the point with the time since this page loaded (in whole milliseconds).
  page.points.push([x, y, Math.round(performance.now() - page.start)]);
}

// I take a picture of the part of the current page the portrait will show.
// if it fails (like if an image blocks copying), the portrait falls back to a gray sketch.
// async function I call right before leaving a page.
async function snapshotCurrentPage() {
  // the page being left.
  const page = journey.at(-1);
  // nothing to capture if there's no page.
  if (!page) return;
  // try/catch: a failed snapshot shouldn't stop the game.
  try {
    // I figure out which slice of the page to capture and how big the picture should be.
    const { region, outputWidth, outputHeight } = snapshotArea(page);
    // I take the picture and save it with the page.
    page.snapshot = await captureRegion(els.main, region, { outputWidth, outputHeight });
    // I save the slice too, so the trail lines up exactly with the picture.
    page.region = region;
  // this runs if the snapshot failed.
  } catch (error) {
    // I log a warning (the portrait uses the gray sketch instead).
    console.warn('Page snapshot failed; the portrait will use a sketch instead.', error);
  }
}

// I pack this game's journey into a run, share it, and show it as the end-screen card.
// runs when a game ends (win or give up).
function finishRun() {
  // I build the run object.
  const run = {
    // a random unique id.
    id: crypto.randomUUID(),
    // the player's name, or "Anonymous" (?. skips getMyName if multiplayer isn't connected).
    name: multiplayer?.getMyName() || 'Anonymous',
    // the player's cursor color, or my fallback blue.
    color: multiplayer?.getMyColor() || FALLBACK_COLOR,
    // how many steps it took.
    steps: game.steps,
    // the starting article.
    start: game.start,
    // the target.
    target: game.target,
    // whether they gave up.
    gaveUp: game.gaveUp,
    // when the game ended.
    date: new Date().toISOString(),
    // the last 10 pages, each packed into short strings.
    pages: journey.slice(-MAX_JOURNEY_PAGES).map(packPage),
    // every article visited, in order (just the titles, so it's small), for the step-by-step list.
    path: game.path,
  };
  // I clear the journey for the next game.
  journey = [];
  // I remember that this run belongs to this player (so it stays out of "other players").
  myRunIds.add(run.id);
  // if multiplayer is connected...
  if (multiplayer) {
    // ...I share the run, so everyone else sees it in their sidebar.
    multiplayer.addPortrait(run);
  // otherwise...
  } else {
    // ...I keep it locally (a new array with the run added).
    savedRuns = [...savedRuns, run];
  }
  // I show the run as the big end-screen card.
  showEndCard(run);
}

// end screen: one big card with the run the player just finished.
// takes the saved (packed) run.
function showEndCard(saved) {
  // I stop any previous end-screen animation (?.() only calls it if it exists).
  stopEndCard?.();
  // I unpack the run so I can draw it.
  const run = unpackRun(saved);
  // I make a big portrait at full screen sharpness.
  const portrait = createPortrait(run, { ...BIG_PORTRAIT, pixelRatio: pixelDensity() });
  // I show the end-screen section.
  els.portraits.hidden = false;
  // I put the card on the page...
  renderPortraitCard(els.endPortrait, {
    // ...with the animated canvas...
    canvas: portrait.canvas,
    // ...the caption text (name, route, detail spread in from describeRun)...
    ...describeRun(run),
    // ...and what Download GIF does.
    onDownload: button => downloadPortrait(run, button),
  });
  // I start animating it and keep the stop function.
  stopEndCard = playPortraits([portrait]);
}

// I hide the end-screen card (when a new game starts).
// startNewGame calls this.
function hideEndCard() {
  // I hide the section.
  els.portraits.hidden = true;
  // I stop its animation if one's playing.
  stopEndCard?.();
  // I forget the stop function.
  stopEndCard = null;
}

// sidebar: small animated portraits of other players' runs, newest first.
// runs whenever the shared runs change.
function renderOtherPortraits() {
  // starting from every saved run...
  otherRuns = savedRuns
    // ...I leave out this player's runs from this session...
    .filter(run => !myRunIds.has(run.id))
    // ...sort newest first (comparing the date strings)...
    .sort((a, b) => b.date.localeCompare(a.date))
    // ...and keep the first OTHERS_SHOWN.
    .slice(0, OTHERS_SHOWN);
  // I join the ids into one string, like "id1|id2|id3".
  const key = otherRuns.map(run => run.id).join('|');
  // if it's the same list as before, there's nothing to rebuild.
  if (key === thumbsKey) return;
  // I remember the new list.
  thumbsKey = key;

  // I stop the old thumbnails' animation.
  stopThumbs?.();
  // I unpack every run.
  const runs = otherRuns.map(unpackRun);
  // I make a small, low-res portrait for each one.
  const thumbs = runs.map(run => createPortrait(run, { pixelRatio: pixelDensity() * THUMB_SCALE }));
  // I put the thumbnails in the sidebar...
  renderPortraitThumbs(
    // ...in the sidebar grid...
    els.otherPortraits,
    // ...each with its canvas and a description for screen readers...
    thumbs.map((portrait, i) => {
      // I get the name and route for this run.
      const { name, route } = describeRun(runs[i]);
      // I return the canvas and a label like "Bo's run from Kitten → Cat".
      return { canvas: portrait.canvas, label: `${name}'s run from ${route}` };
    }),
    // ...and openLightbox runs when one gets clicked.
    openLightbox,
  );
  // I start animating all the thumbnails together.
  stopThumbs = playPortraits(thumbs);
}

// I open the overlay on one of the sidebar portraits. @param {number} index
// gets called with the position of the clicked thumbnail.
function openLightbox(index) {
  // I remember which one to show.
  lightboxIndex = index;
  // I draw it in the overlay.
  showLightboxPortrait();
  // showModal() puts the <dialog> on top of the page and keeps keyboard focus inside it (only if it's not already open).
  if (!els.lightbox.open) els.lightbox.showModal();
}

// I draw the overlay's current portrait at full size.
// gets called when the overlay opens or moves to another portrait.
function showLightboxPortrait() {
  // I stop the previous overlay animation.
  stopLightbox?.();
  // I unpack the run to show.
  lightboxRun = unpackRun(otherRuns[lightboxIndex]);
  // I make a big portrait for it.
  const portrait = createPortrait(lightboxRun, { ...BIG_PORTRAIT, pixelRatio: pixelDensity() });
  // I fill the overlay...
  renderLightbox(
    // ...passing in the overlay's parts...
    {
      // ...where the portrait goes...
      stage: els.lightboxStage,
      // ...the name...
      name: els.lightboxName,
      // ...the route...
      route: els.lightboxRoute,
      // ...the step count...
      detail: els.lightboxDetail,
      // ...the step-by-step list...
      steps: els.lightboxSteps,
      // ...and the counter...
      counter: els.lightboxCounter,
    },
    // ...the canvas and caption text...
    { canvas: portrait.canvas, ...describeRun(lightboxRun) },
    // ...and the position for "2 / 7".
    { index: lightboxIndex, total: otherRuns.length },
  );
  // I start animating it.
  stopLightbox = playPortraits([portrait]);
}

// I move to the previous (-1) or next (+1) portrait, wrapping around at the ends.
// direction is -1 (previous) or 1 (next).
function stepLightbox(direction) {
  // nothing to step through if there aren't any portraits.
  if (otherRuns.length === 0) return;
  // I move by direction; adding the length before % wraps -1 around to the last one (% is the remainder).
  lightboxIndex = (lightboxIndex + direction + otherRuns.length) % otherRuns.length;
  // I draw the new one.
  showLightboxPortrait();
}

// runs whenever the overlay closes (× button, Esc key, or clicking outside).
// I clean up after the overlay.
function onLightboxClose() {
  // I stop the animation.
  stopLightbox?.();
  // I forget the stop function.
  stopLightbox = null;
  // I take the portrait out of the overlay.
  els.lightboxStage.replaceChildren();
}

// I hook up the overlay's buttons and keys.
// runs once when the page loads.
function setUpLightbox() {
  // the Prev button goes back one.
  els.lightboxPrev.addEventListener('click', () => stepLightbox(-1));
  // the Next button goes forward one.
  els.lightboxNext.addEventListener('click', () => stepLightbox(1));
  // × button closes the overlay.
  els.lightboxClose.addEventListener('click', () => els.lightbox.close());
  // Download GIF saves the portrait that's showing.
  els.lightboxDownload.addEventListener('click', () => downloadPortrait(lightboxRun, els.lightboxDownload));
  // the <dialog> fires "close" for every way it can close (including the Esc key).
  els.lightbox.addEventListener('close', onLightboxClose);
  // I listen for clicks on the overlay...
  els.lightbox.addEventListener('click', event => {
    // ...and close it if the click landed on the dark area around the card (the <dialog> itself).
    if (event.target === els.lightbox) els.lightbox.close();
  });
  // I listen for key presses while the overlay is open...
  els.lightbox.addEventListener('keydown', event => {
    // ...left arrow goes back...
    if (event.key === 'ArrowLeft') stepLightbox(-1);
    // ...right arrow goes forward.
    if (event.key === 'ArrowRight') stepLightbox(1);
  });
}

// I make a GIF of one portrait and download it.
// async function; button is the Download GIF button that got clicked.
async function downloadPortrait(run, button) {
  // I remember the button's label so I can put it back.
  const label = button.textContent;
  // I disable the button while it's working.
  button.disabled = true;
  // I show progress on the button.
  button.textContent = 'Making GIF...';
  // try/catch/finally: the button always gets restored at the end.
  try {
    // I make a separate copy at normal size, set up for reading pixels back.
    const portrait = createPortrait(run, { pixelRatio: 1, willReadFrequently: true });
    // I record every frame into a GIF file.
    const blob = await portraitToGif(portrait);
    // I make a safe file name from the player's name (lowercase, anything else becomes "-").
    const safeName = (run.name || 'anonymous').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    // I download it, like "rabbit-hole-bo.gif".
    downloadFile(blob, `rabbit-hole-${safeName}.gif`);
  // this runs if making the GIF failed.
  } catch (error) {
    // I log the details.
    console.error('GIF export failed:', error);
    // I tell the player.
    status('Sorry, that GIF could not be made.', 'error');
  // this always runs at the end.
  } finally {
    // I turn the button back on.
    button.disabled = false;
    // I put its label back.
    button.textContent = label;
  }
}

// I start recording the cursor (nothing gets drawn until the game ends).
// runs once when the page loads.
function startPortraits() {
  // I start listening to the whole document...
  startRecorder(document, {
    // ...giving the recorder a way to find the article column's corner on screen...
    getOrigin: () => {
      // ...the column's position right now...
      const rect = els.main.getBoundingClientRect();
      // ...as { x, y }.
      return { x: rect.left, y: rect.top };
    },
    // ...sending every point to recordPoint...
    onPoint: recordPoint,
    // ...and also recording when the window scrolls.
    scrollTarget: window,
  });
}

// =================================================================
// MULTIPLAYER SETUP
// =================================================================

// I connect to playhtml. the single-player game still works if this fails.
// async function that runs once when the page loads.
async function startMultiplayer() {
  // try/catch: if connecting fails, the game still works solo.
  try {
    // I connect and wait, then keep the functions it gives back in `multiplayer`.
    multiplayer = await initMultiplayer({
      // the leaderboard element's id.
      leaderboardId: 'leaderboard',
      // where to draw other players' cursors.
      cursorContainer: els.cursorLayer,
      // the portraits element's id.
      portraitsId: 'portraits',
      // playhtml gives positions on THIS screen; adding the scroll position turns them into
      // page positions, so the trails scroll with the page just like the cursors do.
      onCursorsMove: cursors => liveTrails.update(
        // I copy each cursor ({ ...c }) with x and y shifted by the scroll position.
        cursors.map(c => ({ ...c, x: c.x + window.scrollX, y: c.y + window.scrollY })),
      ),
      // when the shared runs change...
      onPortraitsChange: runs => {
        // ...I save them...
        savedRuns = runs;
        // ...and update the sidebar.
        renderOtherPortraits();
      },
      // when the leaderboard changes, I redraw the table.
      onScoresChange: scores => renderLeaderboard(els.leaderboardBody, scores),
      // when players join, leave, or move, I redraw the players list.
      onPlayersChange: people => renderPlayers(els.playersList, people),
      // when another player wins, I show a pop-up (I destructure the details from the message).
      onRemoteWin: ({ name, steps, start, target }) =>
        // the pop-up text.
        showToast(els.toasts, `🎉 ${name || 'Someone'} reached "${target}" from "${start}" in ${stepsText(steps)}!`),
    });
    // I show the player's saved name in the name box.
    els.nameInput.value = multiplayer.getMyName();
  // this runs if connecting failed.
  } catch (error) {
    // I remember that multiplayer is off.
    multiplayerFailed = true;
    // I log the details.
    console.error('Multiplayer failed to connect:', error);
    // I show a message in the players list.
    renderList(els.playersList, ['Multiplayer is offline. You can still play solo.']);
    // I show "No portraits from other players yet" in the sidebar.
    renderOtherPortraits();
  }
}

// =================================================================
// INITIALIZATION
// module scripts run after the HTML is parsed, so the elements already exist.
// =================================================================
// Start New Game (submitting the target form) runs onTargetSubmit.
els.targetForm.addEventListener('submit', onTargetSubmit);
// I listen for any change inside the target form...
els.targetForm.addEventListener('change', event => {
  // ...and if it was the Cat / Custom choice, I update the text box.
  if (event.target.name === 'targetMode') onTargetModeChange();
});
// typing in the custom target box clears its error.
els.customTarget.addEventListener('input', () => showTargetError(''));
// Get Hint runs provideHint.
els.hintBtn.addEventListener('click', provideHint);
// Give Up runs giveUpGame.
els.giveUpBtn.addEventListener('click', giveUpGame);
// clicking a link in the article runs onLinkClick.
onArticleLinkClick(els.articleBody, onLinkClick);
// saving the name runs onNameSubmit.
els.nameForm.addEventListener('submit', onNameSubmit);
// typing in the name box clears its error.
els.nameInput.addEventListener('input', onNameInput);
// I show the default target ("Cat") in the game bar.
els.targetTitle.textContent = game.target;
// I hook up the overlay's buttons and keys.
setUpLightbox();
// I start recording the cursor.
startPortraits();
// I connect to playhtml.
startMultiplayer();
