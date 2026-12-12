import { LivingImage, depthOf, imgOf, smooth } from './living.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = () => matchMedia('(max-width: 900px)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
const easeIn = t => t * t * t;
const easeOut = t => 1 - Math.pow(1 - t, 3);

/* ================================================================== data */

const data = await fetch('data/selector.json').then(r => r.json());
const unitsById = Object.fromEntries(data.units.map(u => [u.number, u]));
const num = s => parseFloat(String(s).replace(',', '.')) || 0;

// Unit types: matched by area and disposition to the developer's typical layouts.
const TYPES = {
  S:  { name: 'Typický loft', plan: 'plan-402.jpg', imgs: ['f402-02', 'f402-03', 'f402-04', 'f402-05'], has3d: true },
  SL: { name: 'Loft SL', plan: 'plan-231.jpg', imgs: ['f231-1', 'f231-4', 'f231-3'] },
  ML: { name: 'Loft ML', plan: 'plan-432.jpg', imgs: ['f432-1', 'f432-2', 'f432-3'] },
  L:  { name: 'Loft L', plan: 'plan-401.jpg', imgs: ['f401-1', 'f401-3', 'f401-6'] },
  XL: { name: 'Loft XL se dvěma galeriemi', plan: 'plan-201.jpg', imgs: ['loft-final-2025', 'f401-6'] },
  S2: { name: 'Byt 2+kk', plan: 'plan-620.jpg', imgs: ['cam-a1-605-5k', 'cam-a1-902-kupelna-5k'] },
  S3: { name: 'Byt 3+kk', plan: 'plan-625.jpg', imgs: ['cam-a3-602-5k', 'cam-a1-902-kupelna-5k'] },
  S23:{ name: 'Byt 2/3+kk', plan: 'plan-616.jpg', imgs: ['cam-a3-602-5k', 'cam-a1-605-5k'] },
};
const ROOMS = {
  'f402-02': ['Obývací prostor', 'Strop 4,3 m, okno přes dvě podlaží'],
  'f402-03': ['Kuchyň a jídelna', 'Linka podél celé stěny'],
  'f402-04': ['Schodiště', 'Ocelové schodiště na galerii'],
  'f402-05': ['Galerie s ložnicí', 'Spaní nad obývacím prostorem'],
  'f231-1': ['Obývací prostor', 'Dvojitá výška'],
  'f231-4': ['Jídelna u okna', 'Okno do ulice'],
  'f231-3': ['Knihovna', 'Vestavěné police na celou výšku'],
  'f432-1': ['Obývací prostor', 'Strop 4,3 m'],
  'f432-2': ['Kuchyň a jídelna', 'Ostrůvek a barový pult'],
  'f432-3': ['Galerie', 'Schodiště a ložnice nad koupelnou'],
  'f401-1': ['Obývací prostor', 'Rohový loft'],
  'f401-3': ['Jídelna', 'Prosklená stěna'],
  'f401-6': ['Schodiště a kuchyň', 'Galerie nad kuchyní'],
  'loft-final-2025': ['Obývací prostor', 'Loft se dvěma galeriemi'],
  'cam-a1-605-5k': ['Obývací pokoj s kuchyní', 'Byt pod střechou'],
  'cam-a1-902-kupelna-5k': ['Koupelna', 'Velkoformátový obklad'],
  'cam-a3-602-5k': ['Obývací pokoj', 'Terasa s výhledem na Vltavu'],
};
function typeOf(u) {
  const a = num(u['floor-area']);
  if (u.loft === 'Loft') return a > 90 ? 'XL' : a > 62 ? 'L' : a > 55 ? 'ML' : a > 45 ? 'SL' : 'S';
  if (u.disposition.startsWith('3+')) return 'S3';
  if (u.disposition.startsWith('2/3')) return 'S23';
  return 'S2';
}

