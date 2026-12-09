'use strict';

/* =========================================================
   Mis horas — registro de horas trabajadas (PWA, sin servidor)
   Los datos se guardan en el propio iPhone (localStorage).
   ========================================================= */

const STORAGE_KEY = 'mishoras.v1';
const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const OFF_REASONS = ['Día libre', 'Vacaciones', 'Festivo', 'Baja', 'Otro'];

/* ---------- Estado ---------- */
const today = new Date();
const state = {
  tab: 'month',
  year: today.getFullYear(),
  month: today.getMonth(),
  data: load(),
  lastExport: null,
};

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      d.days = d.days || {};
      d.settings = Object.assign({ defaultTramos: [{ s: '09:00', e: '17:00' }] }, d.settings || {});
      return d;
    }
  } catch (e) { console.warn('No se pudieron leer los datos', e); }
  return { days: {}, settings: { defaultTramos: [{ s: '09:00', e: '17:00' }] } };
}
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); }
  catch (e) { toast('No se ha podido guardar'); }
}

/* ---------- Utilidades de fecha y horas ---------- */
const pad = n => String(n).padStart(2, '0');
const keyOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return { y, m: m - 1, d }; };
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
const weekdayIdx = (y, m, d) => (new Date(y, m, d).getDay() + 6) % 7; // 0 = lunes
const isToday = (y, m, d) => y === today.getFullYear() && m === today.getMonth() && d === today.getDate();
const monthLabel = (y, m) => `${MONTHS[m]} ${y}`;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function toMin(t) {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}
function tramoMinutes(t) {
  const s = toMin(t.s), e = toMin(t.e);
  if (s == null || e == null) return 0;
  let d = e - s;
  if (d < 0) d += 1440; // turno que cruza la medianoche
  return d;
}
function entryMinutes(entry) {
  if (!entry || entry.status !== 'work') return 0;
  if (entry.mode === 'hours') return Math.max(0, Math.round(entry.minutes || 0));
  return (entry.tramos || []).reduce((acc, t) => acc + tramoMinutes(t), 0);
}
function fmtHM(min) {
  min = Math.round(min || 0);
  return `${Math.floor(min / 60)}:${pad(min % 60)}`;
}
function fmtLong(min) {
  min = Math.round(min || 0);
  const h = Math.floor(min / 60), m = min % 60;
  if (!m) return `${h} h`;
  if (!h) return `${m} min`;
  return `${h} h ${m} min`;
}
function scheduleText(entry) {
  if (!entry) return '';
  if (entry.status === 'off') return entry.reason || 'No trabajado';
  if (entry.mode === 'hours') return 'Total introducido';
  return (entry.tramos || []).filter(t => t.s && t.e).map(t => `${t.s}–${t.e}`).join(' · ');
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Cálculos de mes ---------- */
function monthWeeks(y, m) {
  const weeks = [];
  let cur = null;
  const n = daysInMonth(y, m);
  for (let d = 1; d <= n; d++) {
    const wd = weekdayIdx(y, m, d);
    if (!cur || wd === 0) { cur = { days: [] }; weeks.push(cur); }
    cur.days.push({ d, wd, key: keyOf(y, m, d) });
  }
  weeks.forEach(w => {
    w.minutes = w.days.reduce((a, x) => a + entryMinutes(state.data.days[x.key]), 0);
    w.from = w.days[0].d; w.to = w.days[w.days.length - 1].d;
  });
  return weeks;
}
function monthStats(y, m) {
  let minutes = 0, worked = 0, off = 0, empty = 0;
  const n = daysInMonth(y, m);
  for (let d = 1; d <= n; d++) {
    const e = state.data.days[keyOf(y, m, d)];
    if (!e) empty++;
    else if (e.status === 'off') off++;
    else { worked++; minutes += entryMinutes(e); }
  }
  return { minutes, worked, off, empty };
}
function monthsWithData() {
  const set = new Set(Object.keys(state.data.days).map(k => k.slice(0, 7)));
  return [...set].sort().map(s => { const [y, m] = s.split('-').map(Number); return { y, m: m - 1 }; });
}

/* ---------- Render ---------- */
const $view = document.getElementById('view');

function render() {
  document.querySelectorAll('.main-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
  if (state.tab === 'month') renderMonth(); else renderHistory();
}

function renderMonth() {
  const { year: y, month: m } = state;
  const st = monthStats(y, m);
  const weeks = monthWeeks(y, m);
  const isCurrent = y === today.getFullYear() && m === today.getMonth();
  const isPast = y < today.getFullYear() || (y === today.getFullYear() && m < today.getMonth());

  let html = `
    <div class="month-nav">
      <button class="nav-btn" data-act="prev" aria-label="Mes anterior">‹</button>
      <h2>${monthLabel(y, m)}<span class="sub">${isCurrent ? 'Mes actual' : isPast ? 'Histórico' : 'Próximo'}</span></h2>
      <button class="nav-btn" data-act="next" aria-label="Mes siguiente">›</button>
    </div>
    <div class="summary">
      <div class="label">Total del mes</div>
      <div class="big">${fmtHM(st.minutes)} <small>horas</small></div>
      <div class="stats">
        <div class="stat"><b>${st.worked}</b><span>Trabajados</span></div>
        <div class="stat"><b>${st.off}</b><span>No trabajados</span></div>
        <div class="stat"><b>${st.empty}</b><span>Sin apuntar</span></div>
      </div>
    </div>
    <div class="export-row">
      <button class="btn btn-primary" data-act="export">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>
        Exportar a Excel
      </button>
      ${!isCurrent ? '<button class="btn btn-secondary" data-act="today">Volver al mes actual</button>' : ''}
    </div>`;

  weeks.forEach((w, i) => {
    html += `<div class="week">
      <div class="week-head"><span class="t">Semana ${i + 1}</span><span class="r">${w.from}–${w.to} ${MONTHS[m].slice(0, 3)}</span></div>`;
    w.days.forEach(x => {
      const e = state.data.days[x.key];
      let info = '<span class="info">Sin apuntar</span>';
      let hrs = '<span class="h empty">+</span>';
      if (e && e.status === 'off') {
        info = `<span class="info"><span class="tag">${esc(e.reason || 'No trabajado')}</span></span>`;
        hrs = '<span class="h empty">—</span>';
      } else if (e) {
        info = `<span class="info work">${esc(scheduleText(e))}${e.note ? ' · ' + esc(e.note) : ''}</span>`;
        hrs = `<span class="h">${fmtHM(entryMinutes(e))}</span>`;
      }
      html += `<button class="day${isToday(y, m, x.d) ? ' today' : ''}" data-day="${x.key}">
        <span class="d"><span>${DAY_SHORT[x.wd]}</span><b>${x.d}</b></span>${info}${hrs}</button>`;
    });
    html += `<div class="week-total"><span>Total semana ${i + 1}</span><span>${fmtHM(w.minutes)} h</span></div></div>`;
  });
  html += `<p class="hint">Toca un día para apuntar las horas o marcarlo como no trabajado.</p>`;
  $view.innerHTML = html;
}

function renderHistory() {
  const cy = today.getFullYear(), cm = today.getMonth();
  const months = monthsWithData().filter(x => x.y < cy || (x.y === cy && x.m < cm)).reverse();
  if (!months.length) {
    $view.innerHTML = `<div class="empty-state"><b>Aún no hay meses anteriores</b>Cuando termine un mes con horas apuntadas aparecerá aquí, con sus totales.</div>
      <button class="btn btn-secondary" data-act="export-all">Exportar todo a Excel</button>`;
    return;
  }
  const byYear = {};
  months.forEach(x => (byYear[x.y] = byYear[x.y] || []).push(x));
  let html = '';
  Object.keys(byYear).sort((a, b) => b - a).forEach(yr => {
    const list = byYear[yr];
    const tot = list.reduce((a, x) => a + monthStats(x.y, x.m).minutes, 0);
    html += `<div class="year"><div class="year-head"><span>${yr}</span><span style="text-transform:none">${fmtHM(tot)} h</span></div><div class="list">`;
    list.forEach(x => {
      const st = monthStats(x.y, x.m);
      html += `<button class="list-item" data-open="${x.y}-${x.m}">
        <span><span class="m">${MONTHS[x.m]}</span><br><span class="s">${st.worked} días trabajados · ${st.off} no trabajados</span></span>
        <span><span class="v">${fmtHM(st.minutes)} h</span><span class="chev">›</span></span></button>`;
    });
    html += `</div></div>`;
  });
  html += `<button class="btn btn-secondary" data-act="export-all">Exportar todo el histórico a Excel</button>`;
  $view.innerHTML = html;
}

/* ---------- Eventos principales ---------- */
document.querySelector('.main-tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  state.tab = b.dataset.tab;
  render();
});
document.getElementById('btnSettings').addEventListener('click', openSettings);

$view.addEventListener('click', e => {
  const day = e.target.closest('[data-day]');
  if (day) return openDay(day.dataset.day);
  const open = e.target.closest('[data-open]');
  if (open) {
    const [y, m] = open.dataset.open.split('-').map(Number);
    Object.assign(state, { tab: 'month', year: y, month: m });
    render(); window.scrollTo(0, 0);
    return;
  }
  const act = e.target.closest('[data-act]');
  if (!act) return;
  switch (act.dataset.act) {
    case 'prev': shiftMonth(-1); break;
    case 'next': shiftMonth(1); break;
    case 'today': Object.assign(state, { year: today.getFullYear(), month: today.getMonth() }); render(); break;
    case 'export': openExport('month'); break;
    case 'export-all': openExport('all'); break;
  }
});
function shiftMonth(delta) {
  const d = new Date(state.year, state.month + delta, 1);
  state.year = d.getFullYear(); state.month = d.getMonth();
  render();
}

/* ---------- Hoja inferior ---------- */
const $sheet = document.getElementById('sheet');
const $backdrop = document.getElementById('sheetBackdrop');
function openSheet(html) {
  $sheet.innerHTML = `<div class="grabber"></div>${html}`;
  $sheet.hidden = false; $backdrop.hidden = false;
  $sheet.scrollTop = 0;
  document.body.style.overflow = 'hidden';
}
function closeSheet() {
  $sheet.hidden = true; $backdrop.hidden = true;
  $sheet.innerHTML = '';
  document.body.style.overflow = '';
  draft = null;
}
$backdrop.addEventListener('click', closeSheet);

/* ---------- Editor de día ---------- */
let draft = null;

function openDay(key) {
  const existing = state.data.days[key];
  const def = state.data.settings.defaultTramos;
  draft = existing ? JSON.parse(JSON.stringify(existing)) : { status: 'work', mode: 'times', tramos: JSON.parse(JSON.stringify(def)), minutes: 0, reason: '', note: '' };
  draft.tramos = draft.tramos && draft.tramos.length ? draft.tramos : JSON.parse(JSON.stringify(def));
  draft.mode = draft.mode || 'times';
  draft.key = key;
  draft.isNew = !existing;
  renderDay();
}

function renderDay() {
  const { y, m, d } = parseKey(draft.key);
  const title = new Date(y, m, d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  let body = '';
  if (draft.status === 'work') {
    body += `<div class="segmented" data-seg="mode">
        <button data-v="times" class="${draft.mode === 'times' ? 'active' : ''}">Entrada y salida</button>
        <button data-v="hours" class="${draft.mode === 'hours' ? 'active' : ''}">Total de horas</button>
      </div>`;
    if (draft.mode === 'times') {
      body += `<div class="group-title">Horario</div><div class="group">`;
      draft.tramos.forEach((t, i) => {
        body += `<div class="row tramo">
          <input type="time" data-tramo="${i}" data-f="s" value="${esc(t.s)}" aria-label="Entrada">
          <span class="sep">a</span>
          <input type="time" data-tramo="${i}" data-f="e" value="${esc(t.e)}" aria-label="Salida">
          <button class="del-btn" data-deltramo="${i}" ${draft.tramos.length < 2 ? 'disabled' : ''} aria-label="Quitar tramo">−</button>
        </div>`;
      });
      body += `<button class="add-btn" data-act="addtramo">+ Añadir tramo (jornada partida)</button>
        <div class="total-line"><span>Total del día</span><span id="dayTotal">${fmtLong(entryMinutes(draft))}</span></div></div>
        <p class="note">Si un tramo termina después de medianoche se calcula bien solo.</p>`;
    } else {
      const h = Math.floor((draft.minutes || 0) / 60), mm = (draft.minutes || 0) % 60;
      body += `<div class="group-title">Horas trabajadas</div><div class="group">
          <div class="row"><label for="inH">Horas</label><input id="inH" type="number" inputmode="numeric" min="0" max="24" value="${h}"></div>
          <div class="row"><label for="inM">Minutos</label><input id="inM" type="number" inputmode="numeric" min="0" max="59" step="5" value="${mm}"></div>
          <div class="total-line"><span>Total del día</span><span id="dayTotal">${fmtLong(entryMinutes(draft))}</span></div>
        </div>`;
    }
  } else {
    body += `<div class="group-title">Motivo</div><div class="group"><div class="chips">
      ${OFF_REASONS.map(r => `<button class="chip ${draft.reason === r ? 'active' : ''}" data-reason="${r}">${r}</button>`).join('')}
    </div></div>`;
  }
  body += `<div class="group-title">Nota (opcional)</div><div class="group"><textarea id="inNote" rows="2" placeholder="Ej.: turno de tarde, horas extra…">${esc(draft.note)}</textarea></div>
    <button class="btn btn-primary" data-act="saveday">Guardar</button>
    ${draft.status === 'work' && draft.mode === 'times' ? '<button class="btn btn-secondary" data-act="usedefault">Usar mi horario habitual</button>' : ''}
    ${!draft.isNew ? '<button class="btn btn-danger" data-act="delday">Borrar este día</button>' : ''}`;

  openSheet(`<div class="sheet-head"><h3>${esc(title)}</h3><button class="link-btn" data-act="close">Cancelar</button></div>
    <div class="segmented" data-seg="status">
      <button data-v="work" class="${draft.status === 'work' ? 'active' : ''}">He trabajado</button>
      <button data-v="off" class="${draft.status === 'off' ? 'active' : ''}">No he trabajado</button>
    </div>${body}`);
}

function updateDayTotal() {
  const el = document.getElementById('dayTotal');
  if (el) el.textContent = fmtLong(entryMinutes(draft));
}

$sheet.addEventListener('input', e => {
  if (!draft) return;
  const t = e.target;
  if (t.dataset.tramo != null) { draft.tramos[+t.dataset.tramo][t.dataset.f] = t.value; updateDayTotal(); }
  else if (t.id === 'inH' || t.id === 'inM') {
    const h = Math.max(0, Math.min(24, parseInt(document.getElementById('inH').value, 10) || 0));
    const m = Math.max(0, Math.min(59, parseInt(document.getElementById('inM').value, 10) || 0));
    draft.minutes = h * 60 + m; updateDayTotal();
  } else if (t.id === 'inNote') draft.note = t.value;
});

$sheet.addEventListener('click', e => {
  const seg = e.target.closest('[data-seg] button');
  if (seg && draft) {
    const which = seg.parentElement.dataset.seg;
    keepNote();
    if (which === 'status') {
      draft.status = seg.dataset.v;
      if (draft.status === 'off' && !draft.reason) draft.reason = OFF_REASONS[0];
    } else if (which === 'mode') {
      if (seg.dataset.v === 'hours' && draft.mode === 'times') draft.minutes = entryMinutes(draft);
      draft.mode = seg.dataset.v;
    } else if (which === 'defmode') { return; }
    return renderDay();
  }
  const reason = e.target.closest('[data-reason]');
  if (reason) { keepNote(); draft.reason = reason.dataset.reason; return renderDay(); }
  const del = e.target.closest('[data-deltramo]');
  if (del && draft) { keepNote(); draft.tramos.splice(+del.dataset.deltramo, 1); return renderDay(); }
  const delDef = e.target.closest('[data-deldef]');
  if (delDef) { settingsDraft.splice(+delDef.dataset.deldef, 1); return renderSettings(); }

  const act = e.target.closest('[data-act]');
  if (!act) return;
  switch (act.dataset.act) {
    case 'close': closeSheet(); break;
    case 'addtramo': {
      keepNote();
      const last = draft.tramos[draft.tramos.length - 1];
      draft.tramos.push({ s: last && last.e ? last.e : '', e: '' });
      renderDay(); break;
    }
    case 'usedefault': keepNote(); draft.tramos = JSON.parse(JSON.stringify(state.data.settings.defaultTramos)); renderDay(); break;
    case 'saveday': saveDay(); break;
    case 'delday':
      delete state.data.days[draft.key]; save(); closeSheet(); render(); toast('Día borrado'); break;
    // Ajustes
    case 'adddef': settingsDraft.push({ s: '', e: '' }); renderSettings(); break;
    case 'savedef': saveSettings(); break;
    case 'backup': backupJSON(); break;
    case 'restore': document.getElementById('restoreInput').click(); break;
    case 'installhelp': openInstallHelp(); break;
    // Exportación
    case 'doexport': buildExport(act.dataset.scope); break;
    case 'share': shareLastExport(); break;
    case 'download': downloadFile(state.lastExport); break;
  }
});
function keepNote() { const n = document.getElementById('inNote'); if (n && draft) draft.note = n.value; }

function saveDay() {
  keepNote();
  const e = { status: draft.status, note: (draft.note || '').trim() };
  if (draft.status === 'off') {
    e.reason = draft.reason || OFF_REASONS[0];
  } else if (draft.mode === 'hours') {
    e.mode = 'hours'; e.minutes = draft.minutes || 0;
    if (!e.minutes) return toast('Pon cuántas horas has trabajado');
  } else {
    e.mode = 'times';
    e.tramos = draft.tramos.filter(t => t.s && t.e);
    if (!e.tramos.length) return toast('Pon la hora de entrada y de salida');
  }
  state.data.days[draft.key] = e;
  save(); closeSheet(); render();
  toast('Guardado');
}

/* ---------- Ajustes ---------- */
let settingsDraft = [];
function openSettings() {
  settingsDraft = JSON.parse(JSON.stringify(state.data.settings.defaultTramos));
  renderSettings();
}
function renderSettings() {
  let rows = settingsDraft.map((t, i) => `<div class="row tramo">
      <input type="time" data-def="${i}" data-f="s" value="${esc(t.s)}" aria-label="Entrada">
      <span class="sep">a</span>
      <input type="time" data-def="${i}" data-f="e" value="${esc(t.e)}" aria-label="Salida">
      <button class="del-btn" data-deldef="${i}" ${settingsDraft.length < 2 ? 'disabled' : ''} aria-label="Quitar tramo">−</button>
    </div>`).join('');
  openSheet(`<div class="sheet-head"><h3>Ajustes</h3><button class="link-btn" data-act="close">Cerrar</button></div>
    <div class="group-title">Horario habitual</div>
    <div class="group">${rows}<button class="add-btn" data-act="adddef">+ Añadir tramo</button></div>
    <p class="note">Se rellena solo al apuntar un día nuevo, para no tener que escribirlo cada vez.</p>
    <button class="btn btn-primary" data-act="savedef">Guardar horario habitual</button>
    <div style="height:22px"></div>
    <div class="group-title">Copia de seguridad</div>
    <p class="note" style="margin-top:0">Los datos se guardan solo en este iPhone. Haz una copia de vez en cuando (por ejemplo en Drive) por si borras la app o cambias de móvil.</p>
    <button class="btn btn-secondary" data-act="backup">Hacer copia de seguridad</button>
    <button class="btn btn-secondary" data-act="restore">Restaurar una copia</button>
    <input type="file" id="restoreInput" accept=".json,application/json" hidden>
    <div style="height:22px"></div>
    <button class="btn btn-secondary" data-act="installhelp">Cómo instalarla en el iPhone</button>`);
  document.getElementById('restoreInput').addEventListener('change', restoreJSON);
}
$sheet.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.def != null) settingsDraft[+t.dataset.def][t.dataset.f] = t.value;
});
function saveSettings() {
  const tr = settingsDraft.filter(t => t.s && t.e);
  if (!tr.length) return toast('Pon al menos una entrada y una salida');
  state.data.settings.defaultTramos = tr;
  save(); closeSheet(); toast('Horario habitual guardado');
}
function openInstallHelp() {
  openSheet(`<div class="sheet-head"><h3>Instalar en el iPhone</h3><button class="link-btn" data-act="close">Cerrar</button></div>
    <ol class="steps">
      <li>Abre esta página en <b>Safari</b>.</li>
      <li>Pulsa el botón <b>Compartir</b> (el cuadrado con la flecha).</li>
      <li>Elige <b>Añadir a pantalla de inicio</b> y pulsa <b>Añadir</b>.</li>
      <li>Usa siempre el icono <b>Mis horas</b> de la pantalla de inicio: funciona sin conexión.</li>
    </ol>
    <p class="note" style="margin-top:0">Ojo: la app instalada guarda sus datos aparte de Safari, así que apunta siempre desde el icono.</p>`);
}

