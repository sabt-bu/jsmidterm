// =================================================================
// portraits.js - CANVAS MODULE (Rabbit Hole Portraits)
// I record a player's cursor during a game, then replay the whole run
// as a looping animated "portrait", one page after another:
//   - a snapshot of the real Wikipedia page (or a gray sketch of its layout if there isn't one)
//   - the player's cursor path drawn on top like crayon, in their cursor color
//   - a ring where they clicked the link that took them to the next page
//   - then it loops (I only show an end card if the run has no pages)
//
// nothing gets drawn during the game; the portraits only show up at the end.
// I store coordinates from the top-left corner of the article column,
// so they don't depend on the window size or scroll position.
//
// this file never looks up page elements or globals: whoever calls it passes
// in the elements and values it needs.
// =================================================================

// default portrait width in CSS pixels (tall like a phone screen).
export const PORTRAIT_WIDTH = 240;
// default portrait height in CSS pixels.
export const PORTRAIT_HEIGHT = 320;

// the most cursor points I save per page (keeps the shared data small).
const MAX_POINTS_PER_PAGE = 300;
// the most layout blocks (headings, paragraphs, pictures) I save per page.
const MAX_LAYOUT_BLOCKS = 80;
// I skip cursor points closer together than this many pixels (you wouldn't see them anyway).
const MIN_POINT_GAP = 4;

// pages replay 3 times faster than real life.
const SPEEDUP = 3;
// still moments longer than this (reading, waiting) get cut down to this in the replay (milliseconds).
const MAX_IDLE_MS = 300;
// the shortest time a page plays for.
const MIN_PAGE_MS = 1500;
// the longest time a page plays for.
const MAX_PAGE_MS = 4000;
// how long a finished page (with its click ring) stays before moving on.
const PAGE_PAUSE_MS = 700;
// the last page stays up a little longer before the loop restarts.
const LAST_PAGE_HOLD_MS = 1500;
// only for runs with no pages (started on the target): how long the end card shows.
const END_HOLD_MS = 2500;

// space around the edges of the end card.
const PAD = 12;
// height of the end card's title band.
const HEADER = 54;
// I save page snapshots at 1.25x the portrait size: sharp enough but still small to share.
const SNAPSHOT_SCALE = 1.25;
// extra page I show above and below where the cursor moved (page pixels).
const REGION_MARGIN = 80;
// the tallest slice of a page I keep (page pixels), so snapshots stay small.
const MAX_REGION_HEIGHT = 3000;
// the portrait's "camera" follows where the cursor was over the last 0.6 seconds.
const CAMERA_LAG_MS = 600;
// crayon line thickness in portrait pixels.
const CRAYON_WIDTH = 3.4;
// how many wobbly passes make up one crayon line.
const CRAYON_PASSES = 3;
// how far (in pixels) each pass can wobble off the real path.
const CRAYON_WOBBLE = 0.7;

// off-white "paper" color behind everything.
const PAPER = '#fffdf8';
// almost-black text color (matches style.css).
const INK = '#202122';
// gray text color.
const INK_MUTED = '#72777d';
// gray line color.
const RULE = '#a2a9b1';
// sans-serif font list for drawing text on the canvas.
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
// serif font list (like Wikipedia's headings).
const SERIF = '"Linux Libertine", Georgia, "Times New Roman", serif';

// RECORDING

// I listen for cursor movement and report points relative to the article column.
// I record mouse and pen movement; on touch screens I record taps.
// scrolling also moves the cursor across the page, so I record that too.
// @param {EventTarget} target - usually document
// @param {Object} options
// @param {function(): {x: number, y: number}} options.getOrigin - top-left of the article column, in VIEWPORT pixels
// @param {function([number, number]): void} options.onPoint - receives [x, y] relative to the column
// @param {EventTarget} [options.scrollTarget] - usually window
// @returns {function(): void} call it to stop recording
// I destructure the options object into three variables.
export function startRecorder(target, { getOrigin, onPoint, scrollTarget }) {
  // the cursor's last position on screen (private inside this closure).
  let lastClient = null;
  // the last point I reported, so I can skip tiny movements.
  let lastPoint = null;

  // I turn a screen position into a point relative to the article column and report it.
  const report = (clientX, clientY) => {
    // I ask main.js where the article column's top-left corner is on screen right now.
    const origin = getOrigin();
    // I subtract that corner so the point is measured from the column, rounded to whole pixels.
    const point = [Math.round(clientX - origin.x), Math.round(clientY - origin.y)];
    // if the cursor moved less than MIN_POINT_GAP pixels (Math.hypot = straight-line distance), I skip it.
    if (lastPoint && Math.hypot(point[0] - lastPoint[0], point[1] - lastPoint[1]) < MIN_POINT_GAP) return;
    // I remember this point.
    lastPoint = point;
    // I send it to main.js.
    onPoint(point);
  };

  // runs whenever the mouse or pen moves.
  const onMove = event => {
    // touch "moves" are really scrolling, not cursor movement, so I ignore them here.
    if (event.pointerType === 'touch') return;
    // I remember where the cursor is on screen (I need it when the page scrolls).
    lastClient = [event.clientX, event.clientY];
    // I report the point.
    report(event.clientX, event.clientY);
  };
  // runs whenever a finger, mouse button, or pen presses down.
  const onDown = event => {
    // touch screens don't have a cursor, so I record taps instead.
    if (event.pointerType === 'touch') report(event.clientX, event.clientY);
  };
  // the cursor stays still on screen while the page scrolls under it, so it's actually moving across the page.
  const onScroll = () => {
    // I report the cursor's last screen position again (it's over a different part of the page now).
    if (lastClient) report(lastClient[0], lastClient[1]);
  };

  // I listen for movement; passive: true tells the browser this never blocks scrolling (smoother).
  target.addEventListener('pointermove', onMove, { passive: true });
  // I listen for presses (taps).
  target.addEventListener('pointerdown', onDown, { passive: true });
  // I listen for scrolling, if I got a scroll target (?. skips it otherwise).
  scrollTarget?.addEventListener('scroll', onScroll, { passive: true });
  // I return a function that removes all three listeners.
  return () => {
    // I stop listening for movement.
    target.removeEventListener('pointermove', onMove);
    // I stop listening for presses.
    target.removeEventListener('pointerdown', onDown);
    // I stop listening for scrolling.
    scrollTarget?.removeEventListener('scroll', onScroll);
  };
}

