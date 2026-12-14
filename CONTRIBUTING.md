# Contributing to CHROMA

Bug reports and pull requests are welcome.

## Report a problem

Open an issue with the website's address, the theme you used, your Chrome version, and what you expected to see. For a custom theme, attach its **Export** file. Remove anything private from screenshots.

Report security problems privately, as described in [docs/SECURITY.md](docs/SECURITY.md#report-a-vulnerability).

## Change the code

1. Fork and clone the repository, then run `npm install` and `npx playwright install chromium`.
2. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing the engine.
3. Add a test that fails without your change.
4. Run `npm run test:all` and open a pull request.

| Command | Purpose |
|---|---|
| `npm run build` | Type-check and build into `dist/` |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Browser tests on local pages (build first) |
| `npm run test:live` | Visits real websites; saves screenshots to `test-results/live/` |
| `npm run test:all` | Build, then unit, integration and browser tests |
| `npm run icons` | Regenerate icons from `src/components/Logo.tsx` |
| `npm run package` | Create `chroma-extension.zip` (macOS and Linux; needs `zip`) |

After changing code, run `npm run build` again, then click the reload arrow on the CHROMA card in `chrome://extensions`.

Please keep these promises to users:

- No network requests, analytics or remotely loaded code.
- No new permissions unless a feature cannot work without them. Explain why in the pull request.
- Never store or log page text or anything a person types.

Contributions are released under the project's [MIT License](LICENSE).
