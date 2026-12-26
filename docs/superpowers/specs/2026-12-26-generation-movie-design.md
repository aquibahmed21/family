# Generation movie: design

## Why
Watch the family come to life, generation by generation, on the website.

## Decided by the owner
- Plays inside the website (no video file).
- Three looks: the tree grows, one screen per generation, one family line.
- Pick one look, or **Play all** (the three in that order).
- Soft background music.
- Each person shows photo, name, years and story. Missing details are left out, with no empty boxes.

## Goals and non-goals
- Goal: looks premium on a phone and a desktop; works with 18 people and with 400+.
- Not in this version: saving or sharing a video, own songs, editing the movie.
- Failure would be: tiny unreadable faces, a movie that drags on, or showing something the viewer is not allowed to see.

## Approaches
1. **Draw it in the page with HTML, CSS and SVG lines (picked).** Sharp text, reuses the app's pictures, theme and privacy rules, no new library.
2. Draw on a canvas: needed only to save a video file, and means redrawing text, photos and themes by hand.
3. An animation library: more weight for moves CSS already does.

## How it behaves
**Open:** a **Movie** button beside the views. It opens a full-screen player with four choices: **Tree grows**, **Screens**, **My line**, **Play all**.

**Player:** Play/Pause, Back, Next, Sound on/off, Close and a progress bar. Tap the picture to pause. Space, arrow keys and Escape work on a keyboard. Every icon has the hover and long-press help. UI text is at most 3 words.

**Person:** photo (or the usual person icon), name, years (`1940 – 2010`, `Born 1985`), and one line of the life story, else of the notes, cut at about 90 characters.

**Tree grows:** starts with the first ancestor. Each scene adds the next generation; lines draw from parent to child and the view moves down with them. Spouses appear beside their partner. A generation too wide for the screen is shown family by family.

**Screens:** a title (`Generation 3`, `17 people`), then that generation's people in a grid, split over several screens when they do not fit.

**My line:** from the first ancestor down to one person, one large face at a time. The person is "who you are" from Settings; otherwise a dropdown asks, using the app's own dropdown.

**Pace:** about 3 seconds a scene, longer when there is a story to read. In a big family the grids show more people per screen so the movie stays short.

**Music:** a soft, slow loop made by the app itself (Web Audio), so there is no music file and no copyright question. It starts only after a press, pauses with the movie, and the on/off choice is remembered on that device.

**Privacy:** the movie uses only the tree this viewer already has, so a visitor's movie has first names, men's pictures and two generations. No server change.

**Less motion:** with that setting on, scenes only fade.

## Builder's choice
File layout (a separate `movie.js`), colours and timing curves from the existing theme, the exact notes of the music.

## Checks
Browser run at phone and desktop sizes: each look plays to the end, pause/back/next/close work, long names and missing details do not overlap, a 400-person tree stays readable, a visitor sees nothing extra, no console errors.
