import {
  STORAGE_KEY, LEASE_KEY, CHANNEL, CLUBS, NHL, cloneState, newDay, clubLabel, suggestLogo, normalizeZones, clone, uid, remaining, timeText, minuteText,
  emptyEvent, isResurface, resurfaceEvent, gapAfter, plannedTimes, eventErrors, createDay, initialState, matchTeams, liveIndex, displayEvent, loadEvent,
  setRemaining, resizeEvent, toggleLive, advanceLive, validate, parseFixtures,
} from './model.js?v=__VERSION__';

const $ = id => document.getElementById(id);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const letter = z => String.fromCharCode(65 + z);
const publicMode = new URLSearchParams(location.search).get('display') === '1';
const sessionId = uid();
// Replaced by the commit id when deployed (see .github/workflows/deploy.yml); version.json tells open pages a newer one is online.
const VERSION = '__VERSION__';
const PRESET = 'presets/petits-loups-2026.json';

let state = initialState(), firstRun = false, isOwner = false, lastSeen = 0, lastSnapshotMs = 0, selectedId = null, channel, storageProblem = false, toastTimeout;
let step = 1;
try { step = Number(sessionStorage.getItem('icetracker-step')) || 1; } catch {}
try { const saved = localStorage.getItem(STORAGE_KEY); if (saved) state = validate(JSON.parse(saved)); else firstRun = true; } catch { storageProblem = true; }
if (!state.live.eventId && state.events.length) loadEvent(state, state.events[0].id);
selectedId = state.live.eventId || state.events[0]?.id;
lastSnapshotMs = remaining(state.live);
try { channel = new BroadcastChannel(CHANNEL); } catch {}

/* ---------- ownership and sync ---------- */
function lease() { try { return JSON.parse(localStorage.getItem(LEASE_KEY) || 'null'); } catch { return null; } }
function writeLease() { try { localStorage.setItem(LEASE_KEY, JSON.stringify({ id: sessionId, time: Date.now() })); } catch { storageProblem = true; } }
function claim(force = false) { const l = lease(); if (!force && l && l.id !== sessionId && Date.now() - l.time < 4000) return false; isOwner = true; writeLease(); return true; }
function own() {
  if (publicMode || !isOwner) return false;
  const l = lease();
  if (l && l.id !== sessionId && Date.now() - l.time < 4000) { isOwner = false; updateOwnership(); return false; }
  return true;
}
function updateOwnership() {
  if (publicMode) return;
  $('ownership').hidden = isOwner;
  const free = ['take-control', 'display-btn', 'files-btn', 'live-chip'];
  for (const el of document.querySelectorAll('#admin button,#admin input,#admin select'))
    el.disabled = !isOwner && !free.includes(el.id) && !el.dataset.step && !el.dataset.goto;
  if (!isOwner) document.querySelectorAll('dialog[open]').forEach(d => d.close());
  updateClock();
}
function send() { if (!isOwner || publicMode) return; channel?.postMessage({ type: 'state', state, sentAt: Date.now() }); }
function save() {
  if (!own()) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); $('save-status').textContent = 'Enregistré dans ce navigateur'; storageProblem = false; }
  catch { $('save-status').textContent = 'Enregistrement impossible · téléchargez une sauvegarde'; if (!storageProblem) toast('Le navigateur n’enregistre plus. Téléchargez une sauvegarde (menu Fichier).'); storageProblem = true; }
  send();
}
function accept(data) {
  if (!data || data.type !== 'state' || (isOwner && !publicMode)) return;
  try { state = validate(data.state); lastSeen = Date.now(); lastSnapshotMs = remaining(state.live); render(); } catch {}
}
if (channel) channel.onmessage = e => { if (e.data?.type === 'request') send(); else accept(e.data); };
window.addEventListener('storage', e => {
  if (e.key === LEASE_KEY && !publicMode && isOwner && lease()?.id !== sessionId) { isOwner = false; updateOwnership(); toast('La régie est passée dans une autre fenêtre.'); }
  if (e.key === STORAGE_KEY && e.newValue && (publicMode || !isOwner)) try { accept({ type: 'state', state: JSON.parse(e.newValue) }); } catch {}
});

/* ---------- helpers ---------- */
function toast(text, undo) {
  const t = $('toast'); t.textContent = text;
  if (undo) {
    const b = document.createElement('button'); b.textContent = 'Annuler';
    b.onclick = () => { if (!own()) return; state = undo; if (!state.events.some(e => e.id === selectedId)) selectedId = state.events[0]?.id; pauseClock(); commit(); t.hidden = true; };
    t.append(b);
  }
  t.hidden = false; clearTimeout(toastTimeout); toastTimeout = setTimeout(() => t.hidden = true, undo ? 12000 : 5000);
}
function pauseClock(s = state) { s.live.remainingMs = remaining(s.live); s.live.running = false; s.live.endAt = null; }
function snapshot() { const old = cloneState(state); pauseClock(old); return old; }
const eventName = (e, i = state.events.indexOf(e)) => !e ? '' : e.label || (isResurface(e) ? 'Surfaçage' : `Créneau ${state.events.slice(0, i + 1).filter(x => !isResurface(x)).length}`);
const selectedEvent = () => state.events.find(e => e.id === selectedId);
const team = id => state.teams.find(t => t.id === id);
const teamName = id => team(id)?.name || 'À définir';
const nextEvent = () => state.events[liveIndex(state) + 1];
const allEvents = () => state.days.flatMap(d => d.events);
const matchCount = id => allEvents().reduce((n, e) => n + e.zones.filter(z => z.enabled && z.teams.includes(id)).length, 0);
const logoImg = (src, cls = '') => src ? `<img class="${cls}" src="${esc(src)}" alt="">` : '';
function commit() { save(); render(); }

