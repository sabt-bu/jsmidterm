// =================================================================
// liveTrails.js - CANVAS MODULE (faint live cursor trails)
// while you play, other players' cursors leave a really faint line that
// fades away after a few seconds, so you can sense where everyone's
// moving without cluttering the page. I don't save any of this.
//
// I store points in PAGE pixels, so a trail scrolls with the page like the
// cursor it follows. the canvas is fixed to the screen, so I shift the
// points by the scroll position when I draw them. this file never looks up
// page elements or globals: I pass in the canvas and the scroll/screen readers.
// =================================================================

// how long (in milliseconds) a bit of trail stays visible before it's completely faded.
const FADE_MS = 4000;
// the most points I keep per player, so memory can't grow forever.
const MAX_POINTS = 150;
// the strongest a trail ever gets (0.22 = 22% opacity, super faint).
const MAX_ALPHA = 0.22;
// line thickness in CSS pixels.
const LINE_WIDTH = 2;

// I set up the live trails layer.
// @param {HTMLCanvasElement} canvas - fixed over the screen, ignoring clicks
// @param {Object} options
// @param {function(): {x: number, y: number}} options.getScroll - current scroll position
// @param {function(): {width: number, height: number, pixelRatio: number}} options.getScreen - screen size
// @returns {{update: function(Array<{id: string, color: string, x: number, y: number}>): void, clear: function(): void}}
// this is a "factory" function: it sets things up and returns functions that remember that setup (a closure).
export function createLiveTrails(canvas, { getScroll, getScreen }) {
  // I grab the canvas's 2D drawing tools.
  const ctx = canvas.getContext('2d');
  // one trail per player id: { color, points: [{ x, y, time }] }; a Map stores key -> value pairs (private to this closure).
  const trails = new Map();
  // the id of the next animation frame I scheduled, or null when there isn't one.
  let frameId = null;

  // I draw every trail; the browser passes in the current time (now) when it calls this.
  function draw(now) {
    // this frame is running now, so nothing's scheduled anymore.
    frameId = null;
    // I ask main.js for the screen size and pixel density (destructuring what it returns).
    const { width, height, pixelRatio } = getScreen();
    // the canvas's real pixel width (2x on retina screens), rounded to a whole number.
    const pixelWidth = Math.round(width * pixelRatio);
    // the canvas's real pixel height.
    const pixelHeight = Math.round(height * pixelRatio);
    // resizing a canvas wipes it, so I only resize when the screen size actually changed.
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      // I set the new pixel width.
      canvas.width = pixelWidth;
      // I set the new pixel height.
      canvas.height = pixelHeight;
    }
    // I ask main.js how far the page is scrolled.
    const scroll = getScroll();
    // I reset any scaling/shifting so the next line clears the whole canvas.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // I erase everything from the last frame.
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // from here I draw in page coordinates: scaled for retina screens, then shifted up/left by the scroll.
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, -scroll.x * pixelRatio, -scroll.y * pixelRatio);
    // I set the line thickness.
    ctx.lineWidth = LINE_WIDTH;
    // I give the line ends rounded caps.
    ctx.lineCap = 'round';

    // I go through every player's trail (a Map's forEach gives the value first, then the key).
    trails.forEach((trail, id) => {
      // I only keep points younger than FADE_MS (the rest have faded out).
      trail.points = trail.points.filter(p => now - p.time < FADE_MS);
      // if nothing's left of this trail...
      if (trail.points.length === 0) {
        // ...I forget it completely...
        trails.delete(id);
        // ...and move on to the next one.
        return;
      }
      // I draw this trail in the player's color.
      ctx.strokeStyle = trail.color;
      // I go through each pair of neighboring points (starting at 1 so there's always a previous point).
      for (let i = 1; i < trail.points.length; i++) {
        // the older point of the pair.
        const from = trail.points[i - 1];
        // the newer point of the pair.
        const to = trail.points[i];
        // opacity shrinks as the segment gets older: full MAX_ALPHA when new, 0 once it's FADE_MS old.
        ctx.globalAlpha = MAX_ALPHA * (1 - (now - to.time) / FADE_MS);
        // I start a new line shape.
        ctx.beginPath();
        // I move the "pen" to the older point without drawing.
        ctx.moveTo(from.x, from.y);
        // I add a straight line to the newer point.
        ctx.lineTo(to.x, to.y);
        // and this actually draws it.
        ctx.stroke();
      }
    });
    // I set opacity back to full for anything drawn after this.
    ctx.globalAlpha = 1;

    // while any trail is still fading, I ask the browser to call draw again next frame (about 60 times a second).
    if (trails.size > 0) frameId = requestAnimationFrame(draw);
  }

  // I ask for a redraw on the next frame, unless one's already scheduled.
  const schedule = () => {
    // I only schedule if nothing's waiting already (so I don't draw twice in one frame).
    if (frameId === null) frameId = requestAnimationFrame(draw);
  };

  // I return the two functions main.js can use; they still reach trails/draw through the closure.
  return {
    // I add the latest cursor positions.
    // @param {Array<{id: string, color: string, x: number, y: number}>} cursors - other players' cursors, in page pixels
    // method shorthand: same thing as update: function (cursors) { ... }.
    update(cursors) {
      // the current time in milliseconds (a precise timer browsers have built in).
      const now = performance.now();
      // I go through each other player's cursor, destructuring its id, color, and position.
      cursors.forEach(({ id, color, x, y }) => {
        // I get this player's trail, or start a new empty one.
        const trail = trails.get(id) || { color, points: [] };
        // I update the color (in case they changed it).
        trail.color = color;
        // the newest point already in the trail (undefined if there aren't any).
        const last = trail.points[trail.points.length - 1];
        // I only add a point if there's no previous one or the cursor actually moved.
        if (!last || last.x !== x || last.y !== y) {
          // I add the new point with the time it came in.
          trail.points.push({ x, y, time: now });
          // if the trail's too long, I drop the oldest point from the front.
          if (trail.points.length > MAX_POINTS) trail.points.shift();
        }
        // I save the trail back into the Map under this player's id.
        trails.set(id, trail);
      });
      // I ask for a redraw.
      schedule();
    },

    // I get rid of every trail right away.
    // this empties everything.
    clear() {
      // I delete every trail from the Map.
      trails.clear();
      // I redraw so the canvas ends up empty.
      schedule();
    },
  };
}
