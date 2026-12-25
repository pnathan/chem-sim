// Alloy lab page: catalogue list, detail view, diagram, lever readout.
import { ALLOYS, FAMILIES, alloysInFamily } from './data/alloys.js';
import { SYSTEMS } from './data/systems.js';
import { SOURCES } from './data/sources.js';
import { eutecticState } from './model/eutectic.js';
import { drawSystem } from './render/systemDiagram.js';

const list = document.getElementById('list');
const detail = document.getElementById('detail');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const badge = (status) => `<span class="badge ${status}">${status}</span>`;

function renderList(selectedId) {
  list.innerHTML = '';
  for (const [fam, label] of Object.entries(FAMILIES)) {
    const items = alloysInFamily(fam);
    if (!items.length) continue;
    const h = document.createElement('div');
    h.className = 'fam';
    h.textContent = label;
    list.appendChild(h);
    for (const a of items) {
      const b = document.createElement('button');
      b.className = 'card' + (a.id === selectedId ? ' sel' : '');
      b.innerHTML = `${esc(a.name)} ${badge(a.status)}<div class="d">${esc(a.comp)}</div>`;
      b.addEventListener('click', () => select(a.id));
      list.appendChild(b);
    }
  }
}

function sourceLinks(keys) {
  return keys.map((k) => {
    const s = SOURCES[k];
    if (!s) return `<span class="muted">${esc(k)} (not in registry)</span>`;
    const access = `<span class="muted">[${s.access}]</span>`;
    return s.url
      ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a> ${access}`
      : `<span>${esc(s.title)}</span> ${access}`;
  }).join('');
}

function select(id) {
  const a = ALLOYS.find((x) => x.id === id);
  renderList(id);
  const sys = a.system ? SYSTEMS[a.system] : null;
  const benchLink = a.bench != null
    ? `<a class="btn" href="./index.html?C=${a.bench}">Load into furnace bench (C = ${a.bench} wt%)</a>` : '';

  let diagramHtml = '<p class="muted">No diagram model for this alloy here. See the Cu-Zn and other links in Sources.</p>';
  let readoutHtml = '';
  if (sys) {
    diagramHtml = `<canvas id="dg"></canvas>`;
    readoutHtml = sys.eutectic
      ? `<label class="muted">Temperature <span id="tOut"></span></label>
         <input id="tSlider" type="range" min="${sys.Trange[0]}" max="${sys.Trange[1]}" step="1" value="${sys.Trange[1]}">
         <dl id="readout"></dl>`
      : `<p class="muted">Only invariant reactions are shown for this system; there is no lever readout here.</p>`;
  }
  const invRows = sys ? sys.invariants.map((i) =>
    `<tr><td>${i.T.toFixed(1)}</td><td>${esc(i.reaction)}</td><td>${i.x.map((v) => v.toFixed(2)).join(', ')}</td><td>${badge(i.status)}</td></tr>`).join('') : '';

  detail.innerHTML = `
    <h1 class="alloy">${esc(a.name)} ${badge(a.status)}</h1>
    <div class="muted">${esc(a.designation)}</div>
    <dl>
      <dt>Composition</dt><dd>${esc(a.comp)}</dd>
      <dt>Melting / liquidus</dt><dd>${esc(a.melt)}</dd>
      <dt>Cooking (small lab melt)</dt><dd>${esc(a.cook)}</dd>
      <dt>Typical uses</dt><dd>${esc(a.uses)}</dd>
    </dl>
    ${a.status === 'memory' ? '<p class="warn">Numbers marked memory are not yet checked against a source. Verify against the named standard before relying on them.</p>' : ''}
    ${benchLink}
    <h2>Phase diagram${sys ? ': ' + esc(sys.title) : ''}</h2>
    ${diagramHtml}
    ${readoutHtml}
    ${sys ? `<h2>Invariant reactions</h2><table><tr><th>T (°C)</th><th>Reaction</th><th>Phase compositions (wt%)</th><th>Status</th></tr>${invRows}</table>
    <p class="muted">${esc(sys.notes)}</p>` : ''}
    <h2>Sources</h2>
    <div class="sources">${sourceLinks(a.src)}</div>
  `;

  if (sys) {
    const canvas = document.getElementById('dg');
    const x = a.x ?? (sys.eutectic ? sys.eutectic.xE : sys.xRange[0]);
    const slider = document.getElementById('tSlider');
    const update = () => {
      const T = slider ? Number(slider.value) : sys.Trange[1];
      if (slider) document.getElementById('tOut').textContent = `${T} °C`;
      drawSystem(canvas, sys, slider ? { x, T } : null);
      if (sys.eutectic) {
        const st = eutecticState(sys, x, T);
        document.getElementById('readout').innerHTML = `
          <dt>Region</dt><dd>${esc(st.region)}</dd>
          ${st.phases.map((p) => `<dt>${esc(p.name)}</dt><dd>${(p.fraction * 100).toFixed(1)} %</dd>`).join('')}`;
      }
    };
    if (slider) slider.addEventListener('input', update);
    window.addEventListener('resize', update);
    update();
  }
}

renderList(null);
select(ALLOYS[0].id);
