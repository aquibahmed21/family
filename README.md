# family

Family history web app: a family tree with photos, one family at a time.

- **Read-only by default.** Anyone can open a family and see the tree without signing in, but only first name word, gender and religion, with no divorced, separated or multiple spouses. **Sign in** with a family id and PIN (stays signed in 3 days) to edit: roles are **viewer**, **writer** (edit the tree and photos), **admin** (also Quick Edit) and **root** (all families). PINs are managed on the server only; the site has no registration or PIN screens.
- The data comes from the phone server through the static pointer (`https://aquibahmed21.github.io/server/server-url.json`), with per-family endpoints. See `02-express-server/README.md` for the routes.

## Develop

```bash
npm install
npm run dev        # Vite dev server
npm run build      # production build into dist/
npm run deploy     # build and publish to GitHub Pages (gh-pages)
```

Homepage: https://aquibahmed21.github.io/family