// I measure the page layout so the portrait can sketch it: one block per
// heading, paragraph, list, picture, infobox, or table.
// @param {HTMLElement} container - the article column
// @returns {Array<[number, number, number, number, string]>} [x, y, width, height, kind]
//   kind: 'h' heading, 't' text, 'i' image, 'b' box (infobox / table)
// this measures the page.
export function captureLayout(container) {
  // the article column's position and size on screen.
  const box = container.getBoundingClientRect();
  // this holds one entry per block.
  const blocks = [];
  // I go through every heading, paragraph, list, picture, infobox, and table in the column.
  container.querySelectorAll('h1, h2, h3, p, ul, ol, figure, .thumb, .infobox, table, img').forEach(el => {
    // images only get skipped if they're inside a figure; everything else also gets skipped inside an infobox, table, or list
    // (so a paragraph inside an infobox doesn't get counted twice, but infobox pictures still show).
    const outerSelector = el.tagName === 'IMG' ? 'figure, .thumb' : 'figure, .thumb, .infobox, table, ul, ol';
    // I look for a bigger block around this element (starting from its parent).
    const outer = el.parentElement?.closest(outerSelector);
    // if it's inside a bigger block that's part of the column, I skip it.
    if (outer && container.contains(outer)) return;

    // this element's position and size on screen.
    const rect = el.getBoundingClientRect();
    // I skip tiny or hidden elements.
    if (rect.width < 4 || rect.height < 4) return;
    // I assume it's text ('t') unless one of the checks below says otherwise.
    let kind = 't';
    // H1, H2, or H3 tags are headings.
    if (/^H[1-3]$/.test(el.tagName)) kind = 'h';
    // figures and images are pictures.
    else if (el.matches('figure, .thumb, img')) kind = 'i';
    // infoboxes and tables are boxes.
    else if (el.matches('.infobox, table')) kind = 'b';
    // I add [x, y, width, height, kind], with x/y measured from the column's corner.
    blocks.push([
      // left and top, relative to the column.
      Math.round(rect.left - box.left), Math.round(rect.top - box.top),
      // width, height, and kind.
      Math.round(rect.width), Math.round(rect.height), kind,
    ]);
  });
  return blocks;
}

// SAVING (pure): I turn pages into short strings so the shared data stays small

// I pack one visited page for saving.
// @param {{title: string, points: Array<[number, number, number]>, layout: Array, click: [number, number]|null, snapshot?: string}} page
//   points are [x, y, milliseconds since the page loaded]; snapshot is a JPEG data URL of the page (optional)
// @returns {{title: string, pts: string, lay: string, click: string}}
// I destructure its one parameter (a page object) into its parts.
export function packPage({ title, points, layout, click, snapshot, region }) {
  // how many points to skip between the ones I keep (1 = keep all), so at most MAX_POINTS_PER_PAGE are left.
  const step = Math.ceil(points.length / MAX_POINTS_PER_PAGE);
  // if I need to thin them out, I keep every `step`-th point plus the last one; otherwise I keep them all.
  const kept = step > 1 ? points.filter((_, i) => i % step === 0 || i === points.length - 1) : points;

  // I collect every y position the cursor reached (plus the click's y, if there was a click).
  const ys = kept.map(p => p[1]).concat(click ? [click[1]] : []);
  // the top of the area worth keeping: 500px above the highest point (or 0 if there aren't any points).
  const top = (ys.length ? Math.min(...ys) : 0) - 500;
  // the bottom: 500px below the lowest point.
  const bottom = (ys.length ? Math.max(...ys) : 900) + 500;
  // I only keep layout blocks that overlap that area (long articles have hundreds), up to the limit.
  const nearby = layout.filter(([, y, , h]) => y + h > top && y < bottom).slice(0, MAX_LAYOUT_BLOCKS);

  // I return the page as short strings.
  return {
    // the article's title.
    title,
    // points as "x,y,t x,y,t ..." with time in hundredths of a second (shorter numbers).
    pts: kept.map(([x, y, t]) => `${x},${y},${Math.round(t / 10)}`).join(' '),
    // layout blocks as "x,y,w,h,kind ...".
    lay: nearby.map(block => block.join(',')).join(' '),
    // the click position as "x,y", or empty if there wasn't one.
    click: click ? click.join(',') : '',
    // the page snapshot (a JPEG as text), or empty.
    bg: snapshot || '',
    // the exact slice of the page the snapshot shows, as "x,y,width,height" (only if there's a snapshot).
    rg: snapshot && region ? [region.x, region.y, region.width, region.height].join(',') : '',
  };
}

