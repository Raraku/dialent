# Dialent marketing site

A single static page (`index.html`) served by a Cloudflare Worker with static assets. No build step.

```sh
cd marketing
npx wrangler dev      # preview at http://localhost:8787
npx wrangler deploy   # publish
```

- Replace every `https://github.com/YOUR-ORG/dialent` link in `index.html` with the public repository URL.
- Fonts in `fonts/` are Inter and Newsreader under the SIL Open Font License (notices included).
- `_headers` sets long-lived caching for fonts; `.assetsignore` keeps config files from being served.