// Demo availability: the real first phase is sold out, so the pitch shows a deterministic,
// clearly labelled illustrative state. The toggle shows reality.
let realStatus = false;
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; }
function statusOf(u) {
  if (realStatus) return /jednání/i.test(u.price) ? 'reserved' : /Prodáno/i.test(u.price) ? 'sold' : 'free';
  const r = hash(u.number);
  return r < 0.34 ? 'free' : r < 0.44 ? 'reserved' : 'sold';
}
const STATUS_TXT = { free: 'Volný', reserved: 'Rezervace', sold: 'Prodáno' };
function priceOf(u) {
  const rate = (u.loft === 'Loft' ? 158000 : 149000) * (1 + (parseInt(u.floor) - 2) * 0.018);
  return Math.round(num(u['floor-area']) * rate / 10000) * 10000;
}
const mil = n => (n / 1e6).toLocaleString('cs-CZ', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' mil. Kč';
const dispo = u => u.disposition.replace(/\+(\d)g/, '+$1g');

const GROUPS = [
  { key: 'top', name: 'Byty pod střechou', range: '6.–5. NP', floors: ['6', '5'], img: 'cam-a3-602-5k', word: 'bytů' },
  { key: 'loft', name: 'Lofty', range: '4.–2. NP', floors: ['4', '3', '2'], img: 'f402-02', word: 'loftů' },
];
const FLOORS = ['6', '5', '4', '3', '2'];
const groupOf = f => GROUPS.find(g => g.floors.includes(f));
function floorStats(f) {
  const list = data.floors[f].map(p => unitsById[p.id]).filter(Boolean);
  const lofts = list.filter(u => u.loft === 'Loft').length;
  return { total: list.length, lofts, std: list.length - lofts, free: list.filter(u => statusOf(u) === 'free').length };
}
const mixOf = s => [s.lofts && `${s.lofts} loftů`, s.std && `${s.std} bytů`].filter(Boolean).join(', ');

/* ============================================================ living renders */

function makeLiving(id, img, opt = {}) {
  const li = new LivingImage($('#' + id), opt);
  li.img = img;
  li.ready_ = li.load(imgOf(img), depthOf(img)).catch(e => console.error(e));
  return li;
}
const living = {
  tower: makeLiving('tower-canvas', 'facade', { strength: 0.014, focus: 0.4, vignette: 0.3, fogColor: [0.47, 0.53, 0.62], pointerTarget: $('#scene-tower') }),
  arrival: makeLiving('arrival-canvas', 'cam-e1-hero-evening_1', { strength: 0.02, focus: 0.45, vignette: 0.3, fogColor: [0.4, 0.46, 0.56], pointerTarget: $('#scene-arrival') }),
  pano: new LivingImage($('#pano-canvas'), { strength: 0.012, focus: 0.5, dolly: 0.5, vignette: 0.25, interactive: false, drift: 0.6, grade: 0.4 }),
};

/* ============================================================ navigation */

const state = { scene: 'tower', floor: null, unit: null };
let busy = false;

function setTabs() {
  document.body.dataset.scene = state.scene;
  const cur = state.scene === 'floor' ? 'tower' : state.scene;
  let on = null;
  $$('.tab').forEach(b => { const is = b.dataset.go === cur; b.classList.toggle('is-on', is); b.toggleAttribute('aria-current', is); if (is) on = b; });
  const ink = $('.tab-ink');
  if (on) { ink.style.width = on.offsetWidth + 'px'; ink.style.transform = `translateX(${on.offsetLeft}px)`; ink.style.opacity = 1; }
}
addEventListener('resize', setTabs);
$('.tab[data-go="loft"]').addEventListener('pointerenter', () => ensureLoft(), { once: true });

function showScene(name) {
  $$('.scene').forEach(s => s.classList.toggle('is-active', s.id === 'scene-' + name));
  state.scene = name;
  for (const k of ['tower', 'arrival']) if (k === name) living[k].start();
  setTimeout(() => { for (const k of ['tower', 'arrival']) if (k !== state.scene) living[k].stop(); }, 1000);
  hidePeek(); $('#unit-tip').hidden = true;
  setTabs();
  history.replaceState(null, '', '#' + (name === 'floor' ? 'floor-' + state.floor : name));
}

/** camera flight out of the current living picture: dolly + radial blur, then the next scene settles in */
async function flyOut(L, point, zoom = 2) {
  if (!L || reduceMotion) return;
  L.dolly(zoom, 1150, point, easeIn);
  L.tween('blur', 1, 1150, easeIn);
  await wait(650);
}
function settleIn(L, from = 1.45, center) {
  if (!L) return;
  L.zoom = from; L.blur = reduceMotion ? 0 : 0.9;
  if (center) L.center = [...center];
  L.dolly(1, reduceMotion ? 1 : 1700, [0.5, 0.5], easeOut);
  L.tween('blur', 0, reduceMotion ? 1 : 1300, easeOut);
}
function resetLiving(L) { setTimeout(() => { if (state.scene !== Object.keys(living).find(k => living[k] === L)) { L.zoom = 1; L.blur = 0; L.center = [0.5, 0.5]; } }, 1200); }

async function go(name, opts = {}) {
  if (busy) return;
  if (name === state.scene && name !== 'tower') return;
  if (name === 'tower' && state.scene === 'tower') { clearFloor(); return; }
  busy = true;
  try {
    const from = state.scene;
    if (name === 'loft') {
      const flash = $('#flash');
      if (!reduceMotion) { if (from === 'tower' || from === 'arrival') flyOut(living[from], [0.5, 0.5], 1.6); flash.classList.add('is-on'); await wait(600); }
      showScene('loft');
      // lift the white flash right away; the loft shows its own loading state until the model is in
      setTimeout(() => flash.classList.remove('is-on'), 150);
      await enterLoft(opts.loftAt);
      return;
    }
    if (from === 'tower' || from === 'arrival') {
      const pt = name === 'arrival' ? [0.45, 0.88] : name === 'tower' ? [0.5, 0.15] : [0.5, 0.5];
      await flyOut(living[from], pt, name === 'arrival' ? 2.1 : 1.8);
      resetLiving(living[from]);
    }
    if (name === 'tower') {
      settleIn(living.tower, from === 'floor' ? 1.6 : 1.35, state.floor ? bandCenter(state.floor) : [0.5, 0.5]);
      showScene('tower');
      if (state.floor) setTimeout(() => focusBand(state.floor, false), 900);
    } else if (name === 'arrival') {
      settleIn(living.arrival, 1.5, [0.5, 0.3]);
      showScene('arrival');
    } else if (name === 'floor') {
      showScene('floor');
      await enterFloor(true);
    }
  } finally { busy = false; }
}

document.addEventListener('click', e => {
  const goBtn = e.target.closest('[data-go]');
  if (goBtn) { go(goBtn.dataset.go); return; }
  const open = e.target.closest('[data-open]');
  if (open) { openSheet(open.dataset.open); return; }
  const close = e.target.closest('[data-close]');
  if (close) { close.dataset.close === 'pano' ? closePano() : ($('#' + close.dataset.close).hidden = true); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('#contact').hidden) { $('#contact').hidden = true; return; }
    if (!$('#pano').hidden) return closePano();
    if (state.scene === 'floor') return go('tower');
    if (state.scene === 'tower') clearFloor();
  }
  if (!$('#pano').hidden && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) panoStep(e.key === 'ArrowRight' ? 1 : -1);
});
$('#contact').addEventListener('click', e => { if (e.target.id === 'contact') e.currentTarget.hidden = true; });
function openSheet(id) {
  if (id === 'contact') { $('#contact-unit').value = state.unit || ''; $('#form-done').hidden = true; }
  $('#' + id).hidden = false;
  $('#' + id).querySelector('input, .close')?.focus();
}
$('#contact-form').addEventListener('submit', e => { e.preventDefault(); $('#form-done').hidden = false; });

