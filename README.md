# Wikipedia Rabbit Hole (multiplayer)

Get from a random Wikipedia article to **Cat** by clicking only the links on each page.
Everyone who has the page open plays together: you can see who's online and which article
they're reading, their cursors, a live pop-up when someone wins, and a shared leaderboard.
When a game ends, a gallery of animated portraits replays each player's cursor across every page
of their run, and any portrait can be downloaded as a GIF.

## Run it

```bash
npm install       # install Vite and playhtml
npm run dev       # local dev server with hot reload
npm run build     # minified production files in /dist
npm run preview   # serve the /dist build locally
```

To see the multiplayer features, open the page in **two different browsers** (or one normal
window and one private window). Two tabs in the same browser count as the same player.

## Structure

```
index.html              page markup (HTML5 form, data grid table, live regions)
src/
  main.js               the one main script: holds state and connects the modules
  style.css             all styles (bundled by Vite)
  modules/
    wikiApi.js          async fetches to the Wikipedia API, returns plain data
    articleParser.js    cleans article HTML; turns article links into game links
    portraits.js        records cursor movement; replays each finished run as an animated <canvas> portrait
    pageSnapshot.js     takes a small picture of each page for the portrait background (html-to-image library)
    gifExport.js        saves a portrait as an animated .gif (gifenc library)
    liveTrails.js       very faint, fading trails behind other players' cursors while you play
    gameState.js        pure game rules: each function returns a new state object
    hints.js            pure "which links lead to the target?" matching
    render.js           DOM rendering; each function draws into the element it is given
    validation.js       pure name-form validation
    multiplayer.js      wraps the playhtml library (leaderboard, presence, win event, portraits)
```

Modules don't import each other or use globals. `main.js` passes each one what it needs.

## Data sources
- **Wikipedia Action API** (`en.wikipedia.org/w/api.php`): random articles, page links, backlinks.
- **playhtml** ([playhtml.fun](https://playhtml.fun), MIT license): real-time shared data,
  presence and events. Used because syncing live state between different people's browsers
  needs a server, which plain JS can't provide on its own.

## Credits
- Article text and images come from Wikipedia under CC BY-SA 4.0. Each article is credited and linked below its text.
- playhtml by Spencer Chang, MIT license.
- gifenc by Matt DesLauriers, MIT license (GIF encoding, which browsers can't do natively).
- html-to-image by bubkoo, MIT license (turning page HTML into an image, which browsers can't do natively).
- AI assistance (Claude) is disclosed at the top of `src/main.js` and marked inline with `AI ASSISTANCE`.
