/* Flora Medici – Foto-Betrachter
 * - Vollbild mit Zoom (zwei Finger / Doppeltippen), Verschieben und Wischen zum nächsten Foto
 * - Vergleich zweier Fotos untereinander, jedes einzeln zoombar
 * items: [{ src, title, lines: [Text…], badge: { text, cls }, link: '#route' }]
 */
import { esc } from './util.js';

const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const LEFT = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
const RIGHT = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

/** Macht ein Bild zoom- und verschiebbar. onSwipe(+1/-1) wird nur bei nicht vergrößertem Bild ausgelöst. */
function zoomable(img, onSwipe) {
  let scale = 1; let tx = 0; let ty = 0;
  const pts = new Map();
  let start = null;
  let lastTap = 0;
  let moved = false;

  const bounds = () => {
    const w = img.clientWidth; const h = img.clientHeight;
    const mx = ((scale - 1) * w) / 2; const my = ((scale - 1) * h) / 2;
    tx = Math.max(-mx, Math.min(mx, tx));
    ty = Math.max(-my, Math.min(my, ty));
  };
  const apply = (animate = false) => {
    bounds();
    img.style.transition = animate ? 'transform .2s ease' : 'none';
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
  };
  const snapshot = () => {
    const p = [...pts.values()];
    const d = p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
    start = { scale, tx, ty, d, x: p[0]?.x || 0, y: p[0]?.y || 0 };
  };

  img.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    img.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    snapshot();
  });
  img.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.values()];
    if (p.length >= 2 && start.d) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      scale = Math.max(1, Math.min(5, (start.scale * d) / start.d));
      moved = true;
      apply();
    } else if (p.length === 1) {
      const dx = p[0].x - start.x; const dy = p[0].y - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (scale > 1) { tx = start.tx + dx; ty = start.ty + dy; apply(); } else { img.style.transform = `translateX(${dx * 0.6}px)`; }
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    const p0 = pts.get(e.pointerId);
    const wasSingle = pts.size === 1;
    pts.delete(e.pointerId);
    if (wasSingle && scale === 1) {
      const dx = p0.x - start.x;
      if (moved && Math.abs(dx) > 60 && onSwipe) { onSwipe(dx < 0 ? 1 : -1); return; }
      if (!moved) {
        const now = Date.now();
        if (now - lastTap < 320) { scale = 2.5; tx = 0; ty = 0; apply(true); lastTap = 0; return; }
        lastTap = now;
      }
      apply(true);
    } else if (wasSingle && !moved) {
      const now = Date.now();
      if (now - lastTap < 320) { scale = 1; tx = 0; ty = 0; apply(true); lastTap = 0; return; }
      lastTap = now;
    }
    if (scale < 1.05) { scale = 1; tx = 0; ty = 0; apply(true); }
    snapshot();
  };
  img.addEventListener('pointerup', end);
  img.addEventListener('pointercancel', end);
  return { reset() { scale = 1; tx = 0; ty = 0; apply(); } };
}

function overlay(html) {
  const el = document.createElement('div');
  el.className = 'viewer';
  el.innerHTML = html;
  document.body.appendChild(el);
  document.body.classList.add('no-scroll');
  const close = () => { el.remove(); document.body.classList.remove('no-scroll'); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  el.querySelector('.v-close').addEventListener('click', close);
  return { el, close };
}

const caption = (it) => `
  <div class="v-title">${esc(it.title)}${it.badge ? ` <span class="badge ${it.badge.cls}">${esc(it.badge.text)}</span>` : ''}</div>
  ${(it.lines || []).filter(Boolean).map((l) => `<div class="v-line">${esc(l)}</div>`).join('')}`;

/** Vollbild-Ansicht mit Wischen zwischen allen Fotos. */
export function openViewer(items, index = 0, onLink) {
  if (!items.length) return;
  let i = Math.max(0, Math.min(items.length - 1, index));
  const { el, close } = overlay(`
    <div class="v-top"><span class="v-count"></span><button class="v-btn v-close" aria-label="Schließen">${X}</button></div>
    <div class="v-stage"><img class="v-img" alt=""></div>
    <button class="v-btn v-nav v-prev" aria-label="Vorheriges Foto">${LEFT}</button>
    <button class="v-btn v-nav v-next" aria-label="Nächstes Foto">${RIGHT}</button>
    <div class="v-cap"></div>`);
  const img = el.querySelector('.v-img');
  const go = (d) => { const n = i + d; if (n < 0 || n >= items.length) { z.reset(); return; } i = n; show(); };
  const z = zoomable(img, go);
  function show() {
    const it = items[i];
    img.src = it.src;
    z.reset();
    el.querySelector('.v-count').textContent = `${i + 1} / ${items.length}`;
    el.querySelector('.v-prev').hidden = i === 0;
    el.querySelector('.v-next').hidden = i === items.length - 1;
    el.querySelector('.v-cap').innerHTML = `${caption(it)}${it.link && onLink ? '<button class="btn small secondary v-link">Befund ansehen</button>' : ''}
      <div class="v-hint">Zum Vergrößern zwei Finger spreizen oder doppelt tippen</div>`;
    el.querySelector('.v-link')?.addEventListener('click', () => { close(); onLink(it.link); });
  }
  el.querySelector('.v-prev').addEventListener('click', () => go(-1));
  el.querySelector('.v-next').addEventListener('click', () => go(1));
  show();
}

/** Zwei Fotos untereinander vergleichen (jedes einzeln zoombar). */
export function openCompare(a, b) {
  const days = Math.round(Math.abs(b.t - a.t) / 86400000);
  const [first, second] = a.t <= b.t ? [a, b] : [b, a];
  const { el } = overlay(`
    <div class="v-top"><span class="v-count">Vergleich · ${days === 0 ? 'gleicher Tag' : `${days} Tag${days > 1 ? 'e' : ''} dazwischen`}</span>
      <button class="v-btn v-close" aria-label="Schließen">${X}</button></div>
    <div class="v-compare">
      ${[first, second].map((it, k) => `
        <div class="v-pane">
          <div class="v-stage"><img class="v-img" src="${it.src}" alt=""></div>
          <div class="v-cap small-cap"><span class="v-tag">${k === 0 ? 'Vorher' : 'Nachher'}</span>${caption(it)}</div>
        </div>`).join('')}
    </div>`);
  el.querySelectorAll('.v-img').forEach((img) => zoomable(img));
}
