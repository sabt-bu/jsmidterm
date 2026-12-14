// =================================================================
// articleParser.js - DATA PARSING MODULE
// I turn the raw article HTML from Wikipedia's parse API into a clean
// piece of page that's safe to show and ready for the game:
//   - I remove scripts, edit links, citation markers, reference lists, and navboxes
//   - I turn every link to another ARTICLE into a game link (data-title="Dog")
//   - I turn every other link (citations, files, outside websites) into plain text,
//     so players can only move by clicking real articles
//   - I fix image addresses so the pictures load
// it takes an HTML string and gives back new DOM nodes. it never touches the page.
// =================================================================

// a Set of Wikipedia "namespaces" whose pages aren't articles (like "File:Cat.jpg" or "Help:IPA");
// I used a Set so checking "is this one of them?" is instant.
const NON_ARTICLE_NAMESPACES = new Set([
  // files, help pages, Wikipedia's own pages, categories, templates, special pages...
  'file', 'image', 'media', 'help', 'wikipedia', 'wp', 'category', 'template', 'special',
  // ...portals, talk pages, user pages, code modules, drafts, and other behind-the-scenes pages...
  'portal', 'talk', 'user', 'user talk', 'module', 'draft', 'mediawiki', 'book', 'timedtext',
  // ...and links to Wikipedia's sister sites (Wiktionary, Commons, Wikiquote, ...).
  'wiktionary', 'wikt', 'commons', 'wikisource', 'wikiquote', 'wikibooks', 'wikinews', 'wikivoyage',
  // ...plus more sister sites and their short names.
  'wikidata', 'd', 'species', 'meta', 'mw', 'foundation', 'outreach', 'w',
]);

// my list of CSS selectors for the parts of an article that don't belong in the game.
const REMOVE_SELECTORS = [
  // scripts, stylesheet links, metadata, and no-JavaScript fallbacks.
  'script', 'link', 'meta', 'noscript',
  // the [edit] links next to headings.
  '.mw-editsection',
  // the little [1] citation markers.
  'sup.reference',
  // the reference lists at the bottom.
  '.mw-references-wrap', '.reflist', '.refbegin',
  // the giant tables of links at the bottom of articles.
  '.navbox', '.navbox-styles', '.vertical-navbox',
  // boxes pointing to other websites and audio versions.
  '.sistersitebox', '.side-box', '.portalbox', '.spoken-wikipedia',
  // a hidden one-line description, empty paragraphs, and map coordinates.
  '.shortdescription', '.mw-empty-elt', '#coordinates',
  // maintenance notices ("This article needs more citations").
  '.metadata', '.ambox', '.noprint.navigation-not-searchable',
  // audio and video players.
  'audio', 'video',
// .join(',') squishes them into one selector string: "script,link,meta,...".
].join(',');

