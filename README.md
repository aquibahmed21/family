# family

Family history web app: a family tree with photos, one family at a time.

- **Read-only by default.** Anyone can open a family and see the full tree without signing in; there are no privacy rules or per-person privacy settings. **Sign in** with a family id and PIN (stays signed in 3 days) to edit: roles are **viewer**, **writer** (edit the tree and photos), **admin** (also Quick Edit) and **root** (all families). PINs are managed on the server only; the site has no registration or PIN screens.
- The data comes from the phone server through the static pointer (`https://aquibahmed21.github.io/server/server-url.json`), with per-family endpoints. See `02-express-server/README.md` for the routes.

## Develop

```bash
npm install
npm run dev        # Vite dev server
npm run build      # production build into dist/
npm run deploy     # build and publish to GitHub Pages (gh-pages)
```

Homepage: https://aquibahmed21.github.io/family

## More features
- **Person profile** (the card icon): details, life story, pictures, relatives, **Share** link (`?family=…&person=<serial>`), and **Suggest a correction** for visitors.
- **Overview view:** upcoming birthdays and anniversaries, statistics, and a timeline of births, deaths and marriages.
- **Search** matches name, other name, place, religion and year, and forgives small typos.
- **Connections** names the relationship ("paternal aunt", "brother-in-law", "mother's side cousin").
- **Remembers** the last view and person it showed.
- **Admins and root:** account menu, then *Suggestions & history*: approve or dismiss visitor suggestions, and restore an earlier version of the tree.
- **Settings** chip, two parts. *Phone* (kept on that device): theme, text size, Urdu/Hindi words, less motion, compact cards, first view, tree start, which person opens, what cards show (pictures, phone and email, address, notes, serial), date format, who "you" are, clear saved copy, reset. *Family* (admin and root, saved with the tree for everyone): family name and tagline, default view/words/date format/tree start for new visitors, switches for Events, Statistics, Timeline, What's new and Suggest a correction, and whether visitors see phone numbers, emails and addresses (the server removes them from the public copy).
- **Events** tab in Overview: weddings, reunions and gatherings with date, place and who is coming (admin and root add them). They also show under *Upcoming*.
- **Where the family lives**: counts per town in *Stats*; tap one to search it.
- **Add pictures** on a profile (writer and up) and **Link a relative** for sisters, cousins or a spouse from another branch.
- **Duplicate guard:** adding a spouse or child whose name already exists asks first, and can link the existing person instead of making a copy.
- **Data menu (admin and root):** *Bulk add people* from a pasted list, and *Check data & duplicates* (dates that do not add up, missing spouses, same name twice).
- **Lineage (shajra)** on every profile: the line of ancestors from the root down, with a Copy button.
- **Call and WhatsApp** buttons next to a phone number (a 10-digit number is treated as +91).
- **Compare** two people: facts side by side, how they are related, and their closest shared ancestor.
- **What's new** (Overview, *New* tab): recent changes for everybody, with a red dot on Overview when something changed since your last visit.
- **Branch editors:** a writer can be limited to one person's descendants. Other cards lose their edit buttons, and the server refuses changes outside the branch.
- **Users** (Settings, admin and root): list people with role, add one (name, PIN, role, and for a writer an optional person to limit them to), change role, set a new PIN, switch off, delete. An admin manages viewers and writers of their own family; only root manages admins.
- **Start tree:** on an empty family a writer sees *Start tree* to add the first person.
- **Safe saving:** a save against an out-of-date tree is refused and the page reloads. A removed tree is never re-uploaded by itself; a writer is offered *Use saved copy*.
- **Account:** *Change PIN*; root also *Rename family* and *Delete family* (type the name).
- **Delete tree:** Settings, Family, *Delete tree* (the version stays in history).
- **Invite link:** the link button on a user row shares sign-in with family and name filled in, never the PIN.
- **Install:** add to the home screen; opens without a connection using the copy kept in the browser.
- **This is me:** on any profile, tap *This is me*. Cards, the directory and search then say how everyone is related to you ("your paternal aunt"), and Connections starts from you. It is remembered on that phone only, for visitors too. Settings can switch the words to Urdu / Hindi (dada, nani, chacha, mamu, khala, phupho…) and clear the choice.
