# Deployment source of truth

The active Render static site service `petros-curious-mind test` publishes the repository's `public/` directory. Its configured root directory is empty and its publish directory is `public`.

## Editing rule

- Make all production website changes in `public/` first.
- The repository-root copies are legacy mirrors retained for compatibility and reference; they are not the deployed website.
- When a mirrored file changes under `public/`, update its root-level mirror in the same change.
- The Site quality checks compare the mirrored files byte-for-byte so an outdated root copy cannot silently drift.

## Safety

Do not change the Render publish directory or root directory as part of routine website edits. If deployment configuration needs to change, verify the intended output directory and run the full quality checks first.
