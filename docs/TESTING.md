# Testing report

Version 0.3.3, 14 December 2026. macOS, Node.js 22, Playwright's Chromium 160.

## Summary

| Suite | Passed | Failed |
|---|---|---|
| Unit and integration (`npm test`) | 137 | 0 |
| Browser, local pages (`npm run test:e2e`) | 50 | 0 |
| Live websites (`npm run test:live`) | 10 | 0 |

Live results are weaker than the count suggests: four of the ten loaded only a bot check or sign-in page (details below).

**Not tested in branded Google Chrome.** It no longer accepts the flags that load an extension automatically, so do the [manual checks](#manual-checks) there.

## What the browser tests cover

| Requirement | How it was checked |
|---|---|
| Applying and switching themes | Popup clicks, then computed colours on the page |
| Persistence | After reload, and after closing and reopening the browser |
| Per-site preferences | Two sites: site theme, all-sites theme, exclusion, master switch |
| Single-page apps | History navigation, back button, cloned nodes, late styles, a site's own dark switch |
| Dynamic content | Streaming chat page; 200 rows added to a large page |
| Readability | Every built-in theme on four local pages. An audit that shares no code with the engine requires 4.5:1 for all visible text it can measure |
| Buttons, links, dropdowns, dialogs | Including hover colours and the dialog backdrop |
| Theme Studio | Create, name, save, edit, duplicate, delete, reset and discard; live updates to open tabs; nothing stored before saving |
| Import and export | Round trip through a real download; broken, hostile, duplicate and oversized files |
| Element editor | Pick, change, save, reload; undo, clear, reset; similar elements; keyboard; a page with a strict security policy; the page does not react while picking and is unchanged after closing |
| Edits with themes | Edited colours win over three themes, text on them stays readable, removing them gives back the plain theme |
| Schedule | System appearance switched live; a real wait for the set minute, without reloading; quick changes in Settings |
| Badly chosen colours | Four extreme palettes audited on a page in the browser; 150 random palettes in unit tests |
| Images and video | Images and coloured logos unchanged; text over a photo unchanged |
| Restoration | Computed colours and attributes of every element identical before and after |
| Shadow DOM and frames | Open, closed and late shadow roots; same-site, cross-site, inline and transparent frames |
| Performance | 15,000-element page themed 0.3 to 0.6 s after navigation began; no DOM writes when idle; stored rules stay limited on a page that animates colours; scrolling a busy app takes 1.5 to 2 times the processor time it does without CHROMA (about 0.26 s instead of 0.17 s for 40 scroll steps) |
| Accessibility and network | See [SECURITY.md](SECURITY.md) |
| First paint | 40 repeated loads with no frame in the original colours |
| Opening the popup | The real toolbar popup, recorded frame by frame: one colour and one size throughout |
| Permissions | The shipped manifest starts with no site access, and theme picks reach Chrome's prompt |

Most browser tests use a changed copy of the build: site access is granted in advance, because automation cannot click Chrome's permission prompt, and the editor's panel is made reachable, because it is normally hidden from scripts.

## Live websites

Signed out. "Below 4.5:1" counts text failing the contrast audit. Text over pictures is not measured.

| Site | What loaded | Below 4.5:1: original | Midnight | Lavender |
|---|---|---|---|---|
| GitHub | Repository page | 0 of 530 | 0 | 0 |
| Wikipedia | Article | 9 of 1621 | 0 | 0 |
| YouTube | Search results | 0 of 222 | 0 | 0 |
| LinkedIn | Signed-out home page | 0 of 129 | 0 | 0 |
| Scaler | Home page | 37 of 289 | 0 | 37 |
| Google | Home page | 0 of 22 | 0 | 0 |
| Google Search | **Bot check only** | - | - | - |
| ChatGPT | **Bot check only** | - | - | - |
| Claude | **Bot check only** | - | - | - |
| Gmail | **Sign-in page only** | - | - | - |

Scaler's 37 also fail in the original. In the section checked by eye, they are white text over separate picture elements, which the audit cannot see.

No site produced new page errors while themed, and no markers were left after restoring. Local pages imitate a chat app and a mail app (`tests/fixtures/chat.html`, `mail.html`), but they are not the real products.

The element editor was also tried by a temporary script on GitHub, Wikipedia and YouTube: one edit each, still there after a reload. This is not part of the automated suites.

## Bugs found by testing and fixed

- With a theme whose text colour also occurs on the site, such as white, text on cards, in headers and over pictures could turn black after a reload. The test compares every element before and after CHROMA looks at the page again.
- Backgrounds set to `inherit` were misread in the same way: one caption on Wikipedia had dark text on a dark background in 9 of 12 loads, and in none of 12 after the fix.
- Drawings (SVG) with their own background kept it, while their labels changed colour.
- Access requests for a single site were rejected by Chrome, so site themes would not have been remembered.
- About 1 load in 15 showed one frame in the original colours.
- Tailwind classes such as `aria-invalid:border-destructive` made ordinary buttons count as errors (Scaler).
- Outlines drawn with `box-shadow` disappeared in dark themes (LinkedIn).
- Markers stayed in `<head>` after restoring (YouTube).
- Elements with colour transitions could be themed twice after repeated changes or when a site recreated them (Scaler's announcement bar). Two separate causes; each has a test that fails without its fix.
- See-through outlines over pictures became solid (Scaler).
- Scrolling apps that change a class on a large container took many times the normal work.
- A custom theme's text colour was ignored on cards and sidebars that differ strongly from the main background; black was often used instead.
- The popup flashed white, changed height and faded in each time it opened.
- Changing several schedule settings quickly could undo one of them.
- The settings page had no main landmark for screen readers.
- The click that closed the element editor also reached the page.
- The ring around the selected theme was hidden while the mouse was still on it (popup).

## Known limitations

- **Black logos in image files** are hard to see in dark themes (Wikipedia, Scaler). Images are never recoloured.
- **Text over a separate picture** on a site that is dark to begin with can be recoloured as if it sat on the page.
- **Colours set inline with `!important`** cannot be overridden.
- **`!important` rules inside a site's own cascade layers** also win over CHROMA.
- **Canvas content** (such as Google Docs), PDFs and the insides of images are not themed.
- **Element edits** cannot reach inside frames or shadow roots; the component around them is edited instead. An edit can stop matching when a site changes its design.
- **Soft shadows and focus outlines** keep their original colours.
- **Embedded frames from other sites** are themed only if CHROMA has access to those sites.
- **Chrome's own pages and the Web Store** are off limits to every extension. Local files are not supported.
- **After removing site access**, open tabs keep their theme until reloaded.

## Manual checks

Not yet done:

1. In Google Chrome, load `dist` and pick a theme for **This site**. Accept the prompt, then reload: the theme should return.
2. Repeat on another site and decline the prompt. The theme should still apply, with a notice in the popup.
3. Pick a theme for **All sites**, accept, and check that other open tabs change.
4. Signed in, check ChatGPT, Claude, Gmail, LinkedIn's feed and a Scaler class page.
5. Play a YouTube video and check the player controls and captions.
6. Use the popup, settings and Theme Studio with VoiceOver.
7. Use the element editor on signed-in sites, including the first time, when Chrome asks for access.
8. Switch macOS between light and dark with **Match system light and dark** chosen.
9. In the Theme Studio and the element editor, open the macOS colour picker and drag through colours.