/* ---------- Copia de seguridad ---------- */
async function backupJSON() {
  const name = `copia mis horas ${keyOf(today.getFullYear(), today.getMonth(), today.getDate())}.json`;
  const file = new File([JSON.stringify(state.data, null, 2)], name, { type: 'application/json' });
  state.lastExport = file;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  downloadFile(file);
}
function restoreJSON(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (!d || typeof d.days !== 'object') throw new Error('formato');
      const n = Object.keys(d.days).length;
      if (!confirm(`La copia tiene ${n} días apuntados. ¿Sustituir los datos actuales por los de la copia?`)) return;
      state.data = { days: d.days, settings: Object.assign({ defaultTramos: [{ s: '09:00', e: '17:00' }] }, d.settings || {}) };
      save(); closeSheet(); render(); toast('Copia restaurada');
    } catch (e) { toast('Ese archivo no es una copia válida'); }
  };
  reader.readAsText(f);
}

/* ---------- Exportar a Excel ---------- */
function openExport(scope) {
  const isAll = scope === 'all';
  const label = isAll ? 'todo el histórico' : monthLabel(state.year, state.month);
  openSheet(`<div class="sheet-head"><h3>Exportar a Excel</h3><button class="link-btn" data-act="close">Cerrar</button></div>
    <div class="segmented" data-seg="defmode" id="scopeSeg">
      <button class="${!isAll ? 'active' : ''}" data-scope="month">${esc(cap(monthLabel(state.year, state.month)))}</button>
      <button class="${isAll ? 'active' : ''}" data-scope="all">Todo el histórico</button>
    </div>
    <p class="note" style="margin-top:0">Se crea un Excel con cada semana de lunes a domingo, el total de cada semana y el total del mes${isAll ? ', una hoja por mes y una hoja de resumen' : ''}.</p>
    <button class="btn btn-primary" data-act="doexport" data-scope="${scope}">Crear Excel de ${esc(label)}</button>`);
  document.getElementById('scopeSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-scope]');
    if (b) { e.stopPropagation(); openExport(b.dataset.scope); }
  });
}

