# family

Family history web app: a family tree with photos, one family at a time.

- **Sign in** with a family id and PIN. Roles are **viewer** (read), **writer** (edit the tree and photos), **admin** (manage that family's PINs) and **root** (create and delete families, see all of them).
- The data comes from the phone server through the static pointer (`https://aquibahmed21.github.io/server/server-url.json`), with per-family endpoints. See `02-express-server/README.md` for the routes.

## Develop

```bash
npm install
npm run dev        # Vite dev server
npm run build      # production build into dist/
npm run deploy     # build and publish to GitHub Pages (gh-pages)
```

Homepage: https://aquibahmed21.github.io/family
