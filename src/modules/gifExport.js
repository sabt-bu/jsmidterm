// =================================================================
// gifExport.js - EXTERNAL LIBRARY MODULE (gifenc)
// I turn an animated portrait into a real .gif file the player can save.
// I used gifenc by Matt DesLauriers (MIT license, https://github.com/mattdesl/gifenc).
// why I needed a library: browsers can play GIFs but can't make them on
// their own; a GIF needs color reduction and LZW compression, which gifenc does.
// =================================================================

// I import three functions from gifenc: the encoder, the color reducer, and the color mapper.
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

// AI ASSISTANCE: I troubleshot making the animated GIF with Claude.
// I record every frame of a portrait into an animated GIF.
// @param {{canvas: HTMLCanvasElement, duration: number, drawFrame: function(number): void}} portrait
//   create it with pixelRatio: 1 and willReadFrequently: true
// @param {{fps?: number}} [options]
// @returns {Promise<Blob>} the GIF file
// it's async, and frames per second defaults to 15 if I don't pass any options.
export async function portraitToGif(portrait, { fps = 15 } = {}) {
  // I pull the canvas, the loop length, and the drawing function out of the portrait (destructuring).
  const { canvas, duration, drawFrame } = portrait;
  // I wait for the page snapshots to load so they show up in every frame.
  await portrait.ready;
  // I grab the canvas's 2D context so I can read the pixels back.
  const ctx = canvas.getContext('2d');
  // I start a new, empty GIF.
  const gif = GIFEncoder();
  // how long each frame lasts in milliseconds (15 fps -> about 67ms), rounded to a whole number.
  const delay = Math.round(1000 / fps);

  // I count frames so the loop can take a break every few frames.
  let frame = 0;
  // I step through the portrait's whole loop, one frame's worth of time at a time.
  for (let time = 0; time < duration; time += delay) {
    // I draw the portrait the way it looks at this moment.
    drawFrame(time);
    // I read every pixel's color (red, green, blue, alpha) off the canvas.
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    // GIFs only allow 256 colors per frame, so I pick the best 128 colors for this one.
    const palette = quantize(data, 128);
    // I swap each pixel's color for the number of its closest palette color.
    const index = applyPalette(data, palette);
    // I add the frame to the GIF with its palette and how long to show it.
    gif.writeFrame(index, canvas.width, canvas.height, { palette, delay });
    // I count this frame.
    frame += 1;
    // every 8 frames I wait a moment (setTimeout 0) so the browser can catch up and the page doesn't freeze.
    if (frame % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  // I write the end-of-file marker.
  gif.finish();
  // I wrap the GIF's bytes in a Blob (basically a file) labeled as a GIF image.
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

// AI ASSISTANCE: I troubleshot downloading the GIF with Claude.
// I make the browser download a file.
// @param {Blob} blob
// @param {string} filename
// @returns {string} the filename
// this saves a Blob to the player's computer.
export function downloadFile(blob, filename) {
  // I make a temporary web address that points at the Blob in memory.
  const url = URL.createObjectURL(blob);
  // I make a link element (I never actually add it to the page).
  const link = document.createElement('a');
  // I point the link at the Blob's address.
  link.href = url;
  // the download attribute makes clicking it save the file with this name instead of opening it.
  link.download = filename;
  // I click the link from code, which starts the download.
  link.click();
  // after 1 second I free up the memory the temporary address was using.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  // I return the filename so whoever called this knows what got saved.
  return filename;
}