/* ================================================================ picker */

const peek = $('#peek');
function renderPicker() {
  const wrap = $('#picker-groups'); wrap.innerHTML = '';
  const openKey = groupOf(state.floor || '4').key;
  GROUPS.forEach(g => {
    const free = g.floors.reduce((a, f) => a + floorStats(f).free, 0);
    const el = document.createElement('div');
    el.className = 'grp' + (g.key === openKey ? ' is-open' : '');
    el.innerHTML = `<button class="grp-head" aria-expanded="${g.key === openKey}"><span>${g.name}</span><small>${g.range}</small></button>
      <div class="grp-floors"><div>${g.floors.map(f => {
        const s = floorStats(f);
        return `<button class="fl${f === state.floor ? ' is-on' : ''}" data-floor="${f}">
          <b>${f}. NP</b><span class="fl-mix">${mixOf(s)}</span>
          <span class="fl-free ${s.free ? '' : 'is-none'}">${s.free ? s.free + ' volných' : 'vyprodáno'}</span><span class="fl-arr">›</span></button>`;
      }).join('')}</div></div>`;
    const head = el.querySelector('.grp-head');
    head.addEventListener('click', () => {
      $$('.grp', wrap).forEach(x => { const on = x === el ? !x.classList.contains('is-open') : false; x.classList.toggle('is-open', on); x.querySelector('.grp-head').setAttribute('aria-expanded', on); });
    });
    head.addEventListener('pointerenter', () => showPeek(g, head, free));
    head.addEventListener('pointerleave', hidePeek);
    wrap.append(el);
  });
}
function showPeek(g, anchor, free) {
  if (mobile()) return;
  const r = anchor.getBoundingClientRect(), pr = $('#picker').getBoundingClientRect();
  $('#peek-img').src = imgOf(g.img);
  $('#peek-title').textContent = g.name;
  const total = g.floors.reduce((a, f) => a + floorStats(f).total, 0);
  $('#peek-sub').textContent = `${g.range} · ${total} ${g.word} · ${free} volných`;
  peek.style.right = (innerWidth - pr.left + 12) + 'px';
  peek.style.top = Math.max(80, r.top - 20) + 'px';
  peek.hidden = false;
}
function hidePeek() { peek.hidden = true; }

