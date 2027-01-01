# Proposal: move `website/` into its own repository

Status: proposal only. Nothing has been moved.

## What `website/` is

A single-page promotional site for the Bridge Box, aimed at club directors and
committees. It has no build step and no dependencies.

| Item         | Detail                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Files        | `index.html`, `styles.css`, `assets/` (logo SVG and 8 PNG screenshots), `README.md`                                                 |
| Size         | 980 KB, 12 tracked files                                                                                                            |
| History      | 7 commits touch it (Sep to Nov 2026)                                                                                                |
| Build        | None. Plain HTML, CSS and a little inline JavaScript                                                                                |
| Dependencies | None. No `package.json`, no npm packages, no framework                                                                              |
| Deployment   | By hand: `aws s3 sync website/ s3://<bucket>/ --delete` (see `website/README.md`). No CI job deploys it                             |
| Contact form | A `mailto:` link to the placeholder `hello@example.com`. No backend                                                                 |
| Shared files | None. The page references only files inside `website/`. Its PNGs are copies of app screenshots, not links into `public/` or `docs/` |

## How the app repository refers to it

These are the only places, found by searching the repository:

1. `knip.json` lists `"ignore": ["website/**"]`, so knip does not scan it.
2. Prettier checks it. `.prettierignore` does not exclude it, so `npm run format:check` (run in CI) formats `website/index.html`, `styles.css` and `README.md`.
3. ESLint, TypeScript, Vitest, Playwright, Storybook and both GitHub workflows do not reference it.
4. No app code, doc or script reads a file from `website/`.

## Why separate it

- **Different audience and cadence.** The site changes for marketing reasons. The app changes for product reasons. Mixing them puts website edits into app pull requests and app history.
- **Different trust boundary.** The app repository holds the appliance software. The site is public-facing and may be edited by someone who should not need the app's source.
- **CI cost.** Site edits trigger the app's full CI (lint, coverage, build, smoke tests) although they cannot affect it.
- **The screenshots go stale.** They are copies of app screens. In their own repository, refreshing them becomes an explicit task rather than a side effect of UI work.

## Why it might stay

- It costs nothing at runtime. The site adds 980 KB to a clone and no build time.
- One repository is easier to search when a product name or feature is renamed.
- A separate repository needs its own access control and its own deploy step.

## Proposed approach (if approved)

1. Create a new repository, for example `bridge-box-website`.
2. Copy the history with `git filter-repo --subdirectory-filter website` on a fresh clone, so the 7 commits move with it. Do this on a clone, never on the working repository.
3. Move `website/README.md` to the new root and fix its paths (`aws s3 sync . s3://<bucket>/ --delete`).
4. Add a small workflow that runs `prettier --check` and, if wanted, deploys to S3 on push to `main` with an OIDC role instead of hand-run commands.
5. In this repository, delete `website/` and the `"ignore": ["website/**"]` line in `knip.json`. Nothing else refers to it.
6. Keep a one-line pointer in the root `README.md` to the new repository.

Risk is low: nothing in the app depends on the site, and the move can be reverted by restoring the directory.

## Observations to act on before the move

- `website/README.md` contains a real S3 bucket name whose suffix looks like an AWS account number. It is not a credential, but decide whether that belongs in a repository that other people may read. The new repository's README can use a placeholder.
- The contact address is still `hello@example.com` in four places (listed in the README). It must be replaced before the site is published.
- `website/README.md` describes every image as a placeholder, but `index.html` already has 9 `<img>` tags using the real screenshots in `assets/`, and still matches 20 placeholder markers (`IMAGE SLOT` or `img-placeholder`). Check which slots are still empty before the site is published.

## Decision needed

Approve or decline the move, and choose who owns the new repository. Until then nothing changes.
