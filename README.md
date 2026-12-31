# family

Family history web app: a family tree with photos, one family at a time.

- **What each person sees** (enforced by the server): *visitors* (no sign-in) see first names, men's pictures and the two oldest generations. *Viewers* see everyone public with full detail, but no wives or marital status; phone, email and address follow the family's switches. *Writers* see everyone except private people and change only their own family. *Admins* and *root* see everything. **Sign in** with a family id and PIN (stays signed in 3 days).
- **Marks:** an admin or root marks a person Public, Protected (writers and up) or Private (admins and root). A hidden person's children move up.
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
- **Person profile** (the card icon): details, life story, pictures, relatives, **Share** link (`?family=…&person=<serial>`), and **Suggest fix** for visitors.
- **Overview view:** upcoming birthdays and anniversaries, statistics, and a timeline of births, deaths and marriages.
- **Search** matches name, other name, place, religion and year, and forgives small typos.
- **Connections** names the relationship ("paternal aunt", "brother-in-law", "mother's side cousin").
- **Remembers** the last view and person it showed.
- **Admins and root:** account menu, then *Suggestions & history*: approve or dismiss visitor suggestions, and restore an earlier version of the tree.
- **Settings** chip, two parts. *Phone* (kept on that device): theme, text size, Urdu/Hindi words, less motion, compact cards, first view, tree start, which person opens, what cards show (pictures, phone and email, address, notes, serial), date format, who "you" are, clear saved copy, reset. *Family* (admin and root, saved with the tree for everyone): family name and tagline, default view/words/date format/tree start for new visitors, switches for Events, Statistics, Timeline, What's new and Suggest fix, whether viewers see phone numbers, emails and addresses, and whether visitors see the tree and its pictures.
- **Events** tab in Overview: weddings, reunions and gatherings with date, place and who is coming (admin and root add them). They also show under *Upcoming*.
- **Where the family lives**: counts per town in *Stats*; tap one to search it.
- **Add pictures** on a profile (writer and up) and **Link a relative** for sisters, cousins or a spouse from another branch.
- **Duplicate guard:** adding a spouse or child whose name already exists asks first, and can link the existing person instead of making a copy.
- **Data menu (admin and root):** *Bulk add people* from a pasted list, and *Check data* (dates that do not add up, missing spouses, same name twice).
- **Lineage (shajra)** on every profile: the line of ancestors from the root down, father and mother at each step, with a Copy button.
- **Call and WhatsApp** buttons next to a phone number (a 10-digit number is treated as +91).
- **Compare** two people: facts side by side, how they are related, and their closest shared ancestor.
- **What's new** (Overview, *New* tab): recent changes for everybody, with a red dot on Overview when something changed since your last visit.
- **Movie:** the *Movie* button plays the family generation by generation, full screen, with soft music: the tree grows, one screen per generation, your family line, or all three. It shows only what the viewer may already see (`movie.js`).
- **Own family:** an admin links each writer to a person. The writer may change that person's parent and everyone below. Deleting or unlinking only asks an admin, who decides in *Suggestions & history*. An unlinked writer cannot edit.
- **Users** (Settings, admin and root): list people with role, add one (name, PIN, role, and for a writer the person they are, also set from that person's profile), change role, set a new PIN, switch off, delete. An admin manages viewers and writers of their own family; only root manages admins.
- **Start tree:** on an empty family an admin or root sees *Start tree* to add the first person. Only root can delete a tree, export or import it.
- **Editing together:** every save is sent as changes and merged, so people editing different things both keep their work. If two change the same field, the second is shown both values and picks. Changes stay on the device until the server confirms them (**Unsent** chip), and others' changes appear without reloading.
- **Account:** *Change PIN*; root also *Rename family* and *Delete family* (type the name).
- **Delete tree:** Settings, Family, *Delete tree* (the version stays in history).
- **Help and controls:** hover (or long-press on a phone) any icon or menu to see what it does. Dropdowns, date and time pickers, suggestion lists and confirm boxes are drawn by the app (`controls.js`, `tip.js`).
- **Invite link:** the link button on a user row shares sign-in with family and name filled in, never the PIN.
- **Install:** add to the home screen; opens without a connection using the copy kept in the browser.
- **This is me:** on any profile, tap *This is me*. Cards, the directory and search then say how everyone is related to you ("your paternal aunt"), and Connections starts from you. It is remembered on that phone only, for visitors too. Settings can switch the words to Urdu / Hindi (dada, nani, chacha, mamu, khala, phupho…) and clear the choice.