// I read the article title out of a link's address, or return null if it's not an article link.
// "/wiki/Felis_catus#Diet" -> "Felis catus"
// @param {string} href
// @returns {string|null}
// href defaults to an empty string.
export function articleTitleFromHref(href = '') {
  // my regular expression matches "/wiki/Title" (with or without "https://en.wikipedia.org" in front)
  // and captures the title part, stopping at any ? or #.
  const match = href.match(/^(?:https?:)?(?:\/\/en\.wikipedia\.org)?\/wiki\/([^?#]+)/);
  // no match means it's not a Wikipedia article address.
  if (!match) return null;

  // I declare title here and fill it in inside the try block.
  let title;
  // try/catch: if decoding throws an error, the catch block runs instead of everything crashing.
  try {
    // I decode %20-style codes back into characters, then turn underscores into spaces.
    title = decodeURIComponent(match[1]).replace(/_/g, ' ');
  // this only runs if the address was badly encoded.
  } catch {
    // I can't use a badly encoded address, so I don't count it as an article link.
    return null;
  }
  // I find where the first colon is (like in "Help:IPA"); -1 if there isn't one.
  const colon = title.indexOf(':');
  // if the part before the colon is a non-article namespace, it's not an article link.
  if (colon > 0 && NON_ARTICLE_NAMESPACES.has(title.slice(0, colon).toLowerCase())) return null;
  // otherwise it's a real article title.
  return title;
}

// I swap an element for its own children (keeping the text and images, dropping the wrapper).
// private helper, I didn't export it.
function unwrap(el) {
  // I replace the element with everything inside it; ... spreads the child nodes into separate arguments.
  el.replaceWith(...el.childNodes);
}

// I turn "//thumb.wikimedia.org/..." into "https://thumb.wikimedia.org/..." so it loads from any page.
// I find "//" at the start (or after a comma, for srcset lists) and put "https:" in front; $1 keeps what came before.
const fixProtocol = url => url.replace(/(^|,\s*)\/\//g, '$1https://');

// I clean up Wikipedia's article HTML and find every article link in it.
// @param {string} html - the "text" field from the parse API
// @returns {{content: DocumentFragment, links: Array<string>}}
//   content: ready to put on the page; links: each linked article title, once, in reading order
// this does the whole cleanup.
export function parseArticleHtml(html) {
  // DOMParser builds the HTML in a separate, inactive document:
  // nothing runs and no images load until I move it onto the page.
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // the <body> of that separate document holds the article.
  const root = doc.body;

  // I find every unwanted part (using my combined selector) and remove each one.
  root.querySelectorAll(REMOVE_SELECTORS).forEach(el => el.remove());

  // I go through every section heading...
  root.querySelectorAll('.mw-heading').forEach(heading => {
    // ...get its text, trimmed and lowercased...
    const text = heading.textContent.trim().toLowerCase();
    // ...and if it's one of these section names (I already removed their lists above)...
    if (['references', 'notes', 'external links', 'further reading', 'sources', 'citations', 'bibliography'].includes(text)) {
      // ...I remove the leftover empty heading too.
      heading.remove();
    }
  });

  // this holds each article title linked from this page, in reading order.
  const links = [];
  // I remember titles I already added so each one only shows up once.
  const seen = new Set();
  // I go through every link in the article.
  root.querySelectorAll('a').forEach(a => {
    // links with class "new" go to articles that don't exist yet (red links), so they get null;
    // otherwise I read the title from the link's address.
    const title = a.classList.contains('new') ? null : articleTitleFromHref(a.getAttribute('href') || '');
    // links that aren't articles, and links wrapped around a picture (those go to the file page)...
    if (!title || a.querySelector('img')) {
      // ...lose their link but keep their text/picture...
      unwrap(a);
      // ...and I move on to the next link.
      return;
    }
    // I make a brand-new <a> so no leftover attributes or event handlers come along.
    const link = doc.createElement('a');
    // I give it the class that makes game links blue (style.css).
    link.className = 'wiki-link';
    // I store the title in data-title; main.js reads it when the link gets clicked.
    link.dataset.title = title;
    // I use the real Wikipedia address so hovering shows where it goes (main.js stops the normal click).
    link.href = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    // I show the title as a tooltip on hover.
    link.title = title;
    // I move the old link's text (and any formatting inside it) into the new link.
    link.append(...a.childNodes);
    // I put the new link where the old one was.
    a.replaceWith(link);

    // if I haven't added this title yet...
    if (!seen.has(title)) {
      // ...I remember it...
      seen.add(title);
      // ...and add it to the list of links.
      links.push(title);
    }
  });

  // I go through every image in the article.
  root.querySelectorAll('img').forEach(img => {
    // if it has a src address, I fix "//..." to "https://...".
    if (img.getAttribute('src')) img.setAttribute('src', fixProtocol(img.getAttribute('src')));
    // if it has a srcset (sharper versions for retina screens), I fix those addresses too.
    if (img.getAttribute('srcset')) img.setAttribute('srcset', fixProtocol(img.getAttribute('srcset')));
    // I tell the browser to only load the image when it's about to scroll into view.
    img.loading = 'lazy';
  });

  // I go through every element in the article ('*' matches all of them)...
  root.querySelectorAll('*').forEach(el => {
    // ...copy its attributes into an array (spread syntax) and go through each one...
    [...el.attributes].forEach(attr => {
      // ...and remove any inline event handler like onclick="..." just to be extra safe.
      if (attr.name.startsWith('on')) el.removeAttribute(attr.name);
    });
  });

  // I make a DocumentFragment: an off-page container I can drop onto the real page all at once.
  const content = document.createDocumentFragment();
  // I move everything from the separate document's body into the fragment.
  content.append(...root.childNodes);
  // I return the cleaned content and the list of linked titles together (shorthand for { content: content, links: links }).
  return { content, links };
}
