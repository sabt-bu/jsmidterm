// =================================================================
// hints.js - HINT LOGIC MODULE
// AI ASSISTANCE: I troubleshot this hint flow with Claude. here's how it works:
//   step 1 - I check if the target is already one of the links on screen,
//   step 2 - if it's not, I fetch every page that links TO the target (backlinks),
//   step 3 - I highlight any on-screen links that show up in that backlinks list.
// the fetching happens in wikiApi.js and the highlighting in render.js,
// so this file only does the pure "which links match?" part.
// =================================================================

// I compare two titles without caring about capitalization (I kept it here so this file doesn't import anything).
const sameTitle = (a, b) => a.toLowerCase() === b.toLowerCase();

// gives back the on-screen link that IS the target, or undefined.
// @param {Array<string>} links
// @param {string} target
// @returns {string|undefined}
// I use .find() to grab the first link that matches the target (undefined if none do).
export const findDirectLink = (links, target) => links.find(link => sameTitle(link, target));

// gives back the on-screen links that are also in the target's backlinks list
// (so clicking one puts the player one step away from the target).
// @param {Array<string>} links
// @param {Array<string>} backlinks
// @returns {Array<string>}
// this takes the links on screen and the pages that link to the target.
export function findGatewayLinks(links, backlinks) {
  // I lowercase every backlink and put them in a Set, so each lookup is instant instead of going through all 500.
  const gatewaySet = new Set(backlinks.map(title => title.toLowerCase()));
  // I use .filter() to keep only the on-screen links that are also in that Set.
  return links.filter(link => gatewaySet.has(link.toLowerCase()));
}
