// Builds app/presets/petits-loups-2026.json from the official planning (PLANNINGTERBIS2026.pdf).
// Run: node tournoi/tools/petits-loups-2026.mjs
import { writeFileSync } from 'node:fs';
import { validate, resurfaceEvent, newLive, clone } from '../app/model.js';

const TEAMS = [
  ['pittsburgh', 'Pittsburgh'], ['anaheim', 'Anaheim'], ['chicago', 'Chicago'], ['boston', 'Boston'],
  ['florida', 'Florida'], ['buffalo', 'Buffalo'], ['colorado', 'Colorado'], ['toronto', 'Toronto'],
  ['montreal-ext', 'Montréal Ext.', 'montreal'], ['montreal-dom', 'Montréal Dom.', 'montreal'],
  ['detroit', 'Detroit'], ['vegas', 'Vegas'], ['san-jose', 'San Jose'],
];
const ALIAS = { 'MONTREAL EXT.': 'montreal-ext', 'MONTREAL DOM.': 'montreal-dom', 'SAN JOSE': 'san-jose' };
const id = name => 't-' + (ALIAS[name] || name.toLowerCase());

// One line per slot: "A1;A2;B1;B2" (Patinoire A = zone A, Patinoire B = zone B), or "~minutes~label" for a resurfacing.
const SATURDAY = `
PITTSBURGH;ANAHEIM;CHICAGO;BOSTON
FLORIDA;BUFFALO;COLORADO;TORONTO
MONTREAL EXT.;MONTREAL DOM.;DETROIT;VEGAS
DETROIT;BOSTON;PITTSBURGH;TORONTO
CHICAGO;COLORADO;VEGAS;BUFFALO
SAN JOSE;MONTREAL EXT.;MONTREAL DOM.;FLORIDA
~15~
MONTREAL DOM.;TORONTO;DETROIT;BUFFALO
PITTSBURGH;VEGAS;FLORIDA;COLORADO
ANAHEIM;SAN JOSE;MONTREAL EXT.;CHICAGO
MONTREAL EXT.;BUFFALO;MONTREAL DOM.;COLORADO
DETROIT;FLORIDA;CHICAGO;VEGAS
BOSTON;ANAHEIM;SAN JOSE;PITTSBURGH
~15~
SAN JOSE;COLORADO;MONTREAL EXT.;VEGAS
MONTREAL DOM.;CHICAGO;PITTSBURGH;FLORIDA
TORONTO;BOSTON;ANAHEIM;DETROIT
ANAHEIM;VEGAS;SAN JOSE;FLORIDA
MONTREAL EXT.;PITTSBURGH;DETROIT;CHICAGO
BUFFALO;TORONTO;BOSTON;MONTREAL DOM.`;
const SUNDAY = `
BOSTON;FLORIDA;ANAHEIM;CHICAGO
SAN JOSE;DETROIT;MONTREAL DOM.;PITTSBURGH
COLORADO;BUFFALO;TORONTO;MONTREAL EXT.
TORONTO;CHICAGO;BOSTON;PITTSBURGH
ANAHEIM;MONTREAL DOM.;MONTREAL EXT.;DETROIT
VEGAS;COLORADO;BUFFALO;SAN JOSE
~90~Surfaçage et pause déjeuner
BUFFALO;PITTSBURGH;TORONTO;DETROIT
BOSTON;MONTREAL EXT.;SAN JOSE;MONTREAL DOM.
FLORIDA;VEGAS;COLORADO;ANAHEIM
COLORADO;DETROIT;BUFFALO;MONTREAL DOM.
TORONTO;SAN JOSE;ANAHEIM;MONTREAL EXT.
CHICAGO;FLORIDA;VEGAS;BOSTON
~15~
VEGAS;MONTREAL DOM.;COLORADO;MONTREAL EXT.
BUFFALO;ANAHEIM;BOSTON;SAN JOSE
PITTSBURGH;CHICAGO;FLORIDA;TORONTO
FLORIDA;MONTREAL EXT.;VEGAS;SAN JOSE
COLORADO;BOSTON;TORONTO;ANAHEIM
~15~
DETROIT;PITTSBURGH;CHICAGO;BUFFALO
CHICAGO;SAN JOSE;FLORIDA;ANAHEIM
VEGAS;TORONTO;BUFFALO;BOSTON
MONTREAL DOM.;DETROIT;PITTSBURGH;COLORADO`;

const settings = start => ({ start, end: 1440, gameMinutes: 15, breakMinutes: 4, count: 2 });
function day(key, label, start, text) {
  let n = 0, r = 0;
  const events = text.trim().split('\n').map(line => {
    if (line.startsWith('~')) {
      const [, minutes, name] = line.split('~');
      const e = resurfaceEvent(Number(minutes)); e.id = `${key}-surf-${++r}`; e.label = name || ''; return e;
    }
    const names = line.split(';');
    const e = { id: `${key}-${String(++n).padStart(2, '0')}`, label: '', gameMinutes: 15, breakMinutes: 4,
      zones: [0, 1, 2].map(z => ({ enabled: z < 2, teams: z < 2 ? [id(names[2 * z]), id(names[2 * z + 1])] : ['', ''] })) };
    return e;
  });
  const live = newLive(); live.eventId = events[0].id;
  return { id: key, label, settings: settings(start), events, live };
}

const state = {
  version: 4, title: 'Tournoi des Petits Loups', logos: ['', ''], centerLogo: 'assets/ffhg-u9.png',
  teams: TEAMS.map(([key, name, logo]) => ({ id: 't-' + key, name, logo: `assets/nhl-${logo || key}.png` })),
  days: [day('sam', 'Samedi 5 décembre', 14 * 60 + 30, SATURDAY), day('dim', 'Dimanche 6 décembre', 10 * 60 + 10, SUNDAY)],
  day: 0, autoAdvance: true, horn: true, hornEvery: 0,
};
const checked = validate(state);
writeFileSync(new URL('../app/presets/petits-loups-2026.json', import.meta.url), JSON.stringify(clone(checked), null, 1) + '\n');
console.log('ok', checked.days.map(d => `${d.label}: ${d.events.length} lignes`).join(' · '));