/* ---------- rink ---------- */
const markings = `<svg class="rink-lines" viewBox="0 0 1000 425" preserveAspectRatio="none" aria-hidden="true">
<g fill="none" stroke-width="3">
<path d="M55 0v425M945 0v425" stroke="#e0a3a5"/>
<path d="M375 0v425M625 0v425" stroke="#9dbfdf" stroke-width="9"/>
<path d="M500 0v425" stroke="#e0a3a5" stroke-width="6"/>
<circle cx="500" cy="212.5" r="75" stroke="#9dbfdf"/>
<g stroke="#e0a3a5"><circle cx="155" cy="102.5" r="75"/><circle cx="155" cy="322.5" r="75"/><circle cx="845" cy="102.5" r="75"/><circle cx="845" cy="322.5" r="75"/></g>
<path d="M55 182.5a30 30 0 0 1 0 60z" fill="#d6e9f5" stroke="#e0a3a5"/><path d="M945 182.5a30 30 0 0 0 0 60z" fill="#d6e9f5" stroke="#e0a3a5"/>
</g>
<g fill="#e0a3a5"><circle cx="155" cy="102.5" r="5"/><circle cx="155" cy="322.5" r="5"/><circle cx="845" cy="102.5" r="5"/><circle cx="845" cy="322.5" r="5"/><circle cx="400" cy="102.5" r="5"/><circle cx="400" cy="322.5" r="5"/><circle cx="600" cy="102.5" r="5"/><circle cx="600" cy="322.5" r="5"/><circle cx="500" cy="212.5" r="5" fill="#9dbfdf"/></g>
</svg>`;
function options(id) { return `<option value="">— Équipe —</option>${state.teams.map(t => `<option value="${esc(t.id)}" ${id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}`; }
function selectHTML(e, z, side, source = 'table') {
  return `<select data-team="${esc(e.id)}" data-zone="${z}" data-side="${side}" data-focus="${source}-${esc(e.id)}-${z}-${side}" aria-label="${esc(eventName(e))}, zone ${letter(z)}, équipe ${side + 1}">${options(e.zones[z].teams[side])}</select>`;
}
function rinkHTML(e, editable) {
  if (!e) return '<div class="public-idle">Aucun match pour le moment</div>';
  const center = state.centerLogo ? `<img class="center-logo" src="${esc(state.centerLogo)}" alt="">` : '';
  if (isResurface(e)) return `<div class="rink is-resurface">${markings}${center}<div class="resurface-label ${(e.label || '').length > 12 ? 'is-long' : ''}">${esc((e.label || 'Surfaçage').toLocaleUpperCase('fr'))}<small>${e.gameMinutes} min</small></div></div>`;
  const zones = e.zones.map((z, i) => ({ ...z, i })).filter(z => z.enabled);
  const ids = zones.flatMap(z => z.teams);
  return `<div class="rink games-${zones.length}">${markings}${center}<div class="rink-zones">${zones.map(zone => {
    const z = zone.i;
    return `<div class="rink-zone" ${editable ? `data-drop-zone="${z}"` : ''}>
      <div class="zone-title" ${editable ? `draggable="true" data-drag-zone="${z}" title="Glisser pour déplacer ce match"` : ''}>ZONE ${letter(z)}</div>
      ${zone.teams.map((id, side) => {
        const t = team(id), conflict = id && ids.filter(x => x === id).length > 1;
        const between = side ? (editable ? `<button class="zone-swap" data-swap="${z}" aria-label="Inverser les équipes de la zone ${letter(z)}">⇅ Inverser</button>` : '<div class="versus">contre</div>') : '';
        return `${between}<div class="rink-team ${conflict ? 'is-conflict' : ''} ${!id ? 'is-missing' : ''}" ${editable ? `draggable="true" data-drag-slot="${z}-${side}" data-drop-slot="${z}-${side}"` : ''}>
          ${logoImg(t?.logo, 'team-bg')}${editable ? selectHTML(e, z, side, 'rink') : `<div class="team-name">${esc(t?.name || 'À définir')}</div>`}</div>`;
      }).join('')}</div>`;
  }).join('')}</div></div>`;
}

/* ---------- rendering ---------- */
function captureFocus() { const a = document.activeElement; return a?.dataset.focus ? { key: a.dataset.focus, start: a.selectionStart, end: a.selectionEnd } : null; }
function restoreFocus(f) {
  if (!f) return;
  const el = [...document.querySelectorAll('[data-focus]')].find(x => x.dataset.focus === f.key);
  if (el) { el.focus({ preventScroll: true }); if (f.start != null && el.type === 'text') try { el.setSelectionRange(f.start, f.end); } catch {} }
}
function renderSetup() {
  if (document.activeElement !== $('tournament-title')) $('tournament-title').value = state.title;
  const images = { logo0: state.logos[0], logo1: state.logos[1], center: state.centerLogo };
  for (const [key, src] of Object.entries(images)) {
    const slot = document.querySelector(`[data-slot="${key}"]`);
    slot.querySelector('.slot-img').innerHTML = src ? `<img src="${esc(src)}" alt="">` : '<span>Aucune image</span>';
    slot.querySelector('[data-clear]').hidden = !src;
  }
  $('team-count').textContent = `(${state.teams.length})`;
  if ($('team-list').contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  $('team-list').innerHTML = state.teams.length ? state.teams.map(t => {
    const n = matchCount(t.id);
    return `<div class="team-row" data-id="${esc(t.id)}">
      <button class="team-logo-btn" data-logo="${esc(t.id)}" title="Changer le logo" aria-label="Logo de ${esc(t.name)}">${t.logo ? logoImg(t.logo) : '<span>+ logo</span>'}</button>
      <input value="${esc(t.name)}" maxlength="60" data-rename="${esc(t.id)}" data-focus="team-${esc(t.id)}" aria-label="Nom de l’équipe">
      <span class="team-matches">${n} match${n > 1 ? 's' : ''}</span>
      <button class="remove-team" data-remove="${esc(t.id)}" aria-label="Supprimer ${esc(t.name)}">×</button></div>`;
  }).join('') : '<p class="muted">Aucune équipe. Ajoutez-en ci-dessous ou collez une liste.</p>';
}
function renderDays() {
  const day = state.days[state.day];
  $('day-tabs').innerHTML = state.days.map((d, i) => `<button class="day-tab ${i === state.day ? 'active' : ''}" data-day="${i}" aria-pressed="${i === state.day}">${esc(d.label || `Jour ${i + 1}`)}${i === state.day ? '' : `<small>${d.live.eventId && d.live.eventId !== d.events[0]?.id ? 'en cours' : ''}</small>`}</button>`).join('');
  if (document.activeElement !== $('day-label')) $('day-label').value = day.label;
  $('delete-day-btn').disabled = state.days.length < 2 || !isOwner;
  $('add-day-btn').disabled = state.days.length >= 7 || !isOwner;
}
function renderSchedule() {
  const times = plannedTimes(state), shown = displayEvent(state)?.id;
  const nGames = state.events.filter(e => !isResurface(e)).length, nRes = state.events.length - nGames;
  $('event-count').textContent = !state.events.length ? 'Planning vide' : `${nGames} créneau${nGames > 1 ? 'x' : ''}${nRes ? ` · ${nRes} surfaçage${nRes > 1 ? 's' : ''}` : ''} · ${times.length ? minuteText(times[0].start) + '–' + minuteText(times.at(-1).end) : 'planning vide'}`;
  if (document.activeElement !== $('plan-start')) $('plan-start').value = minuteText(state.settings.start);
  if (!state.events.length) { $('schedule').innerHTML = `<tr><td colspan="7" class="empty-plan"><p>Aucun créneau pour l’instant.</p><p class="muted">${state.teams.length ? `Créez les créneaux de la journée : début, fin, durée de jeu et de pause. Les équipes saisies (${state.teams.length}) peuvent être réparties automatiquement.` : 'Ajoutez d’abord les équipes à l’étape 1, ou collez directement les matchs depuis un tableur.'}</p><div><button class="primary" data-open-dialog="day-btn">Créer les créneaux</button><button data-open-dialog="paste-btn">Coller depuis un tableur</button></div></td></tr>`; return; }
  const gap = (a, b) => `<tr class="insert-row"><td colspan="7"><button class="insert-btn" data-insert-after="${esc(a.id)}" title="Ajouter un surfaçage entre ${esc(eventName(a))} et ${esc(eventName(b))}">+ Surfaçage</button></td></tr>`;
  $('schedule').innerHTML = state.events.map((e, i) => {
    const before = i > 0 && !isResurface(e) && !isResurface(state.events[i - 1]) ? gap(state.events[i - 1], e) : '';
    if (isResurface(e)) {
      const live = shown === e.id;
      return `<tr class="resurface-row ${e.id === selectedId ? 'selected' : ''} ${live ? 'is-live' : ''}" data-row="${esc(e.id)}">
        <td><button class="event-number" data-select="${esc(e.id)}">${esc(eventName(e, i))}${live ? '<small class="live-badge">À l’écran</small>' : ''}</button></td>
        <td class="planned-time">${minuteText(times[i].start)}<small>${minuteText(times[i].end)}</small></td>
        <td><div class="duration-cell"><input type="number" min="1" max="180" value="${e.gameMinutes}" data-duration="${esc(e.id)}" data-kind="gameMinutes" data-focus="game-${esc(e.id)}" aria-label="Durée du surfaçage (minutes)"><span>min</span></div></td>
        <td colspan="3" class="resurface-cell">${esc(e.label || 'Surfaçage de la glace')}</td>
        <td><button class="row-delete" data-delete="${esc(e.id)}" title="Supprimer ce surfaçage" aria-label="Supprimer ce surfaçage">×</button></td></tr>`;
    }
    const errors = eventErrors(e, state.teams), live = shown === e.id, all = e.zones.every(z => z.enabled);
    return `<tr class="${e.id === selectedId ? 'selected' : ''} ${live ? 'is-live' : ''} ${errors.length ? 'has-error' : ''}" data-row="${esc(e.id)}">
      <td><button class="event-number" data-select="${esc(e.id)}" title="${esc(errors.join(' · '))}">${esc(eventName(e, i))}${live ? `<small class="live-badge">${state.live.phase === 'break' ? 'Après la pause' : 'À l’écran'}</small>` : errors.length ? '<small>À compléter</small>' : ''}</button></td>
      <td class="planned-time">${minuteText(times[i].start)}<small>${minuteText(times[i].end)}</small></td>
      <td><div class="duration-cell"><input type="number" min="1" max="180" value="${e.gameMinutes}" data-duration="${esc(e.id)}" data-kind="gameMinutes" data-focus="game-${esc(e.id)}" aria-label="Durée de jeu, ${esc(eventName(e, i))}"><span>/</span><input type="number" min="0" max="60" value="${e.breakMinutes}" data-duration="${esc(e.id)}" data-kind="breakMinutes" data-focus="break-${esc(e.id)}" aria-label="Durée de pause, ${esc(eventName(e, i))}"></div></td>
      ${e.zones.map((zone, z) => `<td class="fixture-cell">${zone.enabled
        ? `<div class="cell-wrap">${selectHTML(e, z, 0)}${selectHTML(e, z, 1)}${all ? `<button class="zone-off-btn" data-disable="${esc(e.id)}" data-zone="${z}" title="Retirer ce match (passer à 2 matchs)" aria-label="Retirer le match de la zone ${letter(z)}">×</button>` : ''}</div>`
        : `<button class="unused-zone" data-enable="${esc(e.id)}" data-zone="${z}">+ 3ᵉ match</button>`}</td>`).join('')}
      <td><button class="row-menu" data-select="${esc(e.id)}" aria-label="Modifier ${esc(eventName(e, i))}">⋯</button></td></tr>`.replace(/^/, before);
  }).join('');
}
function renderPlacement() {
  let e = selectedEvent();
  if (!e) { selectedId = state.events[0]?.id; e = selectedEvent(); }
  $('placement-panel').hidden = !e;
  if (!e) return;
  const i = state.events.indexOf(e), timing = plannedTimes(state)[i], shown = displayEvent(state)?.id === e.id, n = e.zones.filter(z => z.enabled).length, rs = isResurface(e);
  $('placement-panel').classList.toggle('is-resurface', rs);
  if (document.activeElement !== $('resurface-minutes')) $('resurface-minutes').value = e.gameMinutes;
  $('preview-status').textContent = shown ? (state.live.phase === 'break' ? 'PROCHAIN · À L’ÉCRAN · MODIFICATIONS EN DIRECT' : rs ? 'À L’ÉCRAN' : 'À L’ÉCRAN · MODIFICATIONS EN DIRECT') : 'APERÇU · PAS À L’ÉCRAN';
  $('preview-label').textContent = eventName(e);
  $('preview-time').textContent = `${minuteText(timing.start)} – ${minuteText(timing.end)} · ${rs ? 'surfaçage de la glace' : `${n} matchs`}`;
  $('show-event').textContent = shown ? 'À l’écran' : 'Afficher';
  $('show-event').disabled = shown || !isOwner;
  $('rink-editor').innerHTML = rinkHTML(e, true);
  $('selected-count').value = n;
  $('selected-game').value = e.gameMinutes;
  $('selected-break').value = e.breakMinutes;
  if (document.activeElement !== $('event-label')) $('event-label').value = e.label;
  $('event-errors').textContent = eventErrors(e, state.teams).join(' · ');
  $('move-up-btn').disabled = i === 0 || !isOwner;
  $('move-down-btn').disabled = i === state.events.length - 1 || !isOwner;
  $('delete-btn').disabled = e.id === state.live.eventId || !isOwner;
}
function renderUpcoming() {
  const start = Math.max(0, state.events.indexOf(displayEvent(state)) + 1);
  const list = state.events.slice(start, start + 3);
  $('upcoming').innerHTML = list.length ? list.map(e => isResurface(e) ? `<button class="upcoming-row is-resurface" data-open="${esc(e.id)}"><strong>${esc(eventName(e))}</strong><span>${e.gameMinutes} min</span></button>` : `<button class="upcoming-row" data-open="${esc(e.id)}"><strong>${esc(eventName(e))}</strong>${e.zones.filter(z => z.enabled).map((z, k) => `<span>${letter(k)} · ${esc(teamName(z.teams[0]))} – ${esc(teamName(z.teams[1]))}</span>`).join('')}${eventErrors(e, state.teams).length ? '<em>À compléter</em>' : ''}</button>`).join('') : `<p class="muted">${state.events.length ? 'Fin du planning.' : 'Aucun créneau prévu (étape 2).'}</p>`;
}
let lastPublic = '';
function renderPublic() {
  const e = displayEvent(state), html = rinkHTML(e, false);
  if (html !== lastPublic) { $('public-rink').innerHTML = html; lastPublic = html; }
  $('public-title').textContent = state.title;
  for (let i = 0; i < 2; i++) $('public-logo' + (i + 1)).innerHTML = state.logos[i] ? `<img src="${esc(state.logos[i])}" alt="">` : '';
  $('public-event').textContent = state.live.phase === 'finished' ? 'Fin des matchs' : isResurface(e) && state.live.phase !== 'break' ? (e.label || 'Surfaçage de la glace') : e ? eventName(e) : 'En attente';
  $('public-next').textContent = state.live.phase === 'break' ? (isResurface(e) ? 'Ensuite : surfaçage' : 'Prochains matchs') : nextEvent() ? `${isResurface(e) ? 'Reprise' : 'À suivre'} : ${eventName(nextEvent())}` : '';
  updateClock();
}
function render() {
  if (publicMode) { renderPublic(); return; }
  const f = captureFocus();
  document.body.classList.remove('step-1', 'step-2', 'step-3');
  document.body.classList.add(`step-${step}`);
  document.querySelectorAll('[data-step]').forEach(b => b.classList.toggle('active', Number(b.dataset.step) === step));
  $('header-title').textContent = state.title || 'Tournoi';
  $('auto-advance').checked = state.autoAdvance;
  $('horn-enabled').checked = state.horn;
  $('horn-every').value = String(state.hornEvery);
  if (step === 1) renderSetup();
  if (step === 2) renderSchedule();
  if (step === 3) { const d = displayEvent(state); if (d) selectedId = d.id; renderUpcoming(); }
  if (step > 1) { renderDays(); renderPlacement(); }
  updateClock();
  restoreFocus(f);
}
function updateClock() {
  const connected = Date.now() - lastSeen < 4000;
  const ms = publicMode && !connected ? lastSnapshotMs : remaining(state.live);
  const text = timeText(ms), phase = state.live.phase, active = displayEvent(state), rs = phase === 'game' && isResurface(active);
  if (publicMode) {
    $('public-clock').textContent = text;
    $('public-phase').textContent = !connected ? 'CONNEXION INTERROMPUE' : phase === 'finished' ? 'TERMINÉ' : phase === 'break' ? 'PAUSE' : rs ? 'SURFAÇAGE' : state.live.running ? 'EN JEU' : 'EN ATTENTE';
    $('public-clock').closest('.public-clock-row').classList.toggle('is-break', phase === 'break' || rs);
    $('connection-warning').hidden = connected;
    return;
  }
  $('clock').textContent = text;
  const phaseText = phase === 'break' ? 'Pause' : phase === 'finished' ? 'Terminé' : rs ? 'Surfaçage' : state.live.running ? 'En jeu' : 'En attente';
  $('phase-label').textContent = phaseText;
  $('live-label').textContent = active ? eventName(active) : phase === 'finished' ? 'Planning terminé' : 'Aucun créneau';
  $('live-next').textContent = phase === 'break' ? 'Se joue après la pause' : nextEvent() ? `À suivre : ${eventName(nextEvent())}` : '';
  $('live-chip').hidden = step === 3 || !state.live.eventId;
  $('live-chip').textContent = `${state.live.running ? '●' : '❚❚'} ${active ? eventName(active) : '—'} · ${phaseText} ${text}`;
  $('live-chip').classList.toggle('is-running', state.live.running);
  $('run-btn').textContent = state.live.running ? 'Arrêter le chrono' : ms <= 0 ? 'Temps écoulé' : phase === 'break' ? 'Démarrer la pause' : rs ? 'Démarrer le surfaçage' : 'Démarrer';
  $('run-btn').disabled = !isOwner || ms <= 0 || phase === 'finished' || !state.live.eventId;
  $('phase-btn').textContent = phase === 'break' ? 'Passer au jeu' : rs ? 'Terminer le surfaçage' : gapAfter(state, liveIndex(state)) > 0 ? 'Passer en pause' : 'Passer à la suite';
  $('phase-btn').disabled = !isOwner || phase === 'finished' || !state.live.eventId;
  $('time-btn').disabled = !isOwner || phase === 'finished' || !state.live.eventId;
}
function setStep(n, focusId) {
  step = n; try { sessionStorage.setItem('icetracker-step', n); } catch {}
  if (focusId) selectedId = focusId;
  render(); window.scrollTo(0, 0);
}
document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => setStep(Number(b.dataset.step)));
document.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => setStep(Number(b.dataset.goto)));
$('live-chip').onclick = () => setStep(3);
$('upcoming').onclick = e => { const b = e.target.closest('[data-open]'); if (b) setStep(2, b.dataset.open); };

/* ---------- step 1: tournament and teams ---------- */
$('tournament-title').oninput = e => { if (!own()) return; state.title = e.target.value; $('header-title').textContent = state.title || 'Tournoi'; save(); };
async function readImage(file, maxW = 512, maxH = 512) {
  if (!file) return '';
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) throw Error('Utilisez une image PNG, JPG, WebP ou GIF.');
  if (file.size > 15 * 1024 * 1024) throw Error('Image trop lourde (15 Mo maximum).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(Error('Image illisible.')); i.src = url; });
    const scale = Math.min(1, maxW / img.width, maxH / img.height), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', .88);
  } finally { URL.revokeObjectURL(url); }
}
// Logo picker shared by team logos and the two tournament logos.
let logoTarget = null;
$('logo-grid').innerHTML = `<button class="logo-choice" data-src="assets/ffhg.png"><img src="assets/ffhg.png" alt=""><span>FFHG</span></button><button class="logo-choice" data-src="assets/ffhg-u9.png"><img src="assets/ffhg-u9.png" alt=""><span>FFHG · Label Hockey U9</span></button>` + CLUBS.map(f => `<button class="logo-choice" data-src="assets/${f}.png"><img src="assets/${f}.png" alt="" loading="lazy"><span>${esc(clubLabel(f))}</span></button>`).join('') + NHL.map(f => `<button class="logo-choice" data-src="assets/nhl-${f}.png"><img src="assets/nhl-${f}.png" alt="" loading="lazy"><span>${esc(clubLabel(f))} (NHL)</span></button>`).join('');
function setLogo(src) {
  if (!own() || !logoTarget) return;
  if (logoTarget === 'center') state.centerLogo = src;
  else if (logoTarget.startsWith('logo')) state.logos[Number(logoTarget.slice(4))] = src;
  else { const t = team(logoTarget); if (t) t.logo = src; }
  $('logo-dialog').close(); commit();
}
function openLogoPicker(target, title) { if (!own()) return; logoTarget = target; $('logo-dialog-title').textContent = title; $('logo-dialog').showModal(); }
$('logo-grid').onclick = e => { const b = e.target.closest('[data-src]'); if (b) setLogo(b.dataset.src); };
$('logo-none').onclick = () => setLogo('');
$('logo-upload').onchange = async e => { try { setLogo(await readImage(e.target.files[0])); } catch (err) { toast(err.message); } e.target.value = ''; };
$('setup-page').addEventListener('click', e => {
  const pick = e.target.closest('[data-pick]')?.dataset.pick, clear = e.target.closest('[data-clear]')?.dataset.clear;
  if (pick) openLogoPicker(pick, { logo0: 'Logo de gauche', logo1: 'Logo de droite', center: 'Logo au centre de la glace' }[pick]);
  if (clear && own()) { if (clear === 'center') state.centerLogo = ''; else state.logos[Number(clear.slice(4))] = ''; commit(); }
});
$('team-list').onclick = e => {
  const logo = e.target.closest('[data-logo]')?.dataset.logo, remove = e.target.closest('[data-remove]')?.dataset.remove;
  if (logo) openLogoPicker(logo, `Logo de ${teamName(logo)}`);
  if (remove && own()) {
    const t = team(remove), n = matchCount(remove);
    const doIt = () => { const old = snapshot(); state.teams = state.teams.filter(x => x.id !== remove); for (const ev of allEvents()) for (const z of ev.zones) z.teams = z.teams.map(id => id === remove ? '' : id); commit(); toast(`Équipe supprimée : ${t.name}.`, old); };
    if (n) confirm(`Supprimer ${t.name} ?`, `<p>L’équipe sera retirée de ${n} match${n > 1 ? 's' : ''} ; sa place restera « À définir ».</p>`, 'Supprimer', doIt); else doIt();
  }
};
$('team-list').onchange = e => {
  const id = e.target.dataset.rename; if (!id || !own()) return;
  const name = e.target.value.trim(), t = team(id);
  if (!name) { e.target.value = t.name; return; }
  if (state.teams.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) { toast('Ce nom existe déjà.'); e.target.value = t.name; return; }
  t.name = name; if (!t.logo) t.logo = suggestLogo(name);
  commit();
};
$('team-list').onkeydown = e => { if (e.key === 'Enter' && e.target.dataset.rename) e.target.blur(); };
$('add-team-form').onsubmit = e => {
  e.preventDefault(); if (!own()) return;
  const name = $('new-team').value.trim(); if (!name) return;
  if (state.teams.some(x => x.name.toLowerCase() === name.toLowerCase())) return toast('Ce nom existe déjà.');
  if (state.teams.length >= 100 || name.length > 60) return toast('100 équipes maximum, 60 caractères par nom.');
  state.teams.push({ id: uid(), name, logo: suggestLogo(name) });
  $('new-team').value = ''; commit(); $('new-team').focus();
};
// Bulk paste keeps identities by name (see matchTeams).
let draftTeams = [];
function syncDraftTeams() {
  const names = $('team-names').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  draftTeams = matchTeams(state.teams, names).map(t => ({ ...t, logo: t.logo || suggestLogo(t.name) }));
  const kept = new Set(draftTeams.map(t => t.id)), lines = [];
  for (const t of draftTeams) { const o = team(t.id); if (!o) lines.push(`Nouvelle : ${esc(t.name)}`); else if (o.name !== t.name) lines.push(`Renommée : ${esc(o.name)} → ${esc(t.name)}`); }
  for (const o of state.teams) if (!kept.has(o.id)) { const n = matchCount(o.id); lines.push(`<span class="danger-text">Supprimée : ${esc(o.name)}${n ? ` (retirée de ${n} match${n > 1 ? 's' : ''})` : ''}</span>`); }
  $('team-changes').innerHTML = lines.join('<br>');
}
$('bulk-btn').onclick = () => { if (!own()) return; $('team-names').value = state.teams.map(t => t.name).join('\n'); $('team-changes').innerHTML = ''; $('bulk-dialog').showModal(); };
$('team-names').oninput = syncDraftTeams;
$('bulk-form').onsubmit = e => {
  e.preventDefault(); if (!own()) return; syncDraftTeams();
  if (draftTeams.length > 100 || draftTeams.some(t => t.name.length > 60)) return toast('100 équipes maximum, 60 caractères par nom.');
  if (new Set(draftTeams.map(t => t.name.toLowerCase())).size < draftTeams.length) return toast('Chaque équipe doit avoir un nom différent (ex. : Rouen 1 et Rouen 2).');
  const old = snapshot();
  state.teams = clone(draftTeams);
  for (const ev of allEvents()) for (const z of ev.zones) z.teams = z.teams.map(id => state.teams.some(t => t.id === id) ? id : '');
  commit(); $('bulk-dialog').close(); toast('Équipes mises à jour dans tout le planning.', old);
};

/* ---------- step 2: planning ---------- */
function setTeam(eid, z, side, id) { if (!own()) return; state.events.find(e => e.id === eid).zones[z].teams[side] = id; selectedId = eid; commit(); }
function changeDuration(id, key, value) {
  if (!own()) return;
  const max = key === 'gameMinutes' ? 180 : 60, min = key === 'gameMinutes' ? 1 : 0;
  if (!Number.isInteger(value) || value < min || value > max) { toast(`Durée possible : de ${min} à ${max} minutes.`); render(); return; }
  resizeEvent(state, id, key, value); commit();
}
function setZoneEnabled(ev, z, on) { ev.zones[z].enabled = on; normalizeZones(ev); }
$('schedule').onchange = e => {
  const t = e.target;
  if (t.dataset.team) setTeam(t.dataset.team, Number(t.dataset.zone), Number(t.dataset.side), t.value);
  else if (t.dataset.duration) changeDuration(t.dataset.duration, t.dataset.kind, Number(t.value));
};
$('schedule').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.openDialog) { $(b.dataset.openDialog).click(); return; }
  if (b.dataset.select) { selectedId = b.dataset.select; render(); return; }
  if (b.dataset.insertAfter && own()) { const i = state.events.findIndex(x => x.id === b.dataset.insertAfter), ev = resurfaceEvent(15); state.events.splice(i + 1, 0, ev); selectedId = ev.id; commit(); return; }
  if (b.dataset.delete) { deleteEvent(b.dataset.delete); return; }
  if ((b.dataset.enable || b.dataset.disable) && own()) {
    const id = b.dataset.enable || b.dataset.disable;
    setZoneEnabled(state.events.find(e => e.id === id), Number(b.dataset.zone), !!b.dataset.enable);
    selectedId = id; commit();
  }
};
$('rink-editor').onchange = e => { const t = e.target; if (t.dataset.team) setTeam(t.dataset.team, Number(t.dataset.zone), Number(t.dataset.side), t.value); };
$('rink-editor').onclick = e => { const b = e.target.closest('[data-swap]'); if (b && own()) { selectedEvent().zones[Number(b.dataset.swap)].teams.reverse(); commit(); } };
let dragged = null;
$('rink-editor').ondragstart = e => {
  const slot = e.target.closest('[data-drag-slot]'), zone = e.target.closest('[data-drag-zone]');
  if (!own() || e.target.tagName === 'SELECT') { e.preventDefault(); return; }
  dragged = zone ? { type: 'zone', value: zone.dataset.dragZone, event: selectedId } : slot ? { type: 'slot', value: slot.dataset.dragSlot, event: selectedId } : null;
  if (dragged) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'ice-placement'); } else e.preventDefault();
};
$('rink-editor').ondragover = e => {
  if (!dragged) return;
  const t = e.target.closest(dragged.type === 'slot' ? '[data-drop-slot]' : '[data-drop-zone]');
  if (t) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; document.querySelectorAll('.drop-target').forEach(x => x.classList.remove('drop-target')); t.classList.add('drop-target'); }
};
$('rink-editor').ondragend = () => { dragged = null; document.querySelectorAll('.drop-target').forEach(x => x.classList.remove('drop-target')); };
$('rink-editor').ondrop = e => {
  e.preventDefault();
  if (!own() || !dragged || dragged.event !== selectedId) return;
  const ev = selectedEvent();
  if (dragged.type === 'slot') {
    const target = e.target.closest('[data-drop-slot]'); if (!target) return;
    const [a, b] = dragged.value.split('-').map(Number), [c, d] = target.dataset.dropSlot.split('-').map(Number);
    [ev.zones[a].teams[b], ev.zones[c].teams[d]] = [ev.zones[c].teams[d], ev.zones[a].teams[b]];
  } else {
    const target = e.target.closest('[data-drop-zone]'); if (!target) return;
    const a = Number(dragged.value), b = Number(target.dataset.dropZone);
    [ev.zones[a], ev.zones[b]] = [ev.zones[b], ev.zones[a]];
  }
  dragged = null; commit();
};
$('selected-count').onchange = e => {
  if (!own()) return; const ev = selectedEvent();
  if (Number(e.target.value) === 3) ev.zones.forEach(z => z.enabled = true);
  else { normalizeZones(ev); ev.zones[2].enabled = false; }
  commit();
};
$('selected-game').onchange = e => changeDuration(selectedId, 'gameMinutes', Number(e.target.value));
$('selected-break').onchange = e => changeDuration(selectedId, 'breakMinutes', Number(e.target.value));
$('event-label').onchange = e => { if (!own()) return; selectedEvent().label = e.target.value.trim(); commit(); };
const toMinutes = text => { const [h, m] = String(text).split(':').map(Number); return h * 60 + m; };
$('plan-start').onchange = e => {
  if (!own()) return; const m = toMinutes(e.target.value);
  if (!Number.isInteger(m) || m < 0 || m > 1439) { render(); return; }
  state.settings.start = m; state.settings.end = Math.min(1440, Math.max(state.settings.end, m + 1)); commit();
};
function confirm(title, body, button, action) {
  $('confirm-title').textContent = title; $('confirm-body').innerHTML = body; $('confirm-btn').textContent = button;
  $('confirm-btn').onclick = () => { if (!own()) return; action(); $('confirm-dialog').close(); };
  $('confirm-dialog').showModal();
}
$('show-event').onclick = () => {
  if (!own()) return; const e = selectedEvent();
  if (!e || displayEvent(state)?.id === e.id) return;
  confirm(`Afficher « ${eventName(e)} » ?`,
    isResurface(e) ? `<p>Le surfaçage passe sur l’écran public. Le chrono est remis à <strong>${e.gameMinutes}:00</strong>, arrêté.</p>` : `<p>Ces matchs remplacent ceux de l’écran public. Le chrono est remis à <strong>${e.gameMinutes}:00</strong>, arrêté.</p>${e.zones.map((z, k) => z.enabled ? `<div class="fixture-review">Zone ${letter(k)} : ${z.teams.map(teamName).map(esc).join(' – ')}</div>` : '').join('')}`,
    'Afficher', () => { const old = snapshot(); loadEvent(state, e.id); commit(); toast('Affiché sur l’écran public. Chrono arrêté.', old); });
};
$('add-btn').onclick = () => {
  if (!own()) return;
  const ev = emptyEvent(state.settings.gameMinutes, state.settings.breakMinutes, state.settings.count);
  state.events.push(ev); selectedId = ev.id; if (!state.live.eventId) loadEvent(state, ev.id);
  commit(); document.querySelector(`[data-row="${ev.id}"]`)?.scrollIntoView({ block: 'nearest' });
};
$('duplicate-btn').onclick = () => { if (!own()) return; const ev = clone(selectedEvent()); ev.id = uid(); state.events.splice(state.events.findIndex(e => e.id === selectedId) + 1, 0, ev); selectedId = ev.id; commit(); };
function moveEvent(delta) { if (!own()) return; const i = state.events.findIndex(e => e.id === selectedId), j = i + delta; if (j < 0 || j >= state.events.length) return; [state.events[i], state.events[j]] = [state.events[j], state.events[i]]; commit(); }
$('move-up-btn').onclick = () => moveEvent(-1);
$('move-down-btn').onclick = () => moveEvent(1);
function deleteEvent(id) {
  if (!own()) return; const ev = state.events.find(e => e.id === id); if (!ev) return;
  if (ev.id === state.live.eventId) return toast(isResurface(ev) ? 'Ce surfaçage est en cours : passez à la suite avant de le supprimer.' : 'Ce créneau est à l’écran : affichez-en un autre avant de le supprimer.');
  const old = snapshot(), i = state.events.indexOf(ev);
  state.events.splice(i, 1); if (selectedId === id) selectedId = state.events[Math.min(i, state.events.length - 1)]?.id; commit(); toast(isResurface(ev) ? 'Surfaçage supprimé.' : 'Créneau supprimé.', old);
}
$('delete-btn').onclick = () => deleteEvent(selectedId);
$('resurface-minutes').onchange = e => changeDuration(selectedId, 'gameMinutes', Number(e.target.value));
function daySettings() { return { start: toMinutes($('day-start').value), end: toMinutes($('day-end').value), gameMinutes: Number($('day-game').value), breakMinutes: Number($('day-break').value), count: Number($('day-count').value) }; }
function daySummary() {
  const c = daySettings();
  if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || c.end <= c.start || c.gameMinutes < 1 || c.breakMinutes < 0) { $('day-summary').textContent = 'Vérifiez les horaires et les durées.'; return; }
  const n = Math.min(200, Math.floor((c.end - c.start + c.breakMinutes) / (c.gameMinutes + c.breakMinutes)));
  $('day-summary').textContent = n > 0 ? `${n} créneau${n > 1 ? 'x' : ''} · ${c.count} matchs par créneau · fin prévue à ${minuteText(c.start + n * c.gameMinutes + (n - 1) * c.breakMinutes)}` : 'Pas assez de temps pour un créneau complet.';
}
$('day-btn').onclick = () => { if (!own()) return; const c = state.settings; $('day-start').value = minuteText(c.start); $('day-end').value = minuteText(c.end); $('day-game').value = c.gameMinutes; $('day-break').value = c.breakMinutes; $('day-count').value = c.count; daySummary(); $('day-dialog').showModal(); };
$('day-form').oninput = daySummary;
$('day-form').onsubmit = e => {
  e.preventDefault(); if (!own()) return; const settings = daySettings();
  if (settings.end <= settings.start || settings.gameMinutes > settings.end - settings.start) return toast('Pas assez de temps pour un créneau complet.');
  if ($('day-fill').checked && state.teams.length < settings.count * 2) return toast(`Il faut au moins ${settings.count * 2} équipes (étape 1), sinon décochez « Répartir les équipes automatiquement ».`);
  const old = snapshot(); state.settings = settings; state.events = createDay(settings, state.teams, $('day-fill').checked);
  loadEvent(state, state.events[0].id); selectedId = state.events[0].id; commit(); $('day-dialog').close(); toast(`Planning créé : ${state.events.length} créneau${state.events.length > 1 ? 'x' : ''}.`, old);
};
$('paste-btn').onclick = () => { if (!own()) return; $('paste-duration').textContent = `${state.settings.gameMinutes} min de jeu + ${state.settings.breakMinutes} min de pause`; $('paste-dialog').showModal(); };
$('paste-form').onsubmit = e => {
  e.preventDefault(); if (!own()) return;
  try {
    const parsed = parseFixtures($('fixtures-text').value, state.teams, state.settings), old = snapshot();
    for (const t of parsed.teams) if (!t.logo) t.logo = suggestLogo(t.name);
    state.teams = parsed.teams; state.events = parsed.events; loadEvent(state, state.events[0].id); selectedId = state.events[0].id;
    commit(); $('paste-dialog').close(); toast(`Planning importé : ${state.events.length} créneau${state.events.length > 1 ? 'x' : ''}.`, old);
  } catch (err) { toast(err.message); }
};

/* ---------- days ---------- */
const dayName = (i = state.day) => state.days[i].label || `Jour ${i + 1}`;
function showDay(i) {
  pauseClock(); state.day = i; hornTrack = { id: null, k: 0 };
  if (!state.live.eventId && state.events.length) loadEvent(state, state.events[0].id);
  selectedId = displayEvent(state)?.id || state.events[0]?.id; commit();
}
$('day-tabs').onclick = e => {
  const i = Number(e.target.closest('[data-day]')?.dataset.day); if (!Number.isInteger(i) || i === state.day || !own()) return;
  const go = () => { showDay(i); toast(`${dayName()} : c’est ce jour qui passe sur l’écran public.`); };
  if (state.live.running) confirm(`Passer à « ${dayName(i)} » ?`, `<p>Le chrono de « ${esc(dayName())} » est en marche : il sera arrêté. L’écran public affichera « ${esc(dayName(i))} ».</p>`, 'Changer de jour', go); else go();
};
$('add-day-btn').onclick = () => {
  if (!own() || state.days.length >= 7) return;
  const old = snapshot(); state.days.push(newDay(`Jour ${state.days.length + 1}`, state.settings)); showDay(state.days.length - 1);
  toast(`${dayName()} ajouté : créez ses créneaux.`, old);
};
$('day-label').onchange = e => { if (!own()) return; state.days[state.day].label = e.target.value.trim().slice(0, 60); commit(); };
$('day-label').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('delete-day-btn').onclick = () => {
  if (!own() || state.days.length < 2) return; const n = state.events.length;
  confirm(`Supprimer « ${dayName()} » ?`, `<p>Ses ${n} ligne${n > 1 ? 's' : ''} de planning seront effacées. Les équipes sont conservées. Vous pourrez encore annuler juste après.</p>`, 'Supprimer ce jour',
    () => { const old = snapshot(), name = dayName(), i = state.day; pauseClock(); state.day = Math.max(0, i - 1); state.days.splice(i, 1); showDay(state.day); toast(`Jour supprimé : ${name}.`, old); });
};

/* ---------- step 3: live ---------- */
let audio;
function horn() { if (!own()) return; audio ||= new Audio('assets/horn.mp3'); audio.currentTime = 0; audio.volume = .7; audio.play().catch(() => toast('La sirène ne sonne pas. Vérifiez le son de l’ordinateur et du navigateur.')); }
function unlockSound() { if (audio) return; audio = new Audio('assets/horn.mp3'); audio.volume = 0; audio.play()?.then(() => { audio.pause(); audio.currentTime = 0; audio.volume = .7; }).catch(() => { audio.volume = .7; }); }
function run() { if (!own()) return; try { unlockSound(); toggleLive(state); commit(); } catch (err) { toast(err.message); } }
$('run-btn').onclick = run;
$('auto-advance').onchange = e => { if (!own()) return; state.autoAdvance = e.target.checked; save(); };
$('horn-enabled').onchange = e => { if (!own()) return; state.horn = e.target.checked; if (state.horn) unlockSound(); save(); };
$('horn-every').onchange = e => { if (!own()) return; state.hornEvery = Number(e.target.value); if (state.hornEvery) unlockSound(); hornTrack = { id: null, k: 0 }; save(); };
$('horn-btn').onclick = () => { if (own()) horn(); };
// Interval siren: sounds each time the elapsed game time crosses a multiple of hornEvery (not at the very end: the end siren covers that).
let hornTrack = { id: null, k: 0 };
function checkIntervalHorn() {
  const every = state.hornEvery * 1000, e = displayEvent(state), L = state.live;
  if (!every || L.phase !== 'game' || !e || isResurface(e)) { hornTrack = { id: null, k: 0 }; return; }
  const left = remaining(L), k = Math.floor((e.gameMinutes * 60000 - left) / every);
  if (hornTrack.id === L.eventId && L.running && k > hornTrack.k && left > 1500) horn();
  hornTrack = { id: L.eventId, k };
}
$('phase-btn').onclick = () => {
  if (!own()) return; const phase = state.live.phase;
  const cur = displayEvent(state), pause = phase === 'game' && gapAfter(state, liveIndex(state)) > 0;
  confirm(phase === 'break' ? 'Terminer la pause maintenant ?' : isResurface(cur) ? 'Terminer le surfaçage maintenant ?' : 'Terminer les matchs maintenant ?',
    `<p>${pause ? 'La pause commencera.' : nextEvent() || phase === 'break' ? `Suite : ${eventName(phase === 'break' ? cur : nextEvent())}.` : 'Ce sera la fin du planning.'} ${!pause && !nextEvent() && phase !== 'break' ? '' : state.autoAdvance ? 'Enchaînement automatique activé.' : 'Le chrono suivant restera arrêté.'}</p>`,
    'Terminer maintenant', () => { advanceLive(state, Date.now(), true); commit(); });
};
$('time-btn').onclick = () => { if (!own()) return; const sec = Math.ceil(remaining(state.live) / 1000); $('time-min').value = Math.floor(sec / 60); $('time-sec').value = sec % 60; $('time-dialog').showModal(); };
$('time-form').onsubmit = e => {
  e.preventDefault(); if (!own()) return;
  const ms = (Number($('time-min').value) * 60 + Number($('time-sec').value)) * 1000;
  if (ms > 10800000) return toast('Maximum : 180 minutes.');
  setRemaining(state, ms); hornTrack = { id: null, k: 0 }; commit(); $('time-dialog').close();
};

/* ---------- files and display ---------- */
function download(text, type, name) { const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
$('files-btn').onclick = () => $('files-dialog').showModal();
const slug = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tournoi';
function exportConfig() { download(JSON.stringify(snapshot(), null, 1), 'application/json', `${slug(state.title)}.json`); }
$('export-json').onclick = $('export-setup').onclick = exportConfig;
async function fetchPreset() {
  const r = await fetch(`${PRESET}?v=${VERSION}`, { cache: 'no-cache' });
  if (!r.ok) throw Error('Configuration par défaut introuvable.');
  return validate(await r.json());
}
function offerImport(data, what) {
  pauseClock(data); $('files-dialog').close();
  const games = data.days.reduce((n, d) => n + d.events.filter(e => !isResurface(e)).length, 0);
  confirm(`${what} ?`, `<p><strong>${esc(data.title)}</strong> · ${data.teams.length} équipe${data.teams.length > 1 ? 's' : ''} · ${data.days.map(d => esc(d.label || 'Jour')).join(', ')} · ${games} créneau${games > 1 ? 'x' : ''}.<br>Le tournoi actuel sera remplacé (exportez-le avant si besoin). Le chrono sera arrêté.</p>`, 'Remplacer',
    () => { const old = snapshot(); state = data; selectedId = displayEvent(state)?.id || state.events[0]?.id; commit(); toast('Configuration chargée.', old); });
}
$('load-preset').onclick = $('load-preset-setup').onclick = async () => { if (!own()) return; try { offerImport(await fetchPreset(), 'Charger le Tournoi des Petits Loups 2026'); } catch (err) { toast(err.message); } };
$('export-tsv').onclick = () => {
  const clean = x => String(x).replace(/[\t\r\n]/g, ' ');
  const rows = [['Jour', 'Créneau', 'Début', 'Fin', 'Jeu (min)', 'Pause (min)', 'Zone A · équipe 1', 'Zone A · équipe 2', 'Zone B · équipe 1', 'Zone B · équipe 2', 'Zone C · équipe 1', 'Zone C · équipe 2']];
  state.days.forEach((d, k) => { const times = plannedTimes(d); d.events.forEach((e, i) => rows.push([dayName(k), e.label || (isResurface(e) ? 'Surfaçage' : `Créneau ${d.events.slice(0, i + 1).filter(x => !isResurface(x)).length}`), minuteText(times[i].start), minuteText(times[i].end), e.gameMinutes, e.breakMinutes, ...e.zones.flatMap(z => z.enabled && !isResurface(e) ? z.teams.map(id => id ? teamName(id) : '') : ['', ''])])); });
  download('﻿' + rows.map(r => r.map(clean).join('\t')).join('\r\n'), 'text/tab-separated-values;charset=utf-8', 'tournoi-planning.tsv');
};
$('test-horn').onclick = horn;
$('reset-btn-setup').onclick = $('reset-btn').onclick = () => { if (!own()) return; $('files-dialog').close(); confirm('Nouveau tournoi ?', '<p>Le titre, les logos, les équipes et tout le planning seront effacés. Vous pourrez encore annuler juste après.</p>', 'Tout effacer', () => { const old = snapshot(); state = initialState(); selectedId = null; commit(); setStep(1); toast('Tout est effacé.', old); }); };
$('import-json').onclick = $('import-setup').onclick = () => { if (own()) $('backup-file').click(); };
$('backup-file').onchange = async e => {
  const f = e.target.files[0]; if (!f || !own()) return;
  try {
    if (f.size > 20000000) throw Error('Fichier trop lourd (20 Mo maximum).');
    let raw; try { raw = JSON.parse(await f.text()); } catch { throw Error('Ce fichier n’est pas une sauvegarde valide.'); }
    offerImport(validate(raw), 'Importer cette configuration');
  } catch (err) { toast(err.message); }
  e.target.value = '';
};
$('display-btn').onclick = () => { const url = new URL(location.href); url.search = '?display=1'; if (!window.open(url.href, 'icetracker-day-public')) toast('Le navigateur a bloqué l’écran public : autorisez les fenêtres pop-up pour cette page.'); send(); };
$('fullscreen-btn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => toast('Plein écran impossible dans ce navigateur.')); };
$('take-control').onclick = () => { claim(true); pauseClock(); save(); render(); updateOwnership(); toast('Cette fenêtre est maintenant la régie. Chrono arrêté.'); };
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && !publicMode && step === 3 && !document.querySelector('dialog[open]') && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(document.activeElement.tagName)) { e.preventDefault(); run(); }
});
async function wake() { try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wake(); if (publicMode) channel?.postMessage({ type: 'request' }); } });

/* ---------- start ---------- */
if (publicMode) {
  document.body.className = 'is-public'; $('public').hidden = false; document.title = 'Écran public du tournoi';
  channel?.postMessage({ type: 'request' }); renderPublic();
} else {
  claim();
  if (isOwner) { pauseClock(); save(); }
  render(); updateOwnership();
  if (storageProblem) toast('Problème d’enregistrement dans ce navigateur : téléchargez ou restaurez une sauvegarde (menu Fichier).');
  else if (firstRun && isOwner) fetchPreset().then(data => { if (!own() || state.teams.length || state.events.length) return; state = data; selectedId = state.events[0]?.id; commit(); }).catch(() => {});
}
async function checkVersion() {
  if (publicMode || VERSION.startsWith('__')) return;
  try { const v = (await (await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })).json()).version; $('update-banner').hidden = !v || v === VERSION; } catch {}
}
$('reload-btn').onclick = () => location.reload();
checkVersion(); setInterval(checkVersion, 120000);
wake();
setInterval(() => {
  if (!publicMode && isOwner) {
    if (!own()) return;
    writeLease();
    if (advanceLive(state)) {
      if (state.horn) horn();
      save(); render();
      if (state.live.phase === 'game' && !state.live.running && eventErrors(displayEvent(state), state.teams).length) toast('Créneau incomplet : complétez les équipes avant de démarrer.');
    }
    checkIntervalHorn();
    send();
  }
  updateClock();
}, 500);
window.addEventListener('pagehide', () => {
  if (!isOwner || publicMode) return; pauseClock(); save();
  try { if (lease()?.id === sessionId) localStorage.removeItem(LEASE_KEY); } catch {}
});
