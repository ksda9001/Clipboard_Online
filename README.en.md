# Clipboard Online

[简体中文](README.md)

A shared, account-free text clipboard. Open the same page on multiple devices to read and edit the same plain text. The browser grows the editor with the text; ordinary copy and paste work. There are no accounts, ads or other editing tools.

**This is public, mutable, unencrypted text.** Anyone with the page can read or change it. Do not paste secrets, personal information or an only copy of valuable text.

## Usage

- Wait for successful initial loading before editing. Use the browser's native keyboard/context-menu copy and paste; scroll as the content grows.
- Changes are debounced (350 ms) and other visible clients periodically refresh (2.5 seconds).
- Saves show their status. If the server reports a newer version, local editing is preserved and automatic saving pauses. Compare with the server copy, explicitly confirm a reviewed merge or discard the local edit.
- An unsaved/conflicting draft is not a reliable backup; save a local copy before leaving. The current text limit is 500,000 characters.

## Local preview and regression tests

From the repository root with Node.js:

```sh
npx wrangler pages dev public --kv CLIPBOARD
node --test tests/clipboard.test.mjs
```

Open the locally printed URL. Use local simulated KV only. The Node.js 20+ tests cover local/mock storage and DOM paths, including legacy content, failed writes, version conflicts and SEO. A static HTTP server alone cannot synchronize across devices.

## Deploy

Use your own [Cloudflare Dashboard](https://dash.cloudflare.com/) Pages Git project and confirm these settings:

| Setting | Value |
| --- | --- |
| Framework | None |
| Production branch | main |
| Build command | exit 0 (or blank if accepted) |
| Output directory | public |
| Project root | repository root |

[wrangler.toml](wrangler.toml) is the Pages configuration source of truth; Functions in [functions/](functions/) deploy with the static files in [public/](public/). Storage requires the `CLIPBOARD` KV binding. Use your existing verified production KV namespace for an existing deployment. Preserve its binding, data key and schema. Never substitute a new namespace or use a production-connected preview for write testing. The current configuration references the same KV for preview and production.

## Synchronization and maintenance

- The API is `/api/book` GET/PUT, storing key `content` with `{text, version, updatedAt}`; legacy plain-text values remain readable. No migration is required by the current changes.
- Version checks and save serialization prevent many stale-update losses but Workers KV is eventually consistent and not an atomic compare-and-set store. Simultaneous writes are not guaranteed conflict-free.
- Static `/about` carries crawlable product information and social metadata; the editor and API are noindex. Crawler directives are not privacy controls. Use the verified deployed hostname consistently in canonical, social and sitemap metadata.
- README changes describe the current feature branch and should be reviewed before merging; no production data was accessed or changed.