// I split "1,2,3 4,5,6" into [[1,2,3],[4,5,6]].
// I split on spaces, then each group on commas; an empty string gives an empty array.
const splitGroups = text => (text ? text.split(' ').map(group => group.split(',')) : []);

// I unpack a saved run so I can draw it.
// @param {Object} saved - a run from the shared data
// @returns {Object} the same run with each page's points, layout, and click as numbers
// this undoes packPage for every page of a run.
export function unpackRun(saved) {
  // I return a new object...
  return {
    // ...with everything from the saved run (name, color, steps, ...)...
    ...saved,
    // ...but with its pages unpacked (an empty list if there aren't any).
    pages: (saved.pages || []).map(page => ({
      // the article's title, same as before.
      title: page.title,
      // "x,y,t" strings back into numbers, with time back in milliseconds (×10).
      points: splitGroups(page.pts).map(([x, y, t]) => [Number(x), Number(y), Number(t) * 10]),
      // layout strings back into numbers (the kind letter stays a string).
      layout: splitGroups(page.lay).map(([x, y, w, h, kind]) => [Number(x), Number(y), Number(w), Number(h), kind]),
      // "x,y" back into [x, y], or null if there wasn't a click.
      click: page.click ? page.click.split(',').map(Number) : null,
      // the snapshot image text, or null.
      snapshot: page.bg || null,
      // "x,y,width,height" back into { x, y, width, height } (Object.fromEntries builds an object from [key, value] pairs).
      region: page.rg ? Object.fromEntries(['x', 'y', 'width', 'height'].map((key, i) => [key, Number(page.rg.split(',')[i])])) : null,
    })),
  };
}

// DRAWING HELPERS

// a repeatable "random" number from 0 to 1 for the same inputs, so the crayon
// wobble looks the same every frame instead of flickering.
// I based it on the common fract(sin(x) * 43758.5453) shader hash (public domain).
// private function that turns three numbers into a "random-looking" number.
function noise(i, j, seed) {
  // I mix the inputs with sine and multiply by a big number, so tiny input changes give really different results.
  const s = Math.sin(i * 12.9898 + j * 78.233 + seed * 37.719) * 43758.5453;
  // I keep only the part after the decimal point (always between 0 and 1).
  return s - Math.floor(s);
}

// I turn a string (a run id) into a number seed.
// private function; text defaults to an empty string.
function hashString(text = '') {
  // I start the running total at 0.
  let hash = 0;
  // for each character: I multiply the total by 31, add the character's code, and keep it under 100000.
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 100000;
  // I return the number.
  return hash;
}

// I shorten text with "…" until it fits.
// private function I use for the end card's text.
function fitText(ctx, text, maxWidth) {
  // if the text already fits in the current font, I return it as is.
  if (ctx.measureText(text).width <= maxWidth) return text;
  // I start with the full text.
  let short = text;
  // I chop off one character at a time until the text plus "…" fits.
  while (short.length > 1 && ctx.measureText(`${short}…`).width > maxWidth) short = short.slice(0, -1);
  // I return the shortened text with "…".
  return `${short}…`;
}

// a small square of random specks. when I rub it over the crayon lines, it leaves
// tiny gaps like paper showing through wax.
// @returns {HTMLCanvasElement}
// private function that makes the grain texture.
function makeGrain() {
  // the texture is 96×96 pixels (it repeats like a tile).
  const size = 96;
  // I make a canvas for it (it never goes on the page).
  const grain = document.createElement('canvas');
  // I set its width.
  grain.width = size;
  // I set its height.
  grain.height = size;
  // I grab its 2D drawing tools.
  const ctx = grain.getContext('2d');
  // I make a blank block of pixels (4 numbers per pixel: red, green, blue, alpha).
  const pixels = ctx.createImageData(size, size);
  // I go through every pixel.
  for (let i = 0; i < size * size; i++) {
    // a repeatable "random" number for this pixel's column (i % size) and row (i / size).
    const n = noise(i % size, Math.floor(i / size), 7);
    // about 30% of pixels become specks with some opacity (alpha is every 4th number, + 3); the rest stay clear.
    pixels.data[i * 4 + 3] = n < 0.3 ? 110 + noise(i, 3, 11) * 145 : 0;
  }
  // I put the pixels onto the canvas.
  ctx.putImageData(pixels, 0, 0);
  // I return the finished texture.
  return grain;
}

