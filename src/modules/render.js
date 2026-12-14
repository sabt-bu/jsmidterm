// =================================================================
// render.js - DOM PRESENTATION MODULE
// every function gets the element it should draw into as a parameter
// (it never looks elements up by id itself) and gives that element back.
// nothing in here knows about game state, the network, or playhtml.
// =================================================================

// I update the status text and add a CSS class so it's the right color.
// @param {HTMLElement} el
// @param {string} message
// @param {'info'|'success'|'error'} type
// @returns {HTMLElement}
// type is 'info' if I don't pass one.
export function updateStatus(el, message, type = 'info') {
  // I put the message in as plain text (textContent never runs HTML, so it's safer).
  el.textContent = message;
  // I set the class to status-info, status-success, or status-error (each one has its color in style.css).
  el.className = `status-${type}`;
  // I return the element.
  return el;
}

// I show an article: its title, a "Redirected from" note, and the cleaned-up article content.
// @param {{title: HTMLElement, redirect: HTMLElement, body: HTMLElement}} els
// @param {{title: string, redirectedFrom: string|null, content: DocumentFragment}} article
// @returns {{title: HTMLElement, redirect: HTMLElement, body: HTMLElement}}
// takes the three page parts and the article to show.
export function renderArticle(els, article) {
  // I put the article's title in the big heading.
  els.title.textContent = article.title;
  // if the article came from a redirect, I show "(Redirected from Cats)"; otherwise I empty the note.
  els.redirect.textContent = article.redirectedFrom ? `(Redirected from ${article.redirectedFrom})` : '';
  // I hide the note when there wasn't a redirect (! turns the value into true/false and flips it).
  els.redirect.hidden = !article.redirectedFrom;
  // I take out the old article and put the new cleaned content in its place.
  els.body.replaceChildren(article.content);
  // I return the page parts.
  return els;
}

// I listen for clicks on game links inside the article (one listener for all the links,
// called "event delegation", so it keeps working when the article changes).
// AI ASSISTANCE: replaces the link-button grid I originally built with Claude.
// @param {HTMLElement} container - the article body
// @param {function(string, {x: number, y: number}): void} onSelect - receives the clicked article's title
//   and where the click happened on screen (used to mark clicks in the portraits)
// @returns {function(): void} call it to stop listening
// this sets up the one click listener.
export function onArticleLinkClick(container, onSelect) {
  // the function that runs on every click inside the article.
  const handler = event => {
    // I find the game link that got clicked (closest() still works if the click landed on text inside the link).
    const link = event.target.closest('a[data-title]');
    // I ignore clicks that aren't on a game link, and I let ctrl/cmd/shift-click and middle-click
    // open the real Wikipedia page in a new tab (button 0 = normal left click).
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    // I stop the browser from following the link's address.
    event.preventDefault();
    // I tell main.js which article got clicked and where on screen it happened.
    onSelect(link.dataset.title, { x: event.clientX, y: event.clientY });
  };
  // I attach the handler to the article container (clicks on links "bubble up" to it).
  container.addEventListener('click', handler);
  // I return a function that removes the listener in case I ever need to.
  return () => container.removeEventListener('click', handler);
}

// I mark links to the target so a sharp-eyed player can spot them.
// @param {HTMLElement} container
// @param {string} target
// @returns {Array<HTMLElement>} the marked links
// this marks target links green.
export function markTargetLinks(container, target) {
  // I turn every game link into a real array, then...
  const links = Array.from(container.querySelectorAll('a[data-title]'))
    // ...keep only the ones whose title matches the target (ignoring capitalization).
    .filter(a => a.dataset.title.toLowerCase() === target.toLowerCase());
  // I add the is-target class to each one (style.css makes it green and bold).
  links.forEach(a => a.classList.add('is-target'));
  // I return the links I marked.
  return links;
}

// I show or hide the banner above the article (victory, gave up, dead end).
// @param {HTMLElement} el
// @param {string} message - empty string hides it
// @param {'success'|'info'} [type]
// @returns {HTMLElement}
// type is 'success' by default.
export function renderBanner(el, message, type = 'success') {
  // I put the message in the banner.
  el.textContent = message;
  // I set the classes: banner-success is green, banner-info is orange (style.css).
  el.className = `banner banner-${type}`;
  // I hide the banner when the message is empty.
  el.hidden = !message;
  // I return the element.
  return el;
}