const pickerEl = $('#picker');
pickerEl.addEventListener('pointerover', e => { const t = e.target.closest('.fl'); if (t) hotFloor(t.dataset.floor); });
pickerEl.addEventListener('pointerleave', () => hotFloor(null));
pickerEl.addEventListener('click', e => { const t = e.target.closest('.fl'); if (t) pickFloor(t.dataset.floor); });
$('#real-status').addEventListener('change', e => {
  realStatus = e.target.checked;
  renderPicker();
  if (state.floor) fillFloorCard(state.floor);
  if (floor3d) { floor3d.refresh(); buildMarkers(); applyFilter(); updateFloorCap(); }
});

/* ================================================================= tower */

const SVGNS = 'http://www.w3.org/2000/svg';
const FW = 2080, FH = 1200;   // facade polygon space (matches the 2560 x 1477 render)
const bands = {};
const bsvg = $('#bands');
FLOORS.forEach(f => {
  const pts = data.floorMasks[f].trim().split(/\s+/).map(p => p.split(',').map(Number)).map(([x, y]) => [x / FW, y / FH]);
  const poly = document.createElementNS(SVGNS, 'polygon');
  poly.setAttribute('class', 'band'); poly.dataset.floor = f;
  poly.setAttribute('tabindex', '0'); poly.setAttribute('role', 'button');
  poly.setAttribute('aria-label', `${f}. nadzemní podlaží`);
  const label = document.createElementNS(SVGNS, 'text');
  label.setAttribute('class', 'band-label'); label.dataset.floor = f; label.textContent = `${f}. NP`;
  bsvg.append(poly, label);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  bands[f] = { pts, poly, label, c: [xs.reduce((a, b) => a + b) / xs.length, ys.reduce((a, b) => a + b) / ys.length], left: Math.min(...xs) };
});
const bandCenter = f => bands[f].c;
living.tower.onFrame(L => {
  for (const f of FLOORS) {
    const b = bands[f];
    b.poly.setAttribute('points', b.pts.map(([x, y]) => { const p = L.project(x, y); return p ? `${p.x.toFixed(1)},${p.y.toFixed(1)}` : '0,0'; }).join(' '));
    const lp = L.project(b.c[0] + 0.1, b.c[1]);
    if (lp) { b.label.setAttribute('x', lp.x); b.label.setAttribute('y', lp.y + 4); }
  }
});
function hotFloor(f) {
  $$('.band, .band-label').forEach(el => el.classList.toggle('is-hot', el.dataset.floor === f || (el.dataset.floor === state.floor && el.classList.contains('band-label'))));
  $$('.fl').forEach(el => el.classList.toggle('is-hot', el.dataset.floor === f));
}
bsvg.addEventListener('pointerover', e => { const t = e.target.closest('.band'); if (t) hotFloor(t.dataset.floor); });
bsvg.addEventListener('pointerleave', () => hotFloor(null));
bsvg.addEventListener('click', e => { const t = e.target.closest('.band'); if (t) pickFloor(t.dataset.floor); });
bsvg.addEventListener('keydown', e => { const t = e.target.closest('.band'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickFloor(t.dataset.floor); } });