// I figure out which slice of a page to show: the full width of the article, and
// from just above to just below where the cursor went. if that's taller than
// the portrait, the portrait scrolls down through it while the replay plays.
// @returns {{x: number, y: number, width: number, height: number}} in page pixels
// private function; area is the portrait's drawing area.
function pickRegion(page, area) {
  // every x position: the cursor points plus the left and right edges of each layout block.
  const xs = page.points.map(p => p[0]).concat(page.layout.flatMap(([x, , w]) => [x, x + w]));
  // every y position the cursor reached, plus the click's y.
  const ys = page.points.map(p => p[1]).concat(page.click ? [page.click[1]] : []);
  // the left edge: the column's edge (0), or further left if the cursor went there.
  const minX = Math.min(0, ...xs);
  // the right edge: at least 600px, or further right to fit everything.
  const maxX = Math.max(600, ...xs);
  // the slice's width.
  const width = maxX - minX;

  // how much of the page fits in the portrait at once when the page fills its width.
  const windowHeight = width * (area.h / area.w);
  // I start at the top of the column...
  let top = 0;
  // ...with one portrait's worth of height.
  let height = windowHeight;
  // if the cursor moved at all...
  if (ys.length) {
    // ...the highest point minus a margin...
    const low = Math.min(...ys) - REGION_MARGIN;
    // ...the lowest point plus a margin...
    const high = Math.max(...ys) + REGION_MARGIN;
    // ...I make the slice tall enough for both (but never shorter than one portrait)...
    height = Math.max(windowHeight, high - low);
    // ...and center it on the movement.
    top = (low + high) / 2 - height / 2;
    // for really long scrolls I only keep the first part (so the snapshot stays small enough to share).
    if (height > MAX_REGION_HEIGHT) {
      // I start the slice at the highest point.
      top = low;
      // I cut it down to the max height.
      height = MAX_REGION_HEIGHT;
    }
  }
  // I return the slice, rounded to whole pixels.
  return { x: Math.round(minX), y: Math.round(top), width: Math.round(width), height: Math.round(height) };
}

// I fit a page into the portrait: the page always fills the portrait's width.
// I use the saved snapshot region when there is one, so the trail lines up exactly with it.
// @returns {{scale: number, region: Object, windowHeight: number}}
//   windowHeight: how many page pixels tall the portrait shows at once
// private function.
function fitPage(page, area) {
  // I use the snapshot's saved slice, or figure one out from the points.
  const region = page.region || pickRegion(page, area);
  // how much I shrink the page so its width fills the portrait's width.
  const scale = area.w / region.width;
  // I return the scale, the slice, and how much page height the portrait shows at once.
  return { scale, region, windowHeight: area.h / scale };
}

// the portrait's drawing area: the whole portrait (no title band), so only the page and the cursor show.
// arrow function that returns a rectangle starting at the top-left corner.
const drawingArea = (width, height) => ({ x: 0, y: 0, w: width, h: height });

// I figure out which part of a page a portrait will show, so I can take a snapshot
// of exactly that part before the player leaves the page.
// @param {{points: Array, layout: Array, click: Array|null}} page - recorded so far
// @returns {{region: {x: number, y: number, width: number, height: number}, outputWidth: number, outputHeight: number}}
// main.js calls this right before taking a snapshot.
export function snapshotArea(page) {
  // the default portrait's drawing area.
  const area = drawingArea(PORTRAIT_WIDTH, PORTRAIT_HEIGHT);
  // I figure out the slice from the points (region: null forces a fresh calculation).
  const { region, scale } = fitPage({ ...page, region: null }, area);
  // I return the slice and the snapshot image size.
  return {
    // the slice of the page to capture.
    region,
    // the image width: the portrait's width × 1.25.
    outputWidth: Math.round(area.w * SNAPSHOT_SCALE),
    // the image height: the slice's height shrunk to portrait scale, × 1.25.
    outputHeight: Math.round(region.height * scale * SNAPSHOT_SCALE),
  };
}

// I draw the gray sketch of the page layout.
// private function; view has the scale and a map() function from page to portrait coordinates.
function drawLayout(ctx, page, view) {
  // I pull map and scale out of view.
  const { map, scale } = view;
  // I go through each layout block, destructuring its values.
  page.layout.forEach(([x, y, w, h, kind]) => {
    // where the block's top-left corner lands in the portrait.
    const [left, top] = map(x, y);
    // the block's width in the portrait.
    const width = w * scale;
    // the block's height in the portrait.
    const height = h * scale;
    // pictures...
    if (kind === 'i') {
      // ...are light gray...
      ctx.fillStyle = '#e6e8eb';
      // ...filled rectangles.
      ctx.fillRect(left, top, width, height);
    // boxes (infoboxes and tables)...
    } else if (kind === 'b') {
      // ...get a really light fill...
      ctx.fillStyle = '#f4f5f6';
      // ...filled in...
      ctx.fillRect(left, top, width, height);
      // ...and a gray border...
      ctx.strokeStyle = '#d5d9de';
      // ...1 pixel thick...
      ctx.lineWidth = 1;
      // ...around the edge.
      ctx.strokeRect(left, top, width, height);
    // headings...
    } else if (kind === 'h') {
      // ...are a darker gray...
      ctx.strokeStyle = '#c4c9cf';
      // ...thick line (at least 1.5px)...
      ctx.lineWidth = Math.max(1.5, height * 0.45);
      // ...as a new shape...
      ctx.beginPath();
      // ...from the left, a little below the middle...
      ctx.moveTo(left, top + height * 0.55);
      // ...across 55% of the width...
      ctx.lineTo(left + width * 0.55, top + height * 0.55);
      // ...and drawn.
      ctx.stroke();
    // everything else is text.
    } else {
      // one thin gray line per line of text (lines are about 26 page pixels apart).
      const gap = 26 * scale;
      // really light gray.
      ctx.strokeStyle = '#e0e3e7';
      // line thickness (at least 0.8px).
      ctx.lineWidth = Math.max(0.8, gap * 0.4);
      // I start one shape that holds all the lines.
      ctx.beginPath();
      // I step down the block one text line at a time.
      for (let lineY = top + gap * 0.6; lineY < top + height; lineY += gap) {
        // I check if this is the paragraph's last line.
        const isLast = lineY + gap >= top + height;
        // I move to the left edge at this height.
        ctx.moveTo(left, lineY);
        // I add a line across (the last line is shorter, like real paragraphs).
        ctx.lineTo(left + width * (isLast ? 0.6 : 1), lineY);
      }
      // I draw all the lines at once.
      ctx.stroke();
    }
  });
}

