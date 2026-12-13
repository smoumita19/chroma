# Security and accessibility review

## Report a vulnerability

Please don't open a public issue. Use **Report a vulnerability** on the repository's **Security** tab on GitHub. Include the steps to reproduce it and your CHROMA and Chrome versions.

## About this review

Version 0.3.1, 13 December 2026. Done by the developer of the code with automated checks and a read-through. It is not an independent audit.

## What CHROMA can and cannot do

| Question | Answer | How it was checked |
|---|---|---|
| Does it send anything anywhere? | No | No network code in `src`; a policy makes Chrome block requests from CHROMA's windows, and a test confirms it |
| Which sites can it read? | None until you allow them | Test on the shipped manifest |
| Does it run downloaded code? | No | No `eval` or remote scripts; Manifest V3 forbids it as well |
| Does it read what you type? | No | It reads styles, not field values. The editor shows an element's text on screen but never stores it |
| What does it store? | Themes, schedule, site names with their own theme, and selectors and colours of edited elements | In Chrome's local storage, on this device only |

## Untrusted input

| Input | Protection |
|---|---|
| Theme files | Size limit; only names and HEX colours are kept; tested with hostile files |
| Saved settings | Checked again on every read |
| Messages | Only from CHROMA itself. Web pages cannot send any. Edits are saved only for the site they come from |
| Element selectors | Characters that could start other CSS are rejected |

## Accepted risks

- **Websites can notice CHROMA**, because it adds `data-cr-` attributes to their elements. Every extension that recolours pages can be noticed.
- **A website can switch CHROMA off for itself**, by sending the event that an updated copy of CHROMA uses to replace the old one. Nothing is revealed.
- **The content script can read the list of saved sites.** Asking the service worker instead would delay the first frame. The pages themselves cannot read it.

## Accessibility

Automated check with axe (WCAG 2.2 A and AA, plus best practices), in `tests/e2e/accessibility.spec.ts`:

- Popup and settings in Original, all nine built-in themes and four extreme palettes
- Theme Studio with an invalid colour and with the delete dialog open
- Element editor, empty and while editing

Found and fixed: the settings page had no main landmark for screen readers.

Automated checks find only part of all problems. **Still to do by hand:** VoiceOver, and use at 200% zoom.
