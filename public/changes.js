// Forge Studio: What's new. The notes of every version (changes.json, the GitHub release notes) in one window: Help → What's new,
// Settings → About, and once by itself after an update. Each change carries a label in changes.json ("- [new] …", [fixed], [better]) for the badge and the filter.
// A module loaded after app.js (uses $, $, esc, toast, D).
let list = null, kind = 'all';
const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
const LABEL = { new: 'New', fixed: 'Fixed', better: 'Better' };

function release(r, i, current) {
  let html = '', open = false; const n = { new: 0, fixed: 0, better: 0 };
  const close = () => { if (open) { html += '</ul>'; open = false; } };
  for (const raw of r.body.split('\n')) {
    const l = raw.trim(); if (!l) { close(); continue; }
    const h = /^\*\*([^*]+)\*\*(\s*\([^)]*\))?:?$/.exec(l) || /^#+\s*(.+)$/.exec(l);
    if (h) { close(); html += `<h4>${esc(h[1] + (h[2] || ''))}</h4>`; continue; }
    if (/^[-*] /.test(l)) {
      const m = /^[-*] (?:\[(new|fixed|better)\] )?/.exec(l), k = m[1] || 'better'; n[k]++;
      if (!open) { html += '<ul>'; open = true; }
      html += `<li data-k="${k}"><span class="chgk" data-k="${k}">${LABEL[k]}</span><span>${inline(l.slice(m[0].length))}</span></li>`; continue;
    }
    close(); html += `<p>${inline(l)}</p>`;
  }
  close();
  const date = r.date && new Date(r.date + 'T12:00').toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const sum = Object.entries(n).filter(([, c]) => c).map(([k, c]) => `<span class="chgk" data-k="${k}">${c} ${LABEL[k].toLowerCase()}</span>`).join('');
  return `<details class="chgrel"${i === 0 ? ' open' : ''}><summary><b>${esc(r.v)}</b>${r.v === current ? '<span class="chgnow">Your version</span>' : ''}`
    + `<span class="hint">${date || 'This version'}</span><span class="chgsum">${sum}</span></summary><div class="chgbody">${html}</div></details>`;
}
async function open() {
  if (!list) try { list = await (await fetch('changes.json', { cache: 'no-cache' })).json(); } catch { return toast('Could not load the patch notes', 'bad'); }
  const current = $('#sVersion').textContent || list[0]?.v;
  $('#chgList').innerHTML = list.map((r, i) => release(r, i, current)).join('');
  filter(kind); $('#chgDlg').showModal();
}
function filter(k) {
  kind = k; $$('#chgKinds button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  $('#chgList').dataset.k = k;
  if (k !== 'all') $$('#chgList details').forEach(d => { d.hidden = !d.querySelector(`li[data-k="${k}"]`); });
  else $$('#chgList details').forEach(d => { d.hidden = false; });
}
$('#chgKinds').onclick = e => { const b = e.target.closest('button'); if (b) filter(b.dataset.k); };
$('#chgAll').onclick = () => { const ds = $$('#chgList details:not([hidden])'), shut = ds.some(d => !d.open); ds.forEach(d => { d.open = shut; }); $('#chgAll').textContent = shut ? 'Fold all' : 'Open all'; };
document.addEventListener('click', e => { if (e.target.closest('[data-changes]')) open(); });
// Once after an update: the version changed since Studio was last open. Never seen one (this window is new in 2.1.0): open if there's a
// gallery already, so an update from 2.0 shows it too; a new install just remembers the version.
setTimeout(() => {
  const v = $('#sVersion').textContent; if (!v) return;
  const seen = localStorage.getItem('studio.seenVer'); localStorage.setItem('studio.seenVer', v);
  if ((seen ? seen !== v : D.history?.length) && !document.querySelector('dialog[open]')) open();
}, 4000);
window.Changes = { open };
