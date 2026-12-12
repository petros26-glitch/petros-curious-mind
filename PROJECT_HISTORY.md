# Petros Curious Mind — Project History & Handover

Last updated: 29 November 2026
Repository: https://github.com/petros26-glitch/petros-curious-mind
Primary branch: `main`
Live website: https://petroscuriousmind.name.ng
Brand line: **The Story Behind Every Story.**

This file is the durable handover record for future maintenance. Update it whenever a meaningful feature, fix, deployment, or decision is made. Keep unrelated projects out of this record.

## Project identity and product decisions

- Brand name is **Petros Curious Mind**.
- The website celebrates folklore and storytelling. Folktales are included within folklore.
- Do not create story categories such as myth, folklore, folktale, or legend.
- Preserve the original story title and full story text unless the owner explicitly asks for an edit.
- Story descriptions must be grounded in the actual story, not random extracted lines or invented plot details.
- Keep the visual style readable, calm, and appropriate for folklore; preserve responsive phone layouts and dark/light theme support.
- Do not change the social-sharing implementation or OG-preview architecture unless explicitly requested.
- Do not introduce paid AI APIs or require an OpenAI key for local story-description assistance.

## Current technical architecture

- Static website hosted on Render and deployed from this GitHub repository.
- Supabase project reference: `lysfuszocmawivdlijqy` (database, authentication, and public story data).
- Resend is used for transactional email through Supabase Edge Functions.
- Story records use fields including `title`, `slug`, `excerpt`, `content`, `image_path`, `published`, `featured`, `published_at`, and soft-delete metadata.
- Public story cards are rendered by `js/content.js` on the homepage, Stories page, and search results.
- Public story pages are generated from `story.html` by `scripts/generate-story-pages.mjs`.
- Story cover images may be direct HTTPS Blogger image URLs; older storage-path support remains in the public frontend.
- Automated checks are defined in `.github/workflows/site-quality-check.yml`.

## Completed work and recorded decisions

### Website and infrastructure
- Connected the current Petros Curious Mind website to GitHub, Render, Supabase, and Resend.
- Set up the custom domain `petroscuriousmind.name.ng` and configured HTTPS.
- Verified website ownership in Google Search Console and submitted the sitemap.
- Current site uses the newer rebuild in this repository. Do not revive or modify deleted/obsolete earlier project services.

### Account, admin, and reader features
- Sign-up welcome email flow uses Resend through a Supabase Edge Function.
- Account deletion was updated to remove the Supabase user and related account data.
- Contact functionality is restricted to signed-in users.
- Admin dashboard visibility is restricted to the admin profile.
- Story management includes publishing/unpublishing, editing, featured/popular selection, and recently deleted/trash handling.
- Comments are submitted for moderation and only approved comments are shown publicly.
- Reader features include likes and saved stories.
- Admin story backup events are recorded for the separate story-backup repository.

### Story descriptions
- Added `js/story-description-generator.js`, with admin controls in `admin.html` and wiring in `js/admin.js`.
- This is an offline heuristic text analyzer, not a semantic AI model. It examines the full story and produces three sentence-based suggestions.
- The admin chooses an option; suggestions do not overwrite the stored excerpt automatically.
- Existing story descriptions remain unchanged unless an administrator selects and saves a replacement.
- Known limitation: heuristic sentence scoring is less capable than a true language model and may not genuinely paraphrase or understand every plot.

### Recent sign-in/sign-up audit
- Fixed the dead Contact link from the sign-in page.
- Improved authentication error handling and fallback behavior when Supabase auth is unavailable.
- Changed auth forms to POST so credentials are not placed in URLs.
- Preserved the show-password control when auth is offline.
- Refreshed auth.js cache-busting references across the HTML pages.
- Recorded commit: `87306709665852fc27bf826ecc2f4dc02033cf95`.

### Story description generator commits
- `417891c1f2af8fcb16ae4d6ae4c2c6c16d1f` — add offline story-description generator.
- `2bb61978948016d86fb7afc8a256a44e667e2137` — add admin description-generator controls.
- `57c0bdce8d2c2330b3b4edc20bb9eebc1b3eb45b` — wire generator into admin story editor.
- `0fd7d51cf529a8fe3c0b0df8cb0d8d9317f5ead3` — clear stale suggestions after save/reset.
- Note: verify exact commit links in GitHub before using this file as a formal audit log; the descriptions and IDs above were carried forward from the prior handover.

## Work completed on 29 November 2026

### Story preview improvements
- Updated `js/content.js` so card descriptions are normalized and shortened to a maximum of about 190 characters before rendering.
- Added a three-line CSS clamp to `.story-card p` so cards remain compact across the homepage, Stories page, and search results.
- Added a reliable fallback illustration when a story cover URL is missing or the image fails to load.
- Improved handling of protocol-relative image URLs by resolving them to HTTPS.
- Replaced card HTML-string assembly with DOM element creation for story cards, avoiding unsafe interpolation of story text into card markup.
- Added visible error messages when the Supabase client is unavailable instead of leaving story grids or story pages stuck on “Loading”.
- Commits:
  - `10f3f6aba7689a55b37dbdddf16947c85c01e16f` — Improve story card previews and image fallbacks.
  - `d64600120914c89209f52101b3755160366df9db` — Clamp story preview descriptions to three lines.
  - `729ae19ed13576dd47631c11f5fe1cf533bd69e6` — Fix root-relative link handling in quality checks.

## Verification status

- The repository's GitHub Actions quality workflow was triggered by the 29 November commits. At the time of this update, the run was still in progress; do not claim the checks passed until its final conclusion is inspected.
- A GitHub workflow checks JavaScript syntax, the story-page generator, Supabase Edge Function types, the sharing service, duplicate HTML IDs, missing local assets/links, inline JavaScript syntax, and patch whitespace.
- The first run exposed a false-positive in the local-link checker: it treated root-relative links such as `/about.html` in `story.html` as paths under the current page directory. The checker was corrected to resolve root-relative URLs from the repository root. This was a checker bug, not a broken website link.
- Commit `729ae19ed13576dd47631c11f5fe1cf533bd69e6` — Fix root-relative link handling in quality checks.
- Code commits do not by themselves prove that Render has deployed the new version. Confirm the deployment and test the live website before calling the work live.
- Browser-level testing still needs to confirm that real Blogger cover images load on mobile and desktop and that the preview layout looks correct with the site's actual story data.

## Next verification checklist

1. Check the latest GitHub Actions run and fix any failed check.
2. Confirm Render has deployed the latest `main` commit.
3. Open the homepage and Stories page on a phone.
4. Confirm recent, popular, and search-result cards show the correct story cover, title, concise description, and Read Story link.
5. Test a story with a valid Blogger image URL, one with a missing URL, and one with a broken URL.
6. Confirm existing stored excerpts and full story content were not changed by the card presentation update.
7. Continue a broader audit of admin, authentication, comments, likes, saved stories, account deletion, sitemap generation, and Edge Functions. Only make changes supported by a reproducible issue; do not make speculative changes to sensitive account or database behavior.

## Operating rules for future work

- Work only in `petros26-glitch/petros-curious-mind` for this website.
- Fetch the current file and SHA from `main` before editing; do not overwrite newer changes.
- Keep commits focused and descriptive.
- After changes, inspect GitHub Actions and verify the Render deployment before reporting completion.
- Never say a feature is live, deployed, or tested unless that specific state has been confirmed.
- Preserve story content, published dates, user data, auth protections, and sharing behavior unless the owner explicitly requests changes.
- Add a dated entry here after each meaningful maintenance session.