const XL_COLORS = { head: 'FF1F4E79', headText: 'FFFFFFFF', week: 'FFDDEBF7', month: 'FF1F6FEB', off: 'FFFCE4D6', grid: 'FFBFBFBF', title: 'FF1F4E79' };
const thin = { style: 'thin', color: { argb: XL_COLORS.grid } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

function addMonthSheet(wb, y, m) {
  const ws = wb.addWorksheet(`${cap(MONTHS[m]).slice(0, 3)} ${y}`, { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = [
    { key: 'sem', width: 18 }, { key: 'fecha', width: 12 }, { key: 'dia', width: 12 }, { key: 'estado', width: 15 },
    { key: 'horario', width: 26 }, { key: 'horas', width: 10 }, { key: 'dec', width: 13 }, { key: 'nota', width: 30 },
  ];
  ws.mergeCells('A1:H1');
  const t = ws.getCell('A1');
  t.value = `Registro de horas · ${cap(monthLabel(y, m))}`;
  t.font = { bold: true, size: 15, color: { argb: XL_COLORS.title } };
  ws.getRow(1).height = 24;

  const head = ws.getRow(3);
  head.values = ['Semana', 'Fecha', 'Día', 'Estado', 'Horario', 'Horas', 'Horas (dec.)', 'Notas'];
  head.eachCell(c => {
    c.font = { bold: true, color: { argb: XL_COLORS.headText } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_COLORS.head } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = border;
  });
  head.height = 20;

  const weeks = monthWeeks(y, m);
  const weekTotalRows = [];
  let r = 4;
  let worked = 0, off = 0;
  weeks.forEach((w, i) => {
    const first = r;
    w.days.forEach(x => {
      const e = state.data.days[x.key];
      const mins = entryMinutes(e);
      const row = ws.getRow(r);
      row.getCell(1).value = `Semana ${i + 1}`;
      row.getCell(2).value = new Date(Date.UTC(y, m, x.d));
      row.getCell(2).numFmt = 'dd/mm/yyyy';
      row.getCell(3).value = DAY_NAMES[x.wd];
      row.getCell(4).value = !e ? 'Sin apuntar' : e.status === 'off' ? (e.reason || 'No trabajado') : 'Trabajado';
      row.getCell(5).value = e && e.status === 'work' ? scheduleText(e) : '';
      row.getCell(6).value = e && e.status === 'work' ? mins / 1440 : null;
      row.getCell(6).numFmt = '[h]:mm';
      row.getCell(7).value = { formula: `IF(F${r}="","",F${r}*24)`, result: e && e.status === 'work' ? +(mins / 60).toFixed(2) : '' };
      row.getCell(7).numFmt = '0.00';
      row.getCell(8).value = e && e.note ? e.note : '';
      if (e && e.status === 'off') { off++; for (let c = 1; c <= 8; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_COLORS.off } }; }
      if (e && e.status === 'work') worked++;
      if (!e) row.getCell(4).font = { italic: true, color: { argb: 'FF8A8A8E' } };
      for (let c = 1; c <= 8; c++) row.getCell(c).border = border;
      row.getCell(6).alignment = { horizontal: 'center' };
      row.getCell(7).alignment = { horizontal: 'center' };
      r++;
    });
    const tr = ws.getRow(r);
    tr.getCell(1).value = `Total semana ${i + 1}`;
    ws.mergeCells(r, 1, r, 5);
    tr.getCell(6).value = { formula: `SUM(F${first}:F${r - 1})`, result: w.minutes / 1440 };
    tr.getCell(6).numFmt = '[h]:mm';
    tr.getCell(7).value = { formula: `F${r}*24`, result: +(w.minutes / 60).toFixed(2) };
    tr.getCell(7).numFmt = '0.00';
    for (let c = 1; c <= 8; c++) {
      const cell = tr.getCell(c);
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_COLORS.week } };
      cell.border = border;
    }
    tr.getCell(6).alignment = { horizontal: 'center' };
    tr.getCell(7).alignment = { horizontal: 'center' };
    weekTotalRows.push(r);
    r += 2; // fila en blanco entre semanas
  });

  const st = monthStats(y, m);
  const mr = ws.getRow(r);
  mr.getCell(1).value = 'TOTAL MES';
  ws.mergeCells(r, 1, r, 5);
  mr.getCell(6).value = { formula: weekTotalRows.map(x => `F${x}`).join('+'), result: st.minutes / 1440 };
  mr.getCell(6).numFmt = '[h]:mm';
  mr.getCell(7).value = { formula: `F${r}*24`, result: +(st.minutes / 60).toFixed(2) };
  mr.getCell(7).numFmt = '0.00';
  for (let c = 1; c <= 8; c++) {
    const cell = mr.getCell(c);
    cell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_COLORS.month } };
    cell.border = border;
  }
  mr.getCell(6).alignment = { horizontal: 'center' };
  mr.getCell(7).alignment = { horizontal: 'center' };
  mr.height = 22;
  ws.getRow(r + 2).values = ['Días trabajados', worked];
  ws.getRow(r + 3).values = ['Días no trabajados', off];
  ws.getRow(r + 4).values = ['Días sin apuntar', st.empty];
  [r + 2, r + 3, r + 4].forEach(x => { ws.getRow(x).getCell(1).font = { bold: true }; ws.getRow(x).getCell(2).alignment = { horizontal: 'left' }; });
  return { y, m, worked, off, minutes: st.minutes };
}