function fillFloorCard(f) {
  const s = floorStats(f), g = groupOf(f);
  $('#fc-img').src = imgOf(g.img);
  $('#fc-title').textContent = `${f}. NP · ${g.name}`;
  $('#fc-sub').textContent = `${mixOf(s)} · ${s.free ? s.free + ' volných' : 'vyprodáno'}${s.lofts ? ' · strop 4,3 m' : ''}`;
}
function focusBand(f, move = true) {
  $$('.band').forEach(el => el.classList.toggle('is-on', el.dataset.floor === f));
  $$('.fl').forEach(el => el.classList.toggle('is-on', el.dataset.floor === f));
  hotFloor(null);
  fillFloorCard(f);
  const card = $('#floorcard'); card.hidden = false; card.style.animation = 'none'; card.offsetHeight; card.style.animation = '';
  $('#scene-tower').classList.add('has-floor');
  if (move) {
    const L = living.tower, c = bands[f].c;
    // lean in toward the floor, a touch left so the band clears the picker
    const z = 1.35;
    L.zoom = L.zoom; const tgt = [c[0] + 0.06, c[1]];
    const zr = (() => { const z0 = L.zoom; L.zoom = z; const rx = L.centerRange(0), ry = L.centerRange(1); L.zoom = z0; return [rx, ry]; })();
    tgt[0] = Math.min(Math.max(tgt[0], zr[0][0]), zr[0][1]); tgt[1] = Math.min(Math.max(tgt[1], zr[1][0]), zr[1][1]);
    L.dolly(z, 1400, tgt);
  }
}
function clearFloor() {
  state.floor = null;
  $$('.band, .fl').forEach(el => el.classList.remove('is-on'));
  $('#floorcard').hidden = true;
  $('#scene-tower').classList.remove('has-floor');
  living.tower.dolly(1, 1200, [0.5, 0.5]);
}
function pickFloor(f) {
  if (state.scene === 'floor') { if (f !== state.floor) switchFloor(f); return; }
  if (state.scene !== 'tower') return;
  if (state.floor === f && !$('#floorcard').hidden) return enterFloorFromTower();
  state.floor = f;
  focusBand(f);
}
async function enterFloorFromTower() {
  if (busy) return;
  busy = true;
  try {
    const L = living.tower, c = bands[state.floor].c;
    await flyOut(L, c, 2.6);
    resetLiving(L);
    showScene('floor');
    await enterFloor(true);
  } finally { busy = false; }
}
$('#floorcard').addEventListener('click', enterFloorFromTower);

/* ============================================================== floor 3D */

let floor3d = null, floorShown = null, filter = 'all';
const tip = $('#unit-tip');
const markers = new Map();

function unitTip(id, p) {
  if (!id || !p) { tip.hidden = true; return; }
  const u = unitsById[id], st = statusOf(u), t = TYPES[typeOf(u)];
  tip.innerHTML = `<img src="${imgOf(t.imgs[0])}" alt=""><div><b>${u.number} · ${t.name}</b>
    <span>${dispo(u)} · ${u['floor-area']} m² · ${u.floor.replace('.NP', '. NP')}</span>
    <span class="s s-${st}">${STATUS_TXT[st]}${st === 'free' && !realStatus ? ' · ' + mil(priceOf(u)) : ''}</span></div>`;
  tip.style.left = p.x + 'px'; tip.style.top = p.y + 'px';
  tip.hidden = false;
}
async function ensureFloor3d() {
  if (floor3d) return floor3d;
  const m = await import('./floor3d.js');
  floor3d = m.initFloor($('#floor3d'), {
    data,
    info: id => { const u = unitsById[id]; return { status: statusOf(u), type: typeOf(u) }; },
    onHover: (id, p) => { unitTip(id, p); markers.forEach((el, k) => el.classList.toggle('is-hot', k === id)); },
    onSelect: id => openUnit(id),
    onFrame: proj => {
      for (const [id, el] of markers) {
        const p = proj(id);
        const ok = p && p.z < 1 && (filter === 'all' || statusOf(unitsById[id]) === 'free');
        el.classList.toggle('is-hidden', !ok);
        if (p) el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      }
    },
  });
  const inset = () => floor3d.setInset(mobile() ? { top: 175, bottom: innerHeight * 0.3 + 62 } : { right: 330, top: 60, bottom: 40 });
  inset(); addEventListener('resize', inset);
  return floor3d;
}
function buildMarkers() {
  const wrap = $('#markers'); wrap.innerHTML = ''; markers.clear();
  let i = 0;
  for (const p of data.floors[state.floor]) {
    const u = unitsById[p.id]; if (!u) continue;
    const st = statusOf(u); if (st === 'sold') continue;
    const b = document.createElement('button');
    b.className = 'mk' + (st === 'reserved' ? ' is-reserved' : '');
    b.textContent = u.number.replace(/^F/, '');
    b.style.animationDelay = (0.1 + (i++) * 0.025) + 's';
    b.setAttribute('aria-label', `${u.number}, ${dispo(u)}, ${STATUS_TXT[st]}`);
    b.addEventListener('pointerenter', () => { floor3d.setHot(u.number); const r = b.getBoundingClientRect(), sr = $('#scene-floor').getBoundingClientRect(); unitTip(u.number, { x: r.left + r.width / 2 - sr.left, y: r.top - sr.top }); });
    b.addEventListener('pointerleave', () => { floor3d.setHot(null); tip.hidden = true; });
    b.addEventListener('click', () => openUnit(u.number));
    wrap.append(b); markers.set(u.number, b);
  }
}
function updateFloorCap() {
  const s = floorStats(state.floor), g = groupOf(state.floor);
  $('#floor-eyebrow').textContent = `META Lofts · ${g.name}`;
  $('#floor-title').textContent = `${state.floor}. nadzemní podlaží`;
  $('#floor-sub').textContent = `${s.total} jednotek · ${s.free ? s.free + ' volných' : 'vše prodáno'} · klikněte na číslo bytu`;
  $$('.fl').forEach(el => el.classList.toggle('is-on', el.dataset.floor === state.floor));
}
async function enterFloor(fromAbove) {
  if (!state.floor) state.floor = '4';
  $('#floor-bg').style.backgroundImage = `url(${imgOf('facade')})`;
  const F = await ensureFloor3d();
  updateFloorCap();
  $('#markers').innerHTML = ''; markers.clear();
  if (floorShown !== state.floor) { floorShown = state.floor; F.frameAll(false); await Promise.all([F.show(state.floor, 0), F.frameAll(true, fromAbove)]); }
  else await F.frameAll(true, fromAbove);
  buildMarkers(); applyFilter();
  history.replaceState(null, '', '#floor-' + state.floor);
}
async function switchFloor(f) {
  if (!floor3d) return;
  const dir = Math.sign(+f - +state.floor);
  state.floor = f; floorShown = f;
  $('#markers').innerHTML = ''; markers.clear(); tip.hidden = true;
  updateFloorCap(); renderPicker();
  await floor3d.show(f, dir); floor3d.frameAll(true);
  buildMarkers(); applyFilter();
  history.replaceState(null, '', '#floor-' + f);
}
function applyFilter() {
  floor3d?.setFilter(id => filter === 'all' || statusOf(unitsById[id]) === 'free');
}
$$('[data-filter]').forEach(c => c.addEventListener('click', () => {
  filter = c.dataset.filter;
  $$('[data-filter]').forEach(x => x.classList.toggle('is-on', x === c));
  applyFilter();
}));

