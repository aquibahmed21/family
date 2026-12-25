# Family tree permissions: design

Date: 2026-12-25. Status: all questions answered, waiting for approval. Nothing is built.

Covers the family web app (`07-other-repos/family`) and the family parts of the server (`02-express-server`).
Lines marked **(my call)** were not decided by the owner. Please check them.

## Why

Today anyone without a login can open the full tree of any family, with dates, and with phone, email and
address unless the family switched them off. Visitors and readers see the same thing. Pictures can be fetched
without a login. The owner wants each kind of person to see and change only what fits them.

## Goals

- The server never sends a person something their role may not see.
- A writer can edit their own part of the tree, including their parents.
- Saving never loses data that the person could not see.

## Not included

- New login methods, longer PINs, undo, reminders, printing, other languages.

## Must not happen

- Hiding only on the screen while the data is still sent.
- A writer's save erasing hidden people.

## Rules

| | Visitor | Reader | Writer | Admin | Root |
|---|---|---|---|---|---|
| Names | First word only | Full | Full | Full | Full |
| Pictures | Men only | All | All | All | All |
| Generations | Oldest 2 | All | All | All | All |
| Wives | No | No | Yes | Yes | Yes |
| Public people | Yes | Yes | Yes | Yes | Yes |
| Protected people | No | No | Yes | Yes | Yes |
| Private people | No | No | No | Yes | Yes |
| Edit | No | No | Own family | Whole family | All families |

"Reader" is the role the code calls `viewer`. Non-root users belong to one family.

### Visitor
- Sees: first word of the name, gender, tree position, and the picture for men. Nothing else: no dates,
  contacts, notes, story, gallery or other names. **(my call)**
- An admin can show visitors less than this (for example no pictures, or no visitor view), never more.
- Sees no wives and no husbands. **(my call)**
- Sees no events, timeline, "what's new" feed or statistics about people they cannot see. **(my call)**
- Can still suggest a correction for a person they can see.

### Reader
- Does not see wives, meaning any spouse marked Female, and does not see the marital status field. **(my call
  for the status field)**
- Sees dates. Sees phone, email and address only where the family's "Contact details" switches allow.

### Writer
- A writer is linked to one person in the tree (themselves). An admin makes the link.
- Own family = that person's parent in the tree, everyone below that parent, and their husbands and wives.
  A writer linked to the top person owns the whole tree.
  A writer who married into the family has the same own family as their husband or wife.
- Can add and edit inside their own family. Cannot change marks, family settings or events. **(my call for
  events)**
- Outside their own family: sees everything except private people, and cannot edit.
- A writer with no link cannot edit. This replaces today's `branch` field, so an admin links every writer once.

### Deleting
- A writer asks to delete. An admin or root approves or rejects. Requests use the existing suggestions inbox.
- This also covers unlinking a spouse or parent. **(my call)**
- The request shows how many people would go.

### Admin
- Everything in one family: people, marks, readers and writers, history, restore, delete requests.
- May rename the family and change visitor rules. Visitor rules can only hide more.
- May not delete the whole tree, or use Export and Import. Import can replace the whole tree. Admins already
  see all data, so removing Export only removes the easy button. **(my call for Export and Import)**

### Root
- Everything, as today. Root creates and deletes families and makes admins.

## Marks

- Each person is Public, Protected or Private. No mark means Public, so existing people start Public.
- Admin and root set and change any mark.

## Hiding a person

- The person is removed and their children move up to the parent above. No empty card.
- Husbands and wives who married in are removed with them. **(my call)**
- If the top person is hidden, a card named "Private" holds the top place, because the tree needs one top.
  **(my call)**
- Visitor generations are counted before anyone is removed, so generation 3 never moves into view. **(my call)**
- Every reference to a hidden person is removed too: links to spouses, parents or children, pinned or shared
  links, search, relations.

## Approaches

1. **Hide on the screen only.** Small change. Rejected: anyone can read the data from the server.
2. **Server filters; writer still sends the whole tree back and the server merges.** Keeps the current save.
   Rejected: with children moved up, merging is easy to get wrong and can lose people.
3. **Server filters; writer sends only the changes.** **Chosen (my call).** More work in the app's save step,
   but hidden people are never at risk. Admin and root see everything and keep today's save.

## How it works

**Reading.** One function on the server takes the stored tree, the role and the linked person, and returns the
allowed copy. Every route that returns people uses it: signed-in tree, public tree, "what's new", suggestions.

**Writer saving.** The app compares the edited copy with the copy it loaded and sends a list of changes (add,
edit, link, ask to delete), each pointing to people by serial number. The server checks each change against the
writer's own family and applies it to the full tree. One refused change refuses the whole save. The existing
"changed elsewhere" check stays. The server gives serial numbers to new people, because a writer cannot see
which numbers hidden people use. A writer sending a whole tree is refused.

**Pictures.** Picture links (`/files/:id`, the `/files-io` channel and `/family/:id/photos`) only give a picture
when it belongs to a person the caller may see, in a family the caller may see. Today all families share one
picture store and visitors need no login.

**Old copies.** The app saves a copy of the tree on each device. The update must delete old copies, including
the offline copy of the public tree.

**Release.** Server and site go out together. An old page must not be able to save over the tree.

**Screen.** Admin and root get a "Mark" choice (Public, Protected, Private). The user list gets "Link person"
for writers. A writer's delete button reads "Ask delete". Buttons and lists that already exist are reused.

## Limits

- Stories, notes and events are free text. A hidden person's name written there still shows to whoever can
  read that text.
- Anything already copied from the public tree cannot be taken back.

## How we know it works

With a made-up family containing wives, daughters' husbands, protected and private people:

- For each role, the server's replies contain no hidden name, field or picture.
- A writer saves next to hidden people, and the stored tree still has all of them.
- A writer is refused outside their own family, and when sending a whole tree.
- A delete request changes nothing until approved.