// I add a highlight class to the article links whose titles are in the list,
// and scroll the first one into view.
// @param {HTMLElement} container - the article body
// @param {Array<string>} titles
// @param {'hint-direct'|'hint-gateway'} className
// @returns {Array<HTMLElement>} the links that were highlighted
// Get Hint uses this one.
export function highlightLinks(container, titles, className) {
  // I put the titles I want in a Set for instant lookups.
  const wanted = new Set(titles);
  // I turn every game link into a real array, then...
  const links = Array.from(container.querySelectorAll('a[data-title]'))
    // ...keep only the ones whose title is in that Set.
    .filter(a => wanted.has(a.dataset.title));
  // I add the highlight class (green or gold in style.css) to each one.
  links.forEach(a => a.classList.add(className));
  // I smoothly scroll the first highlighted link to the middle of the screen (away from the sticky game bar);
  // ?. skips this if there aren't any links.
  links[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  // I return the highlighted links.
  return links;
}

// I build a list from an array of strings (I use it for the path history).
// @param {HTMLElement} listEl - an <ol> or <ul>
// @param {Array<string>} items
// @returns {HTMLElement}
// this fills a list.
export function renderList(listEl, items) {
  // I make an off-page container so all the list items get added to the page at once (faster).
  const fragment = document.createDocumentFragment();
  // I go through each text item.
  items.forEach(text => {
    // I make a new <li>.
    const li = document.createElement('li');
    // I put the text in it.
    li.textContent = text;
    // I add it to the fragment.
    fragment.appendChild(li);
  });
  // I clear the old items and add the new ones in one step.
  listEl.replaceChildren(fragment);
  // I return the list element.
  return listEl;
}

// I fill the leaderboard table body with the best scores (fewest steps first).
// @param {HTMLTableSectionElement} tbody
// @param {Array<{id: string, name: string, start: string, steps: number, date: string}>} scores
// @param {number} [limit]
// @returns {HTMLTableSectionElement}
// shows the top 10 by default.
export function renderLeaderboard(tbody, scores, limit = 10) {
  // I copy the array first ([...scores]) so sorting doesn't mess with the original data...
  const top = [...scores]
    // ...sort by fewest steps, and for ties, by earliest date (localeCompare compares text)...
    .sort((a, b) => a.steps - b.steps || a.date.localeCompare(b.date))
    // ...and keep only the first `limit` scores.
    .slice(0, limit);

  // if there aren't any scores yet...
  if (top.length === 0) {
    // ...I make a table row...
    const row = document.createElement('tr');
    // ...with one cell across all 4 columns and a friendly message...
    row.innerHTML = '<td colspan="4" class="empty-row">No wins yet. Be the first!</td>';
    // ...put that row in the table...
    tbody.replaceChildren(row);
    // ...and stop here.
    return tbody;
  }

  // I make an off-page container for the rows.
  const fragment = document.createDocumentFragment();
  // I go through each score along with its position (index starts at 0).
  top.forEach((score, index) => {
    // I make a table row.
    const row = document.createElement('tr');
    // I show the date as a tooltip when you hover over the row.
    row.title = new Date(score.date).toLocaleDateString();
    // the four cell values in order: rank (index + 1), name, route, and steps...
    [
      // rank: 1, 2, 3, ...
      index + 1,
      // the player's name.
      score.name,
      // "Start → Target" (older scores didn't save a target, and they were all Cat).
      `${score.start} → ${score.target || 'Cat'}`,
      // number of steps.
      score.steps,
    // ...then I go through each value...
    ].forEach(value => {
      // ...make a cell...
      const cell = document.createElement('td');
      // ...set its text (textContent means names other players type can't inject HTML)...
      cell.textContent = value;
      // ...and add it to the row.
      row.appendChild(cell);
    });
    // I add the finished row to the fragment.
    fragment.appendChild(row);
  });
  // I swap the old rows for the new ones in one step.
  tbody.replaceChildren(fragment);
  // I return the table body.
  return tbody;
}

// I list everyone on the page and which article they're on.
// @param {HTMLElement} listEl
// @param {Array<{pid: string, name?: string, color: string, isMe: boolean, presence: Object}>} people
// @returns {HTMLElement}
// this is for the "Down the Rabbit Hole Now" list.
export function renderPlayers(listEl, people) {
  // I make an off-page container for the list items.
  const fragment = document.createDocumentFragment();
  // I go through each person on the page.
  people.forEach(person => {
    // I make a list item for this person.
    const li = document.createElement('li');

    // I make a little span for the colored dot.
    const dot = document.createElement('span');
    // I give it the class that makes it a circle (style.css).
    dot.className = 'player-dot';
    // I color it with the person's playhtml color (same as their cursor).
    dot.style.backgroundColor = person.color;

    // I make a bold element for the name.
    const name = document.createElement('strong');
    // I show their name (or "Anonymous"), plus " (you)" if it's this player.
    name.textContent = `${person.name || 'Anonymous'}${person.isMe ? ' (you)' : ''}`;

    // I make a span for where they are.
    const where = document.createElement('span');
    // I give it the gray text class.
    where.className = 'player-article';
    // I show the article they're reading, or "in the lobby" if they haven't started.
    where.textContent = person.presence?.article ? ` reading "${person.presence.article}"` : ' in the lobby';

    // I put the dot, name, and location inside the list item.
    li.append(dot, name, where);
    // I add the list item to the fragment.
    fragment.appendChild(li);
  });
  // I swap the old list for the new one.
  listEl.replaceChildren(fragment);
  // I return the list element.
  return listEl;
}

// I show a temporary pop-up message (for when other players win).
// @param {HTMLElement} container - where toasts stack up
// @param {string} message
// @param {number} [duration] - milliseconds before it disappears
// @returns {HTMLElement} the toast element
// the toast stays up for 5 seconds by default.
export function showToast(container, message, duration = 5000) {
  // I make the pop-up box.
  const toast = document.createElement('div');
  // I give it the toast style (dark box in the corner, style.css).
  toast.className = 'toast';
  // role="status" makes screen readers announce it.
  toast.setAttribute('role', 'status');
  // I put the message in it.
  toast.textContent = message;
  // I add it to the page.
  container.appendChild(toast);
  // after `duration` milliseconds I take it off the page.
  setTimeout(() => toast.remove(), duration);
  // I return the toast element.
  return toast;
}

// I fill a numbered list with one line per click ("Manitoba → Canada").
// @param {HTMLOListElement} listEl
// @param {Array<string>} steps
// @returns {HTMLOListElement}
// private helper (I didn't export it); the end-screen card and the overlay both use it.
function fillStepList(listEl, steps) {
  // I make an off-page container for the items.
  const fragment = document.createDocumentFragment();
  // I go through each step.
  steps.forEach(step => {
    // I make a list item (the <ol> numbers them for me).
    const li = document.createElement('li');
    // I put the step's text in it.
    li.textContent = step;
    // I add it to the fragment.
    fragment.appendChild(li);
  });
  // I swap the old items for the new ones.
  listEl.replaceChildren(fragment);
  // I hide the list if there aren't any steps (like a run that started on the target).
  listEl.hidden = steps.length === 0;
  // I return the list.
  return listEl;
}

// I show ONE big portrait card: the run the player just finished (end screen).
// @param {HTMLElement} container
// @param {{canvas: HTMLCanvasElement, name: string, route: string, detail: string, breakdown: Array<string>, onDownload: function(HTMLButtonElement): void}} item
//   route: e.g. "Kitten → Pizza"; detail: e.g. "4 steps"; breakdown: one line per click
// @returns {HTMLElement}
// this is for the end-screen card.
export function renderPortraitCard(container, item) {
  // I make a <figure> (an image with a caption).
  const card = document.createElement('figure');
  // I give it the card classes (portrait-main makes it big, with a blue frame).
  card.className = 'portrait-card portrait-main';
  // I tell screen readers the canvas is an image...
  item.canvas.setAttribute('role', 'img');
  // ...and describe it in words.
  item.canvas.setAttribute('aria-label', `${item.name}'s run from ${item.route}, ${item.detail}`);

  // I make the caption under the picture.
  const caption = document.createElement('figcaption');
  // I make a bold element for the name.
  const name = document.createElement('strong');
  // I set the name text.
  name.textContent = item.name;
  // I make a span for the route.
  const route = document.createElement('span');
  // I give it the route style.
  route.className = 'portrait-route';
  // I set the text to "from Kitten → Pizza".
  route.textContent = `from ${item.route}`;
  // I make a span for the step count.
  const detail = document.createElement('span');
  // I give it the gray detail style.
  detail.className = 'portrait-detail';
  // I set the text, like "4 steps:" (the colon leads into the list below it).
  detail.textContent = `${item.detail}:`;
  // I make a numbered list for the step-by-step breakdown.
  const steps = document.createElement('ol');
  // I give it the list style.
  steps.className = 'step-list';
  // I fill it with one line per click.
  fillStepList(steps, item.breakdown);
  // I make the Download GIF button.
  const button = document.createElement('button');
  // type="button" so it never submits a form.
  button.type = 'button';
  // I give it the small button style.
  button.className = 'btn btn-small';
  // I set its label.
  button.textContent = 'Download GIF';
  // when it's clicked, I call main.js's download function and pass the button (so it can show "Making GIF...").
  button.addEventListener('click', () => item.onDownload(button));

  // I put the name, route, step count, step list, and button in the caption.
  caption.append(name, route, detail, steps, button);
  // I put the animated canvas and the caption in the card.
  card.append(item.canvas, caption);
  // I replace whatever's in the container with this one card.
  container.replaceChildren(card);
  // I return the container.
  return container;
}

// I fill the sidebar with small animated portraits (no captions). each one is a
// button that opens the big overlay.
// @param {HTMLElement} container
// @param {Array<{canvas: HTMLCanvasElement, label: string}>} items - label is read by screen readers
// @param {function(number): void} onOpen - receives the index of the clicked portrait
// @returns {HTMLElement}
// this is for the sidebar grid.
export function renderPortraitThumbs(container, items, onOpen) {
  // if there aren't any portraits from other players...
  if (items.length === 0) {
    // ...I make a paragraph...
    const empty = document.createElement('p');
    // ...in the gray italic style...
    empty.className = 'empty-row';
    // ...with a message...
    empty.textContent = 'No portraits from other players yet.';
    // ...show it instead of the grid...
    container.replaceChildren(empty);
    // ...and stop here.
    return container;
  }
  // I make an off-page container for the thumbnails.
  const fragment = document.createDocumentFragment();
  // I go through each portrait with its position number.
  items.forEach((item, index) => {
    // I made each thumbnail a button, so it also works with the keyboard (Tab + Enter).
    const button = document.createElement('button');
    // type="button" so it never submits a form.
    button.type = 'button';
    // I give it the thumbnail style.
    button.className = 'thumb';
    // I describe it for screen readers, like "Open Bo's run from Kitten → Cat".
    button.setAttribute('aria-label', `Open ${item.label}`);
    // I put the small animated canvas inside the button.
    button.append(item.canvas);
    // when it's clicked, I tell main.js which portrait to open in the overlay.
    button.addEventListener('click', () => onOpen(index));
    // I add the button to the fragment.
    fragment.appendChild(button);
  });
  // I swap the old thumbnails for the new ones.
  container.replaceChildren(fragment);
  // I return the container.
  return container;
}

// I put one portrait in the overlay, with its caption and position ("2 / 7").
// @param {{stage: HTMLElement, name: HTMLElement, route: HTMLElement, detail: HTMLElement, steps: HTMLOListElement, counter: HTMLElement}} els
// @param {{canvas: HTMLCanvasElement, name: string, route: string, detail: string, breakdown: Array<string>}} item
// @param {{index: number, total: number}} position
// @returns {{stage: HTMLElement}} the overlay parts
// I destructure the third parameter into index and total.
export function renderLightbox(els, item, { index, total }) {
  // I tell screen readers the canvas is an image...
  item.canvas.setAttribute('role', 'img');
  // ...and describe it in words.
  item.canvas.setAttribute('aria-label', `${item.name}'s run from ${item.route}, ${item.detail}`);
  // I swap the old portrait for the new one.
  els.stage.replaceChildren(item.canvas);
  // I show the player's name.
  els.name.textContent = item.name;
  // I show "from Kitten → Pizza".
  els.route.textContent = `from ${item.route}`;
  // I show the step count, like "4 steps:".
  els.detail.textContent = `${item.detail}:`;
  // I fill the step-by-step list.
  fillStepList(els.steps, item.breakdown);
  // I show the position, like "2 / 7" (index starts at 0, so I add 1).
  els.counter.textContent = `${index + 1} / ${total}`;
  // I return the overlay parts.
  return els;
}
