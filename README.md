<div align="center">

<img src="public/icons/icon-128.png" width="96" alt="CHROMA logo">

# CHROMA

**The internet, in your colours.**

![Version 0.3.3](https://img.shields.io/badge/version-0.3.3-8b7bd8)
![Chrome 120 or newer](https://img.shields.io/badge/Chrome-120%2B-5b8def)
![MIT licence](https://img.shields.io/badge/licence-MIT-7fa88b)
![No trackers](https://img.shields.io/badge/trackers-none-e58fa5)

</div>

Websites pick their colours without asking you. CHROMA lets you pick them back.

It's a Chrome extension that repaints almost any website in a palette you choose. Wikipedia in Lavender? GitHub in Coffee? Go on, nobody's watching. (Really: there are [no trackers](#privacy).)

- 🎨 **Nine themes to start with**, and a studio for making your own.
- 🖱️ **Click it, colour it.** Don't like one button? Change just that button.
- 🌗 **Day and night themes** that switch by themselves.
- 👓 **Pretty, but readable.** CHROMA checks text contrast as it paints.
- 🖼️ **Good manners.** Layouts, pictures and status colours stay as they were.
- 🔒 **Keeps to itself.** Everything runs on your device.

> **Status:** version 0.3.3. It works, but it isn't on the Chrome Web Store yet, so for now you build it yourself. It takes five steps. See the [roadmap](#roadmap) for what's next.

## Pick a mood

| Theme | For when you feel like |
|---|---|
| 💜 **Lavender** | a deep breath |
| 🌙 **Midnight** | one more episode, then bed |
| 🌿 **Sage Green** | someone who waters their plants |
| 🌸 **Rose Pink** | main character energy |
| ☕ **Coffee** | a corner table and no meetings |
| 🌊 **Ocean Blue** | out of office |
| ❄️ **Nordic** | owning exactly one very good chair |
| 🍑 **Peach** | permanent golden hour |
| 🖤 **AMOLED Black** | the void, but legible |

None of these? [Make your own](#make-your-own-theme).

## Install in Chrome on macOS

Requires Chrome 120 or newer, and Node.js 22 or newer to build.

1. In Terminal, build the extension:
   ```sh
   git clone https://github.com/smoumita19/chroma.git
   cd chroma
   npm install
   npm run build
   ```
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `dist` folder.
   In the file dialog, press <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd> to type the path.
5. Click the puzzle-piece icon in the toolbar and pin CHROMA.

After changing code, run `npm run build` again, then click the reload arrow on the CHROMA card.

## Start painting

1. Open a website and click the CHROMA icon.
2. Choose **This site** or **All sites**, then a theme.
3. Chrome asks for access. Allow it so CHROMA can reapply the theme on later visits. If you decline, the theme still applies to the current tab until you leave the site.

- **Restore original** excludes the current site, even when an all-sites theme is set. Your element edits there are kept but hidden.
- The switch at the top turns CHROMA off everywhere and keeps your choices.
- **Settings** lists every site with its own theme.

### Make your own theme

Click **Customize theme** in the popup to open the Theme Studio.

- Change any of ten colours with a picker or HEX code. The sample website shows the result as you go.
- Changing a built-in theme creates your own copy; the original stays as it is.
- **Readability** warns when text is hard to read and suggests the closest colour that works.
- **Match other colours** works out the remaining backgrounds, borders and secondary text from your main background and text.
- Saving updates every open tab that uses the theme.
- **Export** saves a theme as a JSON file. **Import** adds themes from such a file. You can keep up to 100 themes.

### Change single elements

For that one banner you've never liked.

1. Click **Edit elements** in the popup, then click anything on the page. Arrow keys work too.
2. Choose colours for its background, text or border. **All similar** changes every element of that kind.
3. **Undo** (<kbd>Cmd</kbd>+<kbd>Z</kbd>), **Reset element** and **Reset all** take changes back. **Save** keeps them for your next visit.

**Settings** lists edited sites and can remove their edits.

### Day and night

Bright by day, easy on the eyes by night, no switching by hand.

In **Settings**, under **Theme for all sites**, choose **Match system light and dark** or **Day and night at set times**, then pick a theme for each.

## Under the hood

| Command | Purpose |
|---|---|
| `npm run build` | Type-check and build into `dist/` |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Browser tests on local pages (build first) |
| `npm run test:live` | Visits real websites; saves screenshots to `test-results/live/` |
| `npm run test:all` | Build, then unit, integration and browser tests |
| `npm run icons` | Regenerate icons from `src/components/Logo.tsx` |
| `npm run package` | Create `chroma-extension.zip` |

Browser tests need Playwright's Chromium: `npx playwright install chromium`.

Common changes:

- **Add a built-in theme:** add an entry to `src/themes/builtin.ts`. The tests check its contrast automatically.
- **Change where a colour ends up:** `src/engine/colorMapper.ts`. It has no DOM access, so cover changes with unit tests.
- **Change how an element is recognised:** `src/engine/elementClassifier.ts`.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains [what is used for what](docs/ARCHITECTURE.md#what-is-used-for-what). Read it before changing the engine, and see [docs/TESTING.md](docs/TESTING.md) for results and known limitations.

## Privacy

Your browsing is your business.

CHROMA makes no network requests and has no analytics. It reads page styles to work out colours; it does not read what you type. It stores your themes, choices and element edits, including the names of sites you gave their own theme, in Chrome's local storage on your device.

It installs without access to any website. Access is requested when you pick a theme.

## Roadmap

Done: the colour engine, popup and settings, Theme Studio, element editor, day and night schedule, and a [security and accessibility review](docs/SECURITY.md).

Next:

- Test on sites that need a sign-in, such as Gmail and ChatGPT
- Finish the [manual checks](docs/TESTING.md#manual-checks), including VoiceOver
- Publish on the Chrome Web Store

## Contribute

Found a website that comes out looking odd? That's the most useful bug report there is. Pull requests are welcome too. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

CHROMA is released under the [MIT License](LICENSE). The built extension includes React (MIT) and the Instrument Sans font (SIL Open Font License 1.1); see [their notices](public/THIRD-PARTY-NOTICES.txt).