async function openUnit(id) {
  const u = unitsById[id]; if (!u) return;
  const t = TYPES[typeOf(u)], st = statusOf(u);
  state.unit = id; tip.hidden = true;
  const f = u.floor.replace('.NP', '');
  if (state.scene === 'floor' && floor3d) { if (f !== state.floor) await switchFloor(f); floor3d.select(id); await wait(reduceMotion ? 0 : 750); }
  const meta = `${u.number} · ${dispo(u)} · ${u['floor-area']} m² · ${STATUS_TXT[st]}${st === 'sold' ? '' : realStatus ? '' : ' · ' + mil(priceOf(u))}`;
  openPano({
    items: t.imgs.map(im => ({ img: im, title: ROOMS[im]?.[0] || t.name, sub: ROOMS[im]?.[1] || '' })),
    eyebrow: i => `${t.name} · ${f}. NP · místnost ${String(i + 1).padStart(2, '0')}`,
    meta, plan: `assets/plans/${t.plan}`, has3d: t.has3d,
    onClose: () => { state.unit = null; floor3d?.deselect(); if (state.scene === 'floor') floor3d?.frameAll(true); },
  });
}

/* ================================================================ panorama */

const pano = { items: [], i: 0, opt: null, drag: null, vel: 0, lastT: 0 };
const PL = living.pano;
const panoView = $('#pano-view');
PL.curve = 0.18;

function panoClamp() {
  const [lo, hi] = PL.centerRange(0); PL.center[0] = Math.min(Math.max(PL.center[0], lo), hi);
  const [vlo, vhi] = PL.centerRange(1); PL.center[1] = Math.min(Math.max(PL.center[1], vlo), vhi);
  return [lo, hi];
}
PL.onFrame(() => {
  if (!pano.drag) {
    // inertia, then a slow look-around when idle
    if (Math.abs(pano.vel) > 1e-5) { PL.center[0] += pano.vel; pano.vel *= 0.92; }
    else if (performance.now() - pano.lastT > 2600) PL.center[0] += Math.sin((performance.now() - pano.lastT) / 5200) * 0.00028;
  }
  const [lo, hi] = panoClamp();
  const k = hi > lo ? (PL.center[0] - lo) / (hi - lo) : 0.5;
  const deg = Math.round(35 + k * 110);
  $('#pano-deg').textContent = deg + '°';
  // compass wedge: the view direction swings with the pan
  const a = (deg - 90 - 90) * Math.PI / 180, w = 0.6;
  const p = (ang, r = 15) => `${(20 + Math.cos(ang) * r).toFixed(2)} ${(20 + Math.sin(ang) * r).toFixed(2)}`;
  $('#pano-wedge').setAttribute('d', `M20 20 L${p(a - w)} A15 15 0 0 1 ${p(a + w)} Z`);
  // jump ring to the next room
  const j = $('.jump', panoView);
  if (j) { const pp = PL.project(j._x, j._y); if (pp) { j.style.left = pp.x + 'px'; j.style.top = pp.y + 'px'; j.style.opacity = pp.visible && pp.x > 30 && pp.x < PL.cw - 30 ? 1 : 0; } }
});
panoView.addEventListener('pointerdown', e => {
  if (e.target.closest('button, figure')) return;
  pano.drag = { x: e.clientX, y: e.clientY, c: [...PL.center], t: performance.now() };
  panoView.setPointerCapture(e.pointerId); panoView.classList.add('is-drag'); pano.vel = 0;
});
panoView.addEventListener('pointermove', e => {
  if (!pano.drag) return;
  const w = panoView.clientWidth, h = panoView.clientHeight;
  const nx = pano.drag.c[0] - (e.clientX - pano.drag.x) / w / PL.zoom * 1.1;
  pano.vel = (nx - PL.center[0]) * 0.6;
  PL.center[0] = nx;
  PL.center[1] = pano.drag.c[1] - (e.clientY - pano.drag.y) / h / PL.zoom * 0.5;
  PL.mouse.tx = -(e.clientX - pano.drag.x) / w; // a touch of parallax while dragging
  pano.lastT = performance.now();
});
const endDrag = () => { if (!pano.drag) return; pano.drag = null; panoView.classList.remove('is-drag'); PL.mouse.tx = 0; pano.lastT = performance.now(); };
panoView.addEventListener('pointerup', endDrag);
panoView.addEventListener('pointercancel', endDrag);

