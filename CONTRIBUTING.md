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

Please keep these promises to users:

- No network requests, analytics or remotely loaded code.
- No new permissions unless a feature cannot work without them. Explain why in the pull request.
- Never store or log page text or anything a person types.

Contributions are released under the project's [MIT License](LICENSE).
