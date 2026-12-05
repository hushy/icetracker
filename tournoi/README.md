# Planning de tournoi sur glace

Live: **https://hushy.github.io/icetracker/tournoi/** — public screen: https://hushy.github.io/icetracker/tournoi/?display=1

Second address, same app and same data (same browser): **https://hushy.github.io/icetracker/petits-loups/** — public screen: https://hushy.github.io/icetracker/petits-loups/?display=1

Youth-tournament variant of IceTracker (cross-ice games, 2 or 3 at a time, one shared clock). Plain static files in `app/`; deployed by the repository's GitHub Pages workflow, which copies `app/` to `/tournoi/` next to the scoreboard.

Static operator UI and synchronized public rink display. Prepare one or more days of events (tabs above the planning: add, rename, delete a day; the selected day is the one on the public screen, and each day keeps its own clock position); each event has two or three simultaneous games, with one team pair per ice zone.

## Run

Serve `app/`, for example: `python3 -m http.server 8080 --directory tournoi/app`, then open http://localhost:8080. No installation or build step is required.

## Wording

UI text was reviewed by a native-French pass (28 Nov 2026): « créneau » = a set of 2–3 simultaneous matches, « match » = one game, « régie » = operator window, « écran public » = big screen, « chrono » = the clock. French typography uses U+00A0 / U+202F spaces before « : ; ? » — keep them when editing strings.

## Steps

The first time the app opens in a browser it loads the **Tournoi des Petits Loups 2026** configuration (`app/presets/petits-loups-2026.json`, generated from the official planning PDF by `tools/petits-loups-2026.mjs`): 13 teams with their logos, Saturday 5 Dec 14:30–20:30 and Sunday 6 Dec 10:10–18:33, 2 games per slot (Patinoire A = zone A, Patinoire B = zone B), 15 min of play + 4 min between slots, resurfacings and the Sunday lunch break, end-of-clock siren on. A new tournament starts empty (no teams, no events). **Nouveau tournoi** (bottom of step 1, also under Fichier) clears everything again, with undo.

1. **Équipes** — tournament title, the two side logos and the centre-ice logo (FFHG by default) for the public screen; the team list. Rename a team in place (updates every match, live included), add one with the field below the list, or remove one (its places become "à définir"). Clicking a team's logo opens a picker of the bundled club logos or an image upload. Known club names (e.g. "Rouen U11", "Évry-Viry") get their logo automatically. **Coller une liste** replaces the list in one go; unchanged names keep their matches and the dialog lists every rename/removal first.
2. **Planning** — one table for the day: each row is an event with 2 or 3 games. **Début** shifts all planned times; **Créer les créneaux** builds the day (game/break length, 2 or 3 games, optional automatic distribution of teams); **Coller des rencontres** imports rows of 4 or 6 names from a spreadsheet. Select a row to edit its placement on the rink (drag a team onto another to swap, drag a zone heading to move a whole match, ⇅ Permuter). **Afficher** puts the selected event on the public screen, clock paused.
   **Surfaçage**: the faint « + Surfaçage » between two rows inserts an ice resurfacing (15 min by default, duration editable in its row). No break is added before or after it; planned times shift accordingly. × on the row deletes it (undo offered). Live, it runs like a game: the public screen shows SURFAÇAGE on the rink, the countdown and the next event, then chains into the next event.
3. **Direct** — clock controls, a **Sirène** button (sounds now), « Sirène quand le chrono arrive à 0 » and « Sirène de changement » (automatic siren every 1, 1½, 2 … 10 min of play, e.g. for line changes; not during pauses or resurfacing; moving the clock with « Corriger le chrono » never triggers it), the on-screen event as a large rink editor (edits apply immediately, clock keeps running) and the next three events (click one to edit it in Planning).

With 3 games the rink is split in thirds (zones A, B, C); with 2 games each game gets one half (zones A and B). The rink keeps real 200 × 85 ft proportions at any screen size. Team logos are drawn behind the team names.

Public screen layout, top to bottom: left logo, title, right logo; event name, clock, phase; rink with the centre-ice logo (full strength with 2 games, faint behind zone B with 3).

## Live editing and sequencing

- **Planning** and **Direct** both edit the same data. Changing the currently displayed event's teams or placements updates the public display without stopping the clock. Global team renames do the same. Selecting a future row only changes the admin preview.
- **Direct** enlarges the live rink editor. **Afficher** loads the selected event after review and resets its clock paused.
- **Démarrer** starts the shared clock. Space starts/pauses outside editable fields, buttons and dialogs. **Corriger le temps** changes the running game or break clock while preserving its running state.
- Changing the current event's game duration adds/subtracts the duration difference from its remaining game time. Changing a future duration affects only its planned slot. Editing a duration does not restart the clock.
- With **Enchaîner automatiquement**, game expiry starts the break, whose public rink shows the next event's placements. Break expiry starts the next event. Invalid or incomplete upcoming matchups are loaded paused and must be corrected before starting. The final event stops the sequence with no extra break.
- Without automatic chaining, expiry changes phase and leaves the next countdown paused. **Passer en pause / Passer au jeu** manually advances a phase after review.
- Siren is optional and off by default. Test browser audio before use. Only the operator plays audio.

## Display and files

Open **Écran public**, move that window to the second monitor, and activate fullscreen. It must use the same browser profile, origin and computer as the operator; there is no cross-device server sync or remote admin authentication. It freezes with a warning after losing operator contact.

A second operator window is read-only until **Prendre la main** transfers control and pauses the clock. Closing or reloading the operator pauses its saved state.

**Configuration complète** (step 1) and **Fichier**: **Exporter la configuration** downloads one JSON file with everything (title, logos including uploaded images, teams, every day and its planning, siren settings, clock position); **Importer une configuration** loads such a file after a summary and confirmation (undo offered); **Charger le Tournoi des Petits Loups 2026** reloads the default. Older one-day backups import as a single day. **Exporter le planning (tableur)** writes every day to TSV. Restore pauses the clock. When pasting from an exported spreadsheet, copy only the four or six team columns, without the header.

The application stores data locally under `icetracker-weekend-v4`. Earlier versions' storage (`icetracker-day-v3`) is left untouched.

**Updates and caching.** GitHub Pages lets browsers cache files for 10 minutes. The deploy stamps the commit id into every file URL (`app.js?v=…`), so a page never mixes old and new code, and writes `version.json`; an open operator page checks it every 2 minutes and shows « Une nouvelle version … Recharger ». Reloading stops the clock, so do it between slots, then reload the public screen. Uploads are resized on this device. There are no external font requests. Clear browser storage only after exporting your tournament.

## Verification

Run `node --test tournoi/tests/model.test.mjs` for day generation, balanced assignment, countdown correction, timed phase transitions, catch-up behavior, incomplete matchups, spreadsheet import and backup validation, and team-list identity matching.

The bundled optional horn is CC0, shared with the IceTracker scoreboard; see ASSETS.md for attribution. Bundled club logos (see ASSETS.md) are offered in the logo picker.