// I draw the cursor path as crayon: a few wobbly passes in the player's color.
// private function.
function drawCrayon(ctx, points, color, view, seed) {
  // nothing to draw without points.
  if (points.length === 0) return;
  // line color = the player's color.
  ctx.strokeStyle = color;
  // fill color = the player's color (for single dots).
  ctx.fillStyle = color;
  // rounded line ends.
  ctx.lineCap = 'round';
  // rounded corners where line segments meet.
  ctx.lineJoin = 'round';
  // with just one point, I draw a dot instead of a line.
  if (points.length === 1) {
    // where the point lands in the portrait.
    const [x, y] = view.map(points[0][0], points[0][1]);
    // I start a new shape.
    ctx.beginPath();
    // a full circle (0 to 2π radians) as wide as the crayon.
    ctx.arc(x, y, CRAYON_WIDTH / 2, 0, Math.PI * 2);
    // I fill it in.
    ctx.fill();
    // done.
    return;
  }
  // I draw the line a few times, each one slightly different, to build up a waxy look.
  for (let pass = 0; pass < CRAYON_PASSES; pass++) {
    // each pass is 55-85% opaque.
    ctx.globalAlpha = 0.55 + noise(pass, 0, seed) * 0.3;
    // each pass is 70-120% of the crayon width.
    ctx.lineWidth = CRAYON_WIDTH * (0.7 + noise(pass, 1, seed) * 0.5);
    // I start a new line shape.
    ctx.beginPath();
    // I go through each point with its position number.
    points.forEach(([px, py], i) => {
      // where the point lands in the portrait.
      const [x, y] = view.map(px, py);
      // a small sideways wobble (between -CRAYON_WOBBLE and +CRAYON_WOBBLE).
      const wobbleX = (noise(i, pass + 2, seed) - 0.5) * 2 * CRAYON_WOBBLE;
      // a small up/down wobble.
      const wobbleY = (noise(i, pass + 5, seed) - 0.5) * 2 * CRAYON_WOBBLE;
      // for the first point I move the pen there without drawing...
      if (i === 0) ctx.moveTo(x + wobbleX, y + wobbleY);
      // ...and every other point adds a line to it.
      else ctx.lineTo(x + wobbleX, y + wobbleY);
    });
    // I draw this pass.
    ctx.stroke();
  }
  // I set opacity back to full.
  ctx.globalAlpha = 1;
}

// I draw the title band at the top of a portrait.
// private function (only the end card uses it now).
function drawHeader(ctx, width, label, title) {
  // gray text.
  ctx.fillStyle = INK_MUTED;
  // small, semi-bold sans-serif font.
  ctx.font = `600 9.5px ${SANS}`;
  // I draw the label in capitals near the top-left.
  ctx.fillText(label.toUpperCase(), PAD, 20);
  // dark text.
  ctx.fillStyle = INK;
  // bigger serif font.
  ctx.font = `19px ${SERIF}`;
  // I draw the title, shortened with "…" if it's too wide.
  ctx.fillText(fitText(ctx, title, width - PAD * 2), PAD, 42);
  // gray line color.
  ctx.strokeStyle = RULE;
  // 1 pixel thick.
  ctx.lineWidth = 1;
  // I start a new shape.
  ctx.beginPath();
  // from the left edge, just under the title...
  ctx.moveTo(PAD, HEADER - 4.5);
  // ...to the right edge.
  ctx.lineTo(width - PAD, HEADER - 4.5);
  // I draw the line.
  ctx.stroke();
}

