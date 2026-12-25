# Dialent marketing site

A single static page (`index.html`) served by a Cloudflare Worker with static assets. No build step.

```sh
cd marketing
npx wrangler dev      # preview at http://localhost:8787
npx wrangler deploy   # publish
```

- Source links point to [raraku/dialent](https://github.com/raraku/dialent). Privacy and support link to the hosted pages at dialent.app.
- Fonts in `fonts/` are Inter and Newsreader under the SIL Open Font License (notices included).
- `_headers` sets long-lived caching for fonts; `.assetsignore` keeps config files from being served.
