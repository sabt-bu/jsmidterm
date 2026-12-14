// =================================================================
// pageSnapshot.js - EXTERNAL LIBRARY MODULE (html-to-image)
// I take a small picture of part of the page so a portrait can show the
// real Wikipedia page the player was on behind their crayon trail.
// I used html-to-image by bubkoo (MIT license, https://github.com/bubkoo/html-to-image).
// why I needed a library: browsers can't turn page HTML into an image on
// their own. html-to-image copies the page into an SVG and draws it on a canvas.
// Wikipedia's image servers send "Access-Control-Allow-Origin: *", which is
// what lets me copy their photos into the snapshot.
// =================================================================

// I import the one function I need from html-to-image (installed with npm).
import { toCanvas } from 'html-to-image';

// grabs one rectangle of an element as a small JPEG.
// @param {HTMLElement} element - usually the article column
// @param {{x: number, y: number, width: number, height: number}} region
//   area to capture, in CSS pixels from the element's top-left corner (may stick out past its edges)
// @param {{outputWidth: number, outputHeight: number, quality?: number}} output - final image size in pixels
// @returns {Promise<string>} the image as a data URL ("data:image/jpeg;base64,...")
// it's async, I destructure the third parameter, and JPEG quality defaults to 0.55 (55%).
export async function captureRegion(element, region, { outputWidth, outputHeight, quality = 0.55 }) {
  // I ask the library to draw the element onto a canvas and wait for it to finish.
  const canvas = await toCanvas(element, {
    // the picture's frame is as wide as the region...
    width: region.width,
    // ...and as tall as the region.
    height: region.height,
    // then I shrink the whole picture down to the output width...
    canvasWidth: outputWidth,
    // ...and the output height.
    canvasHeight: outputHeight,
    // I draw at normal size (no extra retina sharpness) to keep the image small.
    pixelRatio: 1,
    // anything see-through gets filled with white.
    backgroundColor: '#ffffff',
    // this CSS only goes on the library's COPY of the element (the real page doesn't change).
    style: {
      // I keep the copy at its real width so the text wraps exactly like the player saw it.
      width: `${element.offsetWidth}px`,
      // I let the copy be as tall as its content.
      height: 'auto',
      // I remove the outer spacing so the positions line up exactly.
      margin: '0',
      // I slide the copy up and left so the region's corner lands at the frame's top-left corner.
      transform: `translate(${-region.x}px, ${-region.y}px)`,
      // this makes that slide start from the top-left corner.
      transformOrigin: 'top left',
    },
    // my page doesn't use web fonts, so I skip looking for them (faster).
    skipFonts: true,
  });
  // I turn the canvas into a JPEG stored as text (a "data URL") at the quality I picked.
  return canvas.toDataURL('image/jpeg', quality);
}