// where the portrait's view starts (top edge, in page pixels) for this frame:
// centered on where the cursor has been lately, kept inside the page slice.
// @param {{region: Object, windowHeight: number}} view
// @param {Array<[number, number, number]>} shown - points drawn so far
// @returns {number}
// private function; I destructure the first parameter.
function pickCameraTop({ region, windowHeight }, shown) {
  // if the whole slice fits in the portrait, I center it and don't scroll.
  if (region.height <= windowHeight) return region.y - (windowHeight - region.height) / 2;
  // I start by looking at the top of the slice.
  let focusY = region.y;
  // if some points have been drawn...
  if (shown.length) {
    // ...the time of the newest one...
    const latest = shown[shown.length - 1][2];
    // ...the points from the last CAMERA_LAG_MS before it...
    const recent = shown.filter(p => p[2] >= latest - CAMERA_LAG_MS);
    // ...and their average y (reduce adds up all the y values), which smooths out the scrolling.
    focusY = recent.reduce((sum, p) => sum + p[1], 0) / recent.length;
  }
  // I put the focus in the middle of the view.
  const top = focusY - windowHeight / 2;
  // I keep the view inside the slice: not above its top, not below its bottom.
  return Math.min(Math.max(top, region.y), region.y + region.height - windowHeight);
}

// PORTRAITS

