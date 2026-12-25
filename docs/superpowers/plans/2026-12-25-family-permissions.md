# Family permissions: build plan

Spec: `../specs/2026-12-25-family-permissions-design.md`. Execution: inline, no subagents.

## Global constraints
- The server never sends what a role may not see. Old pages must not be able to save over hidden data.
- UI text at most 3 words. Reuse existing buttons, rows, overlays and the suggestions inbox.
- No new dependencies.

## Server (`02-express-server`)
1. `modules/privacy.js` (pure): `viewFor(doc, who)` where `who = {role: 'visitor'|'viewer'|'writer'|'admin'|'root', person}`;
   `scopeOf(doc, person) -> Set<serial>`; writer views carry `_scope`. Admin and root get the stored tree.
2. `modules/changes.js` (pure): `applyOps(doc, ops, person) -> {doc, requests, ids}`; `removePerson`, `removeLink`
   for approved requests. Ops: `add{parent,rel,person}`, `edit{serial,set,unset}`, `link{serial,type,other}`,
   `delete{serial}`, `unlink{serial,type,other}`. Delete and unlink only make requests. One bad op refuses all.
3. `modules/family.js`: filtered reads (signed-in, public, changes feed, suggestions); `POST /family/:id/changes`;
   full save refused for writers; only root may empty a tree; admin may rename; request approval; `canSeePicture`.
4. `modules/auth.js`: user field `person` replaces `branch`. `modules/files.js`: downloads checked per picture.
5. `test/permissions.test.js` (`node --test`): boots the server on a temp folder and checks every rule per role.

## Site (`07-other-repos/family`)
6. `writer.js`: `diffOps(base, next)`; save path in `script.js` uses it for writers; delete becomes "Ask delete".
7. Mark choice in the person form (admin, root); mark icon on cards; "Person" link in Users; visitor switches in
   Family settings; Export, Import and Delete tree for root only; Rename family for admin.
8. Old cached copies removed; cache refreshed when content differs.

## Verify and ship
9. Server tests, then headless Chrome per role against a local server. Fix what shows.
10. Commit both repos, push, deploy the site, update the host phone, check the live API as a visitor.

## Review focus
- Writer saves beside hidden people: none lost, serial numbers never reused.
- Hidden mother: her children stay, under the father.
- Picture ids guessed or reused across families.
- A writer whose linked person was deleted: cannot edit anything.
- A stale page from before the update: its save is refused.
