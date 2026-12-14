// =================================================================
// wikiApi.js - DATA MODULE (send / receive)
// every request I make to the Wikipedia API lives here. each function takes
// everything it needs as parameters and gives back a Promise of plain data,
// so this file never touches the DOM or any global game state.
// =================================================================

// the address of Wikipedia's API; I export it so other files (or tests) can reuse or swap it.
export const WIKI_API_URL = 'https://en.wikipedia.org/w/api.php';

// I build a full Wikipedia API URL from a params object (pure function).
// AI ASSISTANCE: I troubleshot a CORS error with Claude. adding origin=* to every
// API URL tells Wikipedia to send back the header that lets the browser accept
// the response. I put that fix in this one place instead of in every URL.
// @param {Object} params - query string parameters
// @param {string} [apiUrl] - API endpoint
// @returns {string}
// takes the request's settings and (optionally) the API address.
export function buildUrl(params, apiUrl = WIKI_API_URL) {
  // URLSearchParams turns an object into "key=value&key=value" text and safely encodes spaces, &, accents, etc.;
  // I always include format=json and origin=* (the CORS fix), then ...params adds this request's settings.
  const query = new URLSearchParams({ format: 'json', origin: '*', ...params });
  // I join the address and the settings with a "?" to get the full URL.
  return `${apiUrl}?${query.toString()}`;
}

// I fetch a URL and parse the JSON, and throw a readable error if the status is bad.
// @param {string} url
// @param {string} label - used in the error message
// @returns {Promise<Object>}
// async lets me use await in here; I didn't export it, so only this file uses it.
async function getJson(url, label) {
  // I send the request and wait (await) for the response.
  const response = await fetch(url);
  // if the status isn't OK (not 200-299), I stop here with an error that includes the status number.
  if (!response.ok) throw new Error(`${label} (Status ${response.status})`);
  // I read the response and turn the JSON text into a JavaScript object (this is a Promise too).
  return response.json();
}

// I fetch random Wikipedia article titles.
// @param {number} count
// @param {string} [apiUrl]
// @returns {Promise<Array<string>>}
// asks for however many random articles I want.
export async function fetchRandomArticles(count, apiUrl = WIKI_API_URL) {
  // my URL: list=random, real articles only (rnnamespace=0), and how many (rnlimit).
  const url = buildUrl({ action: 'query', list: 'random', rnnamespace: 0, rnlimit: count }, apiUrl);
  // I send the request and wait for the parsed JSON.
  const data = await getJson(url, 'Wikipedia API error');
  // I use .map() to turn the list of article objects into just their titles.
  return data.query.random.map(item => item.title);
}

// I fetch a whole article as rendered HTML (paragraphs, infobox, pictures, links).
// it follows redirects, so "Cats" loads the "Cat" article.
// @param {string} title
// @param {string} [apiUrl]
// @returns {Promise<{title: string, html: string, redirectedFrom: string|null}>}
// downloads one whole article.
export async function fetchArticle(title, apiUrl = WIKI_API_URL) {
  // I build the URL from an object of settings (one per line below).
  const url = buildUrl({
    // "parse" asks Wikipedia for the article already turned into HTML.
    action: 'parse',
    // which article I want.
    page: title,
    // only the article's HTML text (not its categories, image list, etc.).
    prop: 'text',
    // follows redirects, so "Cats" gives back the "Cat" article.
    redirects: 1,
    // the newer, simpler response format (the text comes back as a plain string).
    formatversion: 2,
    // I leave out the [edit] links next to headings.
    disableeditsection: 1,
    // I leave out the table of contents.
    disabletoc: 1,
    // I leave out Wikipedia's hidden debug comments.
    disablelimitreport: 1,
  }, apiUrl);
  // I send the request and wait for the parsed JSON.
  const data = await getJson(url, 'Failed to fetch article');

  // the parse API reports a missing page as an error object (not an HTTP error), so I turn it into a thrown error;
  // the ternary picks my friendlier message for "missingtitle" and Wikipedia's own message for anything else.
  if (data.error) throw new Error(data.error.code === 'missingtitle' ? 'Wikipedia page not found.' : data.error.info);

  // I return just the three things the game needs, as a new object.
  return {
    // the article's real title (after any redirect).
    title: data.parse.title,
    // the article's HTML as one long string.
    html: data.parse.text,
    // the name the player clicked if it was a redirect; ?. stops safely if something's missing, ?? falls back to null.
    redirectedFrom: data.parse.redirects?.[0]?.from ?? null,
  };
}

// I check that an article exists and get its exact title, following redirects
// and fixing capitalization ("pizza" -> "Pizza", "Cats" -> "Cat").
// @param {string} title
// @param {string} [apiUrl]
// @returns {Promise<string|null>} the real title, or null if there's no such article
// I use this to check a custom target before the game starts.
export async function resolveArticleTitle(title, apiUrl = WIKI_API_URL) {
  // I build a small "query" request for that title, following redirects.
  const url = buildUrl({ action: 'query', titles: title, redirects: 1, formatversion: 2 }, apiUrl);
  // I send the request and wait for the parsed JSON.
  const data = await getJson(url, 'Could not check that article');
  // I grab the first (only) page in the answer; ?. avoids an error if query or pages is missing.
  const page = data.query?.pages?.[0];
  // missing pages, invalid titles, and non-article pages don't count (ns 0 = real articles; "Help:..." isn't one).
  if (!page || page.missing || page.invalid || page.ns !== 0) return null;
  // I return the article's exact title, like "Pizza" for "pizza".
  return page.title;
}

// I fetch the pages that link directly TO the target (its "backlinks").
// AI ASSISTANCE: part of the hint flow I set up with Claude.
// @param {string} target
// @param {string} [apiUrl]
// @returns {Promise<Array<string>>}
// Get Hint uses this one.
export async function fetchBacklinksToTarget(target, apiUrl = WIKI_API_URL) {
  // my URL: list=backlinks for the target, real articles only, up to 500 of them.
  const url = buildUrl({ action: 'query', list: 'backlinks', bltitle: target, blnamespace: 0, bllimit: 500 }, apiUrl);
  // I send the request and wait for the parsed JSON.
  const data = await getJson(url, 'Backlinks API error');
  // I use an empty array if there aren't any backlinks, then .map() keeps just the titles.
  return (data.query?.backlinks || []).map(item => item.title);
}