async function openPano(opt) {
  pano.opt = opt; pano.items = opt.items;
  const wrap = $('#pano');
  wrap.classList.remove('is-leaving'); wrap.hidden = false;
  $('#pano-plan').hidden = true;
  $('#pano-planbtn').hidden = !opt.plan;
  if (opt.plan) $('#pano-plan-img').src = opt.plan;
  $('#pano-3d').hidden = !opt.has3d;
  if (opt.has3d) ensureLoft();   // start fetching the 3D loft while they look around
  const dots = $('#pano-dots'); dots.innerHTML = '';
  if (opt.items.length > 1) opt.items.forEach((it, k) => {
    const b = document.createElement('button');
    b.innerHTML = `<img src="${imgOf(it.img)}" alt="">`;
    b.setAttribute('aria-label', it.title);
    b.addEventListener('click', () => showRoom(k));
    dots.append(b);
  });
  PL.start();
  await showRoom(opt.index || 0, true);
  $('#pano .close').focus();
}
async function showRoom(k, first = false) {
  const n = pano.items.length;
  pano.i = (k + n) % n;
  const it = pano.items[pano.i], opt = pano.opt;
  if (!first && !reduceMotion) { PL.tween('blur', 0.8, 300, easeIn); await PL.tween('fade', 0, 300); }
  else PL.fade = 0;
  await PL.load(imgOf(it.img), depthOf(it.img));
  $('#pano-eyebrow').textContent = typeof opt.eyebrow === 'function' ? opt.eyebrow(pano.i) : opt.eyebrow;
  $('#pano-title').textContent = it.title;
  $('#pano-sub').textContent = [it.sub, opt.meta].filter(Boolean).join(' · ');
  $$('#pano-dots button').forEach((b, x) => b.classList.toggle('is-on', x === pano.i));
  // jump ring toward the next room
  $('#pano-jumps').innerHTML = '';
  if (n > 1) {
    const nx = pano.items[(pano.i + 1) % n];
    const j = document.createElement('button');
    j.className = 'jump'; j._x = it.jx ?? 0.66; j._y = it.jy ?? 0.6;
    j.innerHTML = `<span>${nx.title}</span>`;
    j.setAttribute('aria-label', 'Přejít: ' + nx.title);
    j.addEventListener('click', () => panoStep(1));
    $('#pano-jumps').append(j);
  }
  PL.zoom = 1.6; PL.center = [first ? 0.4 : 0.5, 0.5]; PL.blur = reduceMotion ? 0 : 0.7; pano.vel = 0; pano.lastT = performance.now();
  PL.dolly(1.3, reduceMotion ? 1 : 1500, [0.5, 0.52], easeOut);
  PL.tween('blur', 0, 1100, easeOut);
  PL.tween('fade', 1, 500);
}
function panoStep(d) { if (pano.items.length > 1) showRoom(pano.i + d); }
function closePano() {
  const wrap = $('#pano');
  if (wrap.hidden) return;
  wrap.classList.add('is-leaving');
  setTimeout(() => { wrap.hidden = true; wrap.classList.remove('is-leaving'); PL.stop(); }, 430);
  pano.opt?.onClose?.();
}
$('#pano-planbtn').addEventListener('click', () => { $('#pano-plan').hidden = !$('#pano-plan').hidden; });
$('#pano-3d').addEventListener('click', async () => {
  const wrap = $('#pano'); wrap.hidden = true; PL.stop();
  const u = state.unit;
  if (state.scene === 'floor' && floor3d && u) { const p = floor3d.dive(u); await wait(650); $('#flash').classList.add('is-on'); await p; }
  await go('loft', { loftAt: 'Obývák' });
});

