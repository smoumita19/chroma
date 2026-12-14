# Architecture

## Overview

```text
popup / settings / studio ─writes─▶ chrome.storage.local ──change events──▶ content script
        │                                                                      │
        ├─ asks Chrome for site access                                         ▼
        └─ "ensure tab" message ──▶ service worker ──injects──▶          ThemeEngine
```

Storage is the single source of truth. Content scripts read it directly, so theme changes do not depend on the service worker being awake.

## What is used for what

### Technologies

| Used | For |
|---|---|
| Manifest V3 (`public/manifest.json`) | Tells Chrome what the extension contains and which permissions it needs |
| TypeScript | All source code; catches mistakes before the code runs |
| React | The popup, settings page and Theme Studio. Not used inside web pages |
| Plain DOM code | Everything that runs inside web pages (engine, element editor), to stay small |
| CSS variables | The colours of CHROMA's own windows |
| Constructed stylesheets and cascade layers | Applying colours to websites without touching their files |
| Vite | Turns the source into the `dist` folder Chrome loads |
| Instrument Sans (bundled font) | Text in CHROMA's windows; nothing is downloaded at run time |
| Vitest | Fast tests of logic, without a browser |
| Playwright | Tests in a real browser with the extension loaded |
| axe | Automated accessibility checks, in tests only |

React and the font are the only libraries shipped to users. Colour conversion, contrast and theming are CHROMA's own code.

### Chrome and browser features

| Used | For |
|---|---|
| `chrome.storage.local` | Saving themes, site choices, schedule and element edits on the device |
| `chrome.scripting` | Running CHROMA on allowed sites, and loading the element editor on demand |
| `chrome.permissions` | Asking for access to one site or all sites |
| `chrome.tabs` | Finding the current tab and opening the Theme Studio |
| `chrome.runtime` | Messages between the popup, the editor and the service worker |
| `chrome.dom` | Reading closed shadow roots, which some sites use for their components |
| `MutationObserver` | Noticing content that a page adds or changes later |
| `matchMedia` | Following the system's light or dark appearance |
| `navigator.locks` | Stopping two windows from overwriting each other's settings |

### Files Chrome loads (`dist`)

| File | Runs | Purpose |
|---|---|---|
| `content.js` | In every allowed page | Recolours the page |
| `editor.js` | In one tab, only after **Edit elements** | Element editor |
| `background.js` | In the service worker, only when needed | Registers and injects scripts, saves element edits |
| `popup.html` | When the toolbar icon is clicked | Quick controls |
| `options.html` | In its own tab | Settings |
| `studio.html` | In its own tab | Theme Studio |

### Project layout

| Path | Contents |
|---|---|
| `src/` | Source code, listed below |
| `popup.html`, `options.html`, `studio.html` | Entry pages of CHROMA's windows. Vite builds each into `dist` |
| `public/` | Copied to `dist` unchanged: manifest, icons and third-party notices |
| `scripts/` | Renders the icons from the logo |
| `tests/unit`, `tests/integration` | Vitest: logic, and the service worker with a simulated Chrome |
| `tests/e2e`, `tests/live` | Playwright: local pages, and real websites |
| `tests/fixtures` | The local pages |
| `docs/` | Architecture, testing, and security |
| `vite.config.ts`, `playwright.config.ts`, `tsconfig.json` | Build, browser test and TypeScript settings |

### Source files