async function buildExport(scope) {
  if (typeof ExcelJS === 'undefined') return toast('Cargando… vuelve a intentarlo en un momento');
  const btn = $sheet.querySelector('[data-act="doexport"]');
  if (btn) { btn.disabled = true; btn.textContent = 'Creando Excel…'; }
  try {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Mis horas';
    wb.created = new Date();
    let name;
    if (scope === 'all') {
      let months = monthsWithData();
      if (!months.length) months = [{ y: state.year, m: state.month }];
      const sum = wb.addWorksheet('Resumen');
      const results = months.map(x => addMonthSheet(wb, x.y, x.m));
      sum.columns = [{ width: 18 }, { width: 16 }, { width: 18 }, { width: 12 }, { width: 14 }];
      sum.mergeCells('A1:E1');
      sum.getCell('A1').value = 'Registro de horas · Resumen';
      sum.getCell('A1').font = { bold: true, size: 15, color: { argb: XL_COLORS.title } };
      const h = sum.getRow(3);
      h.values = ['Mes', 'Días trabajados', 'Días no trabajados', 'Horas', 'Horas (dec.)'];
      h.eachCell(c => { c.font = { bold: true, color: { argb: XL_COLORS.headText } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_COLORS.head } }; c.border = border; c.alignment = { horizontal: 'center' }; });
      let r = 4;
      results.forEach(x => {
        const row = sum.getRow(r);
        row.values = [cap(monthLabel(x.y, x.m)), x.worked, x.off, x.minutes / 1440, { formula: `D${r}*24`, result: +(x.minutes / 60).toFixed(2) }];
        row.getCell(4).numFmt = '[h]:mm'; row.getCell(5).numFmt = '0.00';
        row.eachCell(c => { c.border = border; });
        r++;
      });
      const tot = sum.getRow(r);
      const allMin = results.reduce((a, x) => a + x.minutes, 0);
      tot.values = ['TOTAL',
        { formula: `SUM(B4:B${r - 1})`, result: results.reduce((a, x) => a + x.worked, 0) },
        { formula: `SUM(C4:C${r - 1})`, result: results.reduce((a, x) => a + x.off, 0) },
        { formula: `SUM(D4:D${r - 1})`, result: allMin / 1440 },
        { formula: `D${r}*24`, result: +(allMin / 60).toFixed(2) }];
      tot.getCell(4).numFmt = '[h]:mm'; tot.getCell(5).numFmt = '0.00';
      tot.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_COLORS.month } }; c.border = border; });
      name = `Registro horas historico ${keyOf(today.getFullYear(), today.getMonth(), today.getDate())}.xlsx`;
    } else {
      addMonthSheet(wb, state.year, state.month);
      name = `Registro horas ${cap(MONTHS[state.month])} ${state.year}.xlsx`;
    }
    const buf = await wb.xlsx.writeBuffer();
    const file = new File([buf], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    state.lastExport = file;
    showExportReady(file);
  } catch (err) {
    console.error(err);
    toast('No se ha podido crear el Excel');
    if (btn) { btn.disabled = false; btn.textContent = 'Reintentar'; }
  }
}