/* ================================================================= arrival */

const ARRIVAL = [
  { n: 1, x: .353, y: .8, title: 'Vstup do domu', sub: 'Lobby pod arkýři', img: 'viz5-v2-bez-znacek_1' },
  { n: 2, x: .36, y: .5, title: 'Prosklené arkýře', sub: 'Lofty přes dvě podlaží', img: 'cam-2-v3_1' },
  { n: 3, x: .245, y: .745, title: 'Náměstí', sub: 'Kavárny a obchody v parteru', img: 'cam-e1-plaza-juhovychod_1' },
];
const arrivalItems = ARRIVAL.map(a => ({ img: a.img, title: a.title, sub: a.sub }));
const openArrival = k => openPano({ items: arrivalItems, index: k, eyebrow: i => `Příjezd · META Lofts · místo ${String(i + 1).padStart(2, '0')}`, meta: '' });
ARRIVAL.forEach((a, k) => {
  const b = document.createElement('button');
  b.className = 'hs'; b.textContent = a.n; b.setAttribute('aria-label', a.title);
  b.addEventListener('click', () => openArrival(k));
  $('#arrival-hotspots').append(b);
  const c = document.createElement('button');
  c.className = 'acard glass';
  c.innerHTML = `<img src="${imgOf(a.img)}" alt=""><span><b>${a.title}</b><span>${a.sub}</span></span>`;
  c.addEventListener('click', () => openArrival(k));
  $('#arrival-cards').append(c);
  const hot = on => { b.classList.toggle('is-hot', on); c.classList.toggle('is-hot', on); };
  for (const el of [b, c]) { el.addEventListener('pointerenter', () => hot(true)); el.addEventListener('pointerleave', () => hot(false)); }
  a.el = b;
});
living.arrival.onFrame(L => {
  for (const a of ARRIVAL) {
    const p = L.project(a.x, a.y); if (!p) continue;
    a.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    a.el.style.opacity = p.visible ? '' : '0';
  }
});

/* =================================================================== loft */

let loftPromise = null;
function ensureLoft() {
  return loftPromise ||= import('./loft3d.js').then(m => m.initLoft($('#loft-canvas'), {
    openViewer: (img, title, onStand) => openPano({ items: [{ img, title: ROOMS[img]?.[0] || title, sub: ROOMS[img]?.[1] || '' }], eyebrow: 'Typický loft · F402 · vizualizace', meta: '', has3d: false, onClose: null }),
  })).catch(err => { $('#loft-loading').textContent = '3D model se nepodařilo načíst: ' + err.message; console.error(err); });
}
async function enterLoft(at) { const L = await ensureLoft(); if (at && L) L.enter(at); }

/* =================================================================== boot */

renderPicker();
setTabs();
const T = living.tower;
await T.ready_;
const start = location.hash.replace('#', '');
if (start && start !== 'tower') {
  document.body.classList.remove('is-booting');
  T.start();
  if (start.startsWith('floor')) { state.floor = start.split('-')[1] || '4'; renderPicker(); showScene('floor'); await enterFloor(true); }
  else if (start === 'arrival') { living.arrival.start(); showScene('arrival'); }
  else if (start === 'loft') go('loft');
} else {
  // the house emerges from evening mist, then the interface arrives
  T.fog = reduceMotion ? 0 : 1; T.zoom = reduceMotion ? 1 : 1.55; T.fade = 0; T.center = [0.55, 0.45];
  T.start();
  T.tween('fade', 1, 900);
  T.dolly(1, 5200, [0.5, 0.5], t => 1 - Math.pow(1 - t, 2.2));
  T.tween('fog', 0, 5200, t => t < .15 ? 0 : smooth((t - .15) / .85));
  await wait(reduceMotion ? 0 : 2600);
  document.body.classList.remove('is-booting');
}
// warm up the heavy modules in the background
setTimeout(() => { ensureFloor3d(); }, 3500);
// handy for demos and automated checks
window.metaPilot = { go, pickFloor, enterFloor: enterFloorFromTower, openUnit, openArrival, state, loft: () => loftPromise, floor: () => floor3d };