| File | Responsibility |
|---|---|
| **`src/engine`** | **Recolouring. Knows nothing about settings or storage** |
| `themeEngine.ts` | Runs the engine: queues work, splits it into short slices, starts and stops |
| `domWalker.ts` | Visits elements in order, including shadow roots |
| `elementClassifier.ts` | Decides what an element is: button, card, sidebar, link and so on |
| `elementPainter.ts` | Reads original colours and marks elements |
| `tokens.ts` | Describes each distinct colour use once, so equal elements share a rule |
| `colorMapper.ts` | Decides which theme colour replaces an original colour |
| `contrastEngine.ts` | Measures contrast and corrects unreadable text |
| `styleManager.ts` | Writes the theme stylesheet |
| `elementEdits.ts` | Writes the stylesheet for elements the user edited |
| `mutationHandler.ts` | Reports page changes that may affect colours |
| **`src/content`** | **Decides what applies to this page** |
| `index.ts` | Reads settings, then starts, updates or stops the engine |
| `firstPaint.ts` | Holds the first frame back so the original colours do not flash |
| `scheduleClock.ts` | Switches between day and night while a page is open |
| **`src/editor`** | **Element editor** |
| `Editor.ts` | Picking, the panel, keyboard control |
| `selectors.ts` | Finds a lasting way to recognise an element on the next visit |
| `history.ts` | Edits in progress, undo and reset |
| `measure.ts`, `styles.ts` | Current colours of an element; look of the panel |
| **`src/background`** | **Service worker** |
| `index.ts` | Reacts to installation, permission changes and messages |
| `contentScripts.ts` | Registers and injects `content.js` and `editor.js` |
| **`src/storage`** | **Saved data, checked on every read** |
| `settings.ts` | Loading, saving and every change to settings |
| `schedule.ts`, `edits.ts` | Day and night logic; checks for element edits |
| **`src/themes`** | **Palettes** |
| `builtin.ts` | The nine built-in palettes |
| `customThemes.ts` | Custom themes: checks, names, import and export |
| `readability.ts` | Readability warnings and suggestions |
| **Interface** | |
| `src/popup`, `src/options`, `src/studio` | One folder per window |
| `src/components`, `src/hooks`, `src/styles` | Parts shared by those windows |
| `src/messaging`, `src/types`, `src/utils` | Message formats, data types, colour and address helpers |

## Engine

The engine separates *what the page looked like* from *what it should look like*.

1. **Walk** (`domWalker`): visit elements parents first, including shadow roots, in time slices.
2. **Measure** (`elementPainter`): read computed styles and work out the original colours.
3. **Classify** (`elementClassifier`): button, card, sidebar, input, overlay, link, code and so on.
4. **Tokenise** (`tokens`): describe each result as a shared token, e.g. "white card" or "grey text on that card". A large page typically needs tens to hundreds.
5. **Mark**: add one empty attribute per token, such as `data-cr-s4`.
6. **Style** (`styleManager`): one constructed stylesheet gives each token its themed colour, using `colorMapper` and `contrastEngine`.

Consequences:

- Switching themes rewrites one stylesheet. The page is not scanned again.
- Restoring removes that stylesheet and the attributes. The site's own styles are never edited.

### Decisions worth knowing

**Reading originals while themed.** Inherited colours are already themed. If an element's live colour equals its parent's live colour, it is inheriting, so its original is the parent's recorded original. Otherwise the live value is its own. Sites often use the same colours as a theme, above all white, so CHROMA gives its text colours an opacity of 99.6%. That is invisible, and makes them differ from every colour of the site. Inherited backgrounds (`background-color: inherit`) cannot be told apart that way; if one matches its parent, the parent's colour is lifted for a moment to see whether the element follows.

**Transitions.** `data-cr-m` turns transitions off while an element is measured and repainted. Without it, reads return colours from halfway through an animation, and a themed colour gets mistaken for the original. A muted element reports no transition, so the record remembers that it may have one. Copied elements that already carry markers are muted too.

**Cascade layer.** Rules use `!important` inside `@layer`, which beats the site's unlayered `!important` at any specificity.

**One attribute name per token.** Browsers index attribute selectors by name, so this stays fast with hundreds of rules.

**Base colour.** Surfaces are mapped by distance from the page's main colour. Many apps paint it on a wrapper rather than `<body>`, so the engine samples what is on screen.

**Implausible contrast.** If text was invisible against its supposed background (below 1.15:1), it really sits on something else, such as a picture. Its colour is kept.

**Hover and focus.** These change colours without changing the DOM, so the affected elements are measured again on pointer and focus events.

**First frame.** Painting is held back until settings are read, for at most 100 ms.

### Avoiding loops and slowdowns