// I make an animated portrait for one finished run.
// @param {Object} run - from unpackRun()
// @param {Object} [options]
// @param {number} [options.width]
// @param {number} [options.height]
// @param {number} [options.pixelRatio] - window.devicePixelRatio for sharp drawing (use 1 for GIF export)
// @param {boolean} [options.willReadFrequently] - true when pixels will be read back (GIF export)
// @returns {{canvas: HTMLCanvasElement, duration: number, drawFrame: function(number): void, ready: Promise}}
//   ready resolves once the page snapshots have loaded
// I destructure the options with defaults, and the whole options object defaults to {}.
export function createPortrait(run, {
  // size defaults to 240×320, normal pixel density, and no pixel reading.
  width = PORTRAIT_WIDTH, height = PORTRAIT_HEIGHT, pixelRatio = 1, willReadFrequently = false,
} = {}) {
  // I make the canvas the portrait gets drawn on.
  const canvas = document.createElement('canvas');
  // its real pixel width (more pixels on retina screens so it's sharp).
  canvas.width = Math.round(width * pixelRatio);
  // its real pixel height.
  canvas.height = Math.round(height * pixelRatio);
  // its size on the page in CSS pixels.
  canvas.style.width = `${width}px`;
  // its height on the page.
  canvas.style.height = `${height}px`;
  // I grab its 2D drawing tools (willReadFrequently makes reading pixels back faster for GIFs).
  const ctx = canvas.getContext('2d', { willReadFrequently });

  // I draw the crayon on a separate layer so the grain only rubs out crayon, not the page picture.
  const layer = document.createElement('canvas');
  // same pixel width as the main canvas.
  layer.width = canvas.width;
  // same pixel height.
  layer.height = canvas.height;
  // I grab the layer's drawing tools.
  const layerCtx = layer.getContext('2d');
  // I turn the grain texture into a repeating pattern (like tiling a floor).
  const grain = layerCtx.createPattern(makeGrain(), 'repeat');

  // a number based on the run's id, so the wobble looks the same every time this run plays.
  const seed = hashString(run.id);
  // the drawing area (the whole portrait).
  const area = drawingArea(width, height);

  // I go through each page and load its snapshot picture (if it has one).
  const snapshots = run.pages.map(page => {
    // no snapshot: null (I draw the gray sketch instead).
    if (!page.snapshot) return null;
    // I make an image object (not added to the page).
    const img = new Image();
    // I start loading the snapshot (it's stored as text, so there's no network request).
    img.src = page.snapshot;
    // I return the image.
    return img;
  });
  // a Promise that finishes once every snapshot has loaded (I ignore errors, so it always finishes).
  const ready = Promise.all(snapshots.map(img => (img ? img.decode().catch(() => {}) : null)));

  // I build the timeline: each page gets a time slot, then the loop starts over. there's no end card,
  // except for a run with no pages at all (the player started on the target).
  let clock = 0;
  // I go through each page with its position number.
  const segments = run.pages.map((page, i) => {
    // replay time starts at the first movement, and I shorten long still moments,
    // so the replay is mostly motion instead of waiting.
    let elapsed = 0;
    // I rebuild each point with its new replay time.
    const points = page.points.map(([x, y, t], j) => {
      // for every point after the first, I add the time since the previous point, capped at MAX_IDLE_MS.
      if (j > 0) elapsed += Math.min(MAX_IDLE_MS, t - page.points[j - 1][2]);
      // I return the point with its replay time.
      return [x, y, elapsed];
    });
    // the page's total (shortened) time.
    const realLength = elapsed;
    // how long it plays for: 3× faster, but between MIN_PAGE_MS and MAX_PAGE_MS.
    const playLength = Math.min(MAX_PAGE_MS, Math.max(MIN_PAGE_MS, realLength / SPEEDUP));
    // the pause after it: longer for the last page.
    const pause = i === run.pages.length - 1 ? LAST_PAGE_HOLD_MS : PAGE_PAUSE_MS;
    // everything I need to draw this page, including when it starts and how it fits the portrait.
    const segment = { page, points, start: clock, realLength, playLength, pause, view: fitPage(page, area) };
    // I move the clock forward by this page's slot.
    clock += playLength + pause;
    // I return the segment.
    return segment;
  });
  // the loop's total length (or the end card's length if there aren't any pages).
  const duration = segments.length ? clock : END_HOLD_MS;

  // I draw one page's frame; localTime = milliseconds since this page's slot started.
  function drawPage(segment, index, localTime) {
    // I pull the parts out of the segment.
    const { page, points, view, realLength, playLength } = segment;
    // this page's snapshot picture (or null).
    const snapshot = snapshots[index];
    // how far through the page's playback I am, from 0 to 1.
    const progress = Math.min(1, localTime / playLength);
    // the replay time reached so far.
    const shownUntil = progress * realLength;
    // the points the cursor has reached by now.
    const shown = points.filter(p => p[2] <= shownUntil);

    // I pull the slice, scale, and visible height out of the view.
    const { region, scale, windowHeight } = view;
    // where the "camera" is: following the cursor down the page (the first point if nothing's shown yet).
    const cameraTop = pickCameraTop(view, shown.length ? shown : points.slice(0, 1));
    // a view just for this frame...
    const frameView = {
      // ...with the same scale...
      scale,
      // ...and a function that turns page coordinates into portrait coordinates, shifted by the camera.
      map: (x, y) => [area.x + (x - region.x) * scale, area.y + (y - cameraTop) * scale],
    };

    // I save the drawing settings so I can undo the clipping below later.
    ctx.save();
    // I start a new shape...
    ctx.beginPath();
    // ...the drawing area's rectangle...
    ctx.rect(area.x, area.y, area.w, area.h);
    // ...and only allow drawing inside it from now on.
    ctx.clip();
    // if the page has a snapshot that's done loading...
    if (snapshot && snapshot.complete && snapshot.naturalWidth > 0) {
      // ...I figure out where its top-left corner goes...
      const [left, top] = frameView.map(region.x, region.y);
      // ...draw the real page, full width...
      ctx.drawImage(snapshot, left, top, region.width * scale, region.height * scale);
      // ...pick a see-through paper color...
      ctx.fillStyle = 'rgba(255, 253, 248, 0.25)';
      // ...and cover the page with it, fading it a bit so the crayon stands out.
      ctx.fillRect(left, top, region.width * scale, region.height * scale);
    // otherwise...
    } else {
      // ...I draw the gray layout sketch.
      drawLayout(ctx, page, frameView);
    }

    // I reset the layer's scaling...
    layerCtx.setTransform(1, 0, 0, 1, 0, 0);
    // ...and clear it completely.
    layerCtx.clearRect(0, 0, layer.width, layer.height);
    // I scale the layer for retina screens.
    layerCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    // I draw the crayon trail on the layer.
    drawCrayon(layerCtx, shown, run.color, frameView, seed + index);
    // "destination-out" means the next drawing ERASES instead of paints.
    layerCtx.globalCompositeOperation = 'destination-out';
    // I use the grain pattern...
    layerCtx.fillStyle = grain;
    // ...to rub tiny specks out of the crayon.
    layerCtx.fillRect(0, 0, width, height);
    // I switch back to normal painting.
    layerCtx.globalCompositeOperation = 'source-over';
    // I reset the main canvas's scaling (the layer is already at full pixel size)...
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // ...and put the crayon layer on top of the page picture.
    ctx.drawImage(layer, 0, 0);
    // I turn retina scaling back on.
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    // the newest point drawn (where the cursor is now).
    const last = shown[shown.length - 1];
    // while the page is still playing...
    if (last && progress < 1) {
      // ...I figure out where the cursor is in the portrait...
      const [x, y] = frameView.map(last[0], last[1]);
      // ...fill with the player's color...
      ctx.fillStyle = run.color;
      // ...outline in white...
      ctx.strokeStyle = '#ffffff';
      // ...1.5px thick...
      ctx.lineWidth = 1.5;
      // ...start a new shape...
      ctx.beginPath();
      // ...a circle 4.5px across the middle...
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      // ...filled in...
      ctx.fill();
      // ...and outlined.
      ctx.stroke();
    }
    // once the page is done playing and there was a click...
    if (progress >= 1 && page.click) {
      // ...I figure out where the click was in the portrait...
      const [x, y] = frameView.map(page.click[0], page.click[1]);
      // ...draw a ring in the player's color...
      ctx.strokeStyle = run.color;
      // ...2px thick...
      ctx.lineWidth = 2;
      // ...as a new shape...
      ctx.beginPath();
      // ...a circle with a 7px radius...
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      // ...outlined...
      ctx.stroke();
      // ...plus a small filled dot in the middle...
      ctx.fillStyle = run.color;
      // ...as another new shape...
      ctx.beginPath();
      // ...with a 2.5px radius...
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      // ...filled in.
      ctx.fill();
    }

    // if the slice is taller than the portrait, I draw a thin scrollbar on the right.
    if (region.height > windowHeight + 1) {
      // the scrollbar track starts 6px from the top...
      const trackTop = area.y + 6;
      // ...and is 12px shorter than the portrait.
      const trackHeight = area.h - 12;
      // the handle's length shows how much of the slice is visible (at least 16px).
      const thumbHeight = Math.max(16, trackHeight * (windowHeight / region.height));
      // the handle's position shows how far down the camera is.
      const thumbTop = trackTop + (trackHeight - thumbHeight) * ((cameraTop - region.y) / (region.height - windowHeight));
      // see-through dark gray.
      ctx.fillStyle = 'rgba(32, 33, 34, 0.28)';
      // I start a new shape...
      ctx.beginPath();
      // ...a 3px-wide rounded rectangle near the right edge...
      ctx.roundRect(area.x + area.w - 6, thumbTop, 3, thumbHeight, 1.5);
      // ...filled in.
      ctx.fill();
    }
    // I restore the settings I saved earlier (removes the clipping).
    ctx.restore();
  }

  // I draw the end card (only for runs with no pages).
  function drawEndCard() {
    // I draw the title band: "GAVE UP" or "THE END", and the target's name.
    drawHeader(ctx, width, run.gaveUp ? 'Gave up' : 'The end', run.target);
    // the horizontal middle of the portrait.
    const centerX = width / 2;
    // I center all the text from here on.
    ctx.textAlign = 'center';
    // big font for the emoji.
    ctx.font = `56px ${SANS}`;
    // I draw a cat emoji.
    ctx.fillText('🐈', centerX, HEADER + 92);
    // dark text.
    ctx.fillStyle = INK;
    // serif font.
    ctx.font = `22px ${SERIF}`;
    // "Jumped to the end" for give-ups, otherwise "Reached Cat".
    ctx.fillText(run.gaveUp ? 'Jumped to the end' : `Reached ${run.target}`, centerX, HEADER + 142);
    // gray text.
    ctx.fillStyle = INK_MUTED;
    // small sans-serif font.
    ctx.font = `13px ${SANS}`;
    // "in 1 step" or "in 4 steps".
    ctx.fillText(`in ${run.steps} ${run.steps === 1 ? 'step' : 'steps'}`, centerX, HEADER + 166);
    // "from Kitten", shortened if it's too long.
    ctx.fillText(fitText(ctx, `from ${run.start}`, width - PAD * 2), centerX, HEADER + 186);

    // dark text for the player's name.
    ctx.fillStyle = INK;
    // semi-bold sans-serif font.
    ctx.font = `600 15px ${SANS}`;
    // the name (or "Anonymous"), shortened if it's too long.
    const name = fitText(ctx, run.name || 'Anonymous', width - PAD * 4);
    // where the name goes, near the bottom.
    const nameY = height - 34;
    // I draw the name.
    ctx.fillText(name, centerX, nameY);
    // half the underline's length: half the name's width plus 6px, but never wider than the card.
    const half = Math.min(ctx.measureText(name).width / 2 + 6, width / 2 - PAD);
    // this holds the underline's points.
    const underline = [];
    // 13 points across, a little wavy (Math.sin) so it looks hand-drawn.
    for (let i = 0; i <= 12; i++) underline.push([centerX - half + (i / 12) * half * 2, nameY + 8 + Math.sin(i) * 1.5]);
    // I draw the underline in crayon, in the player's color (map leaves the points where they are).
    drawCrayon(ctx, underline.map(([x, y]) => [x, y, 0]), run.color, { map: (x, y) => [x, y], scale: 1 }, seed);
    // I set text alignment back to normal.
    ctx.textAlign = 'start';
  }

  // I draw the portrait at a moment in its loop. @param {number} time - milliseconds (loops automatically)
  // this is the function I give back to callers; it draws one frame.
  function drawFrame(time) {
    // I wrap the time into the loop's length (the double % also handles negative times).
    const t = ((time % duration) + duration) % duration;
    // I scale for retina screens.
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    // paper color...
    ctx.fillStyle = PAPER;
    // ...fills the whole portrait (erasing the last frame).
    ctx.fillRect(0, 0, width, height);

    // I find which page's time slot `t` falls into (-1 if none).
    const index = segments.findIndex(s => t >= s.start && t < s.start + s.playLength + s.pause);
    // no page slot means it's a run with no pages, so I draw the end card.
    if (index === -1) drawEndCard();
    // otherwise I draw that page at the right moment.
    else drawPage(segments[index], index, t - segments[index].start);
  }

  // I draw the first frame right away so the portrait isn't blank before it starts playing.
  drawFrame(0);
  // I return the canvas, the loop length, the drawing function, and the "snapshots loaded" Promise.
  return { canvas, duration, drawFrame, ready };
}

// I play portraits in a loop (about 30 frames per second).
// @param {Array<{drawFrame: function(number): void}>} portraits
// @returns {function(): void} call it to stop
// this animates a whole list of portraits together.
export function playPortraits(portraits) {
  // the id of the next scheduled frame (I need it to cancel).
  let frameId = null;
  // when the last frame was drawn.
  let lastDraw = 0;
  // when playing started (performance.now() is a precise timer in milliseconds).
  const startTime = performance.now();
  // runs once per screen refresh; the browser passes in the current time.
  const tick = now => {
    // I only draw if at least 33ms have passed (about 30 frames per second, to save effort).
    if (now - lastDraw >= 33) {
      // I remember this draw time.
      lastDraw = now;
      // I draw every portrait at the time since playing started.
      portraits.forEach(p => p.drawFrame(now - startTime));
    }
    // I ask the browser to run tick again on the next screen refresh.
    frameId = requestAnimationFrame(tick);
  };
  // I start the loop.
  frameId = requestAnimationFrame(tick);
  // I return a function that stops the loop by cancelling the next frame.
  return () => cancelAnimationFrame(frameId);
}