function showExportReady(file) {
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  openSheet(`<div class="sheet-head"><h3>Excel listo</h3><button class="link-btn" data-act="close">Cerrar</button></div>
    <div class="file-card"><div class="ico">XLS</div><div><div class="n">${esc(file.name)}</div><div class="s">${Math.max(1, Math.round(file.size / 1024))} KB</div></div></div>
    ${canShare ? `<button class="btn btn-primary" data-act="share">Guardar en Drive / Compartir</button>
      <ol class="steps" style="margin-top:14px">
        <li>Pulsa el botón de arriba.</li>
        <li>Elige <b>Drive</b> (app de Google Drive) y la carpeta donde guardarlo.</li>
        <li>Si no aparece Drive: <b>Guardar en Archivos</b> → <b>Google Drive</b>.</li>
      </ol>` : ''}
    <button class="btn btn-secondary" data-act="download">Descargar el archivo</button>`);
}
async function shareLastExport() {
  const file = state.lastExport;
  if (!file) return;
  try { await navigator.share({ files: [file], title: file.name }); }
  catch (err) { if (err.name !== 'AbortError') { console.warn(err); downloadFile(file); } }
}
function downloadFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

/* ---------- Arranque ---------- */
render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Refresca "hoy" si la app se queda abierta y cambia el día
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = new Date();
  if (now.toDateString() !== today.toDateString()) location.reload();
});