- The observer uses an attribute filter that excludes CHROMA's own attributes.
- Inline style changes that do not involve colour are ignored.
- Work runs in slices of about 8 ms (50 ms for the first pass).
- Full rescans happen at most once a second, and less often on heavy pages.
- When a container with more than 200 elements changes, only the container is measured at once. Its contents follow when the changes stop, or after two seconds.
- Element data is held in a `WeakMap`.
- Pages that animate colours create new tokens all the time. Above 3,000, the engine starts over with a clean set and removes the old rules.

## Saving settings

`updateSettings` reads, changes and writes under a lock. A control must pass on only the field it changes, such as `{ day: 'peach' }`. What is on screen can be out of date while an earlier change is being saved, so writing it all back could undo that change.

## Opening the popup

Chrome shows the popup before settings can be read. Until they arrive, `lastLook.ts` gives it the colour and height it had last time, so it does not flash white or change size. Those two values are kept in the popup's `localStorage`, because `chrome.storage` cannot be read without waiting.

## Custom themes

Custom themes are stored in `settings.customThemes`. Their ids start with `custom-`, so they cannot replace a built-in theme. `findTheme(id, customThemes)` finds both kinds.

- **Drafts:** the studio keeps unsaved changes in memory, per theme. Only **Save** writes to storage, which then updates open tabs.
- **Preview:** `sampleColors` runs a made-up page through the real `ColorMapper`, so the preview includes the engine's corrections.
- **Bad palettes:** the engine corrects text on websites. `readablePalette` does the same for CHROMA's own windows, so a bad choice can always be undone.
- **Match other colours:** `matchPalette` works out the other backgrounds, borders and secondary text from the main background and text.
- **Deleting:** sites that used the theme follow the all-sites theme again.

Theme files look like this:

```json
{
  "format": "chroma-themes",
  "version": 1,
  "themes": [{ "name": "Harbour", "basedOn": "lavender", "palette": { "background": "#e8f1f8", "...": "all ten colours" } }]
}
```

Increase `version` if the format changes in a way older versions cannot read.

## Element edits

Edits are saved per site as `{ selector, label, background, text, border, flatten }`, and work with or without a theme. `flatten` removes a background picture or gradient that would cover the chosen colour.

- **Priority:** edits are in the cascade layer `chroma-edits`, declared before `chroma`. For `!important`, the earlier layer wins.
- **With a theme:** the engine treats an edited background as fixed and makes the text on it readable. An edited text colour is inherited unchanged, until it lands on a different background.
- **Without a theme:** only the edited colours change. The editor warns when the contrast is poor.
- **Selectors:** an id or test attribute if it looks permanent, then class names, then position. Names that look generated or describe a state, such as `css-1x2y3z` or `active`, are skipped.
- **Editor:** it shares the content script's isolated world and previews through `window.__chromaEdits`, which web pages cannot see. The panel is in a closed shadow root and the top layer.
- **Saving:** goes through the service worker, which takes the site from the sender's address, not from the message.
- **Restore original** sets `enabled: false` instead of deleting the edits. Picking a theme or saving an edit turns them back on.

## Schedule

`allSitesThemeId` picks the day or night theme. Sites with their own theme are not affected. Each page works this out itself, from `matchMedia` or a timer, so no extra permission or alarm is needed. The timer checks at least every five minutes, because timers run late after sleep.

## Permissions

| Permission | Why |
|---|---|
| `storage` | Save preferences |
| `scripting` | Register and inject the content script |
| `activeTab` | Theme the current tab right after a click, without wider access |
| optional `http://*/*`, `https://*/*` | Requested at runtime, for one site or all sites |

Request `https://` and `http://` patterns separately. Chrome rejects `*://host/*` because the manifest lists the two schemes apart.

## Security

- Stored settings are validated on every read; unknown themes and malformed hosts are dropped.
- Imported files are limited to 512 KB and 100 themes. Only names and six-digit HEX colours are kept, control characters are removed from names, and ids are always new.
- The service worker accepts messages from CHROMA's own pages. From web pages' content scripts it accepts only element edits, and only for the site they run on.
- Saved edits contain no page text. Selectors with characters that could start other CSS are rejected.
- No remote code and no `eval`. Page text is never inserted as HTML.
- **Trade-off:** content scripts can read the saved site list, because asking the service worker instead would delay the first frame. Web pages themselves cannot read it.

