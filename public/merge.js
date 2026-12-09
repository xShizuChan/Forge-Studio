// Merge tab: two or three checkpoints into a new one, as Forge's Checkpoint Merger does it. The work is done by Forge's own Python
// (tools\merge.py, started by POST /studio/merge); while it runs the page asks GET /studio/merge every second and shows the progress.
// The new file lands in Forge's Stable-diffusion folder, and the model lists are read again when it is done.
const pick = k => $('#mg' + k), name = $('#mgName'), slider = $('#mgM'), go = $('#mgGo'), stop = $('#mgStop'), prog = $('#mgProg'), bar = $('#mgBar'), text = $('#mgText');
let method = 'sum', timer = null, shownDone = ''; // shownDone: the finished merge the toast was shown for (a reload must not show it again)

const r2 = x => Math.round(x * 100) / 100;
const stem = rel => rel.replace(/\\/g, '/').replace(/^Stable-diffusion\//, '').replace(/\.[^.]+$/, '');
const ckpts = () => Object.values(lists.cats || {}).filter(c => c.kind === 'ckpt').map(c => [c.rel, stem(c.rel)]).sort((x, y) => x[1].localeCompare(y[1]));
function fillAll() {
  const l = [['', 'Pick a checkpoint'], ...ckpts()];
  for (const k of ['A', 'B', 'C']) fill(pick(k), l);
  suggest();
}
// The name the server would give it, shown as the placeholder (Forge's own wording of the recipe)
function suggest() {
  const a = stem(pick('A').value), b = stem(pick('B').value), c = stem(pick('C').value), m = +slider.value;
  $('#mgMv').textContent = m.toFixed(2);
  name.placeholder = !a || !b ? 'Named after the recipe, or type a name' : method === 'sum' ? `${r2(1 - m)}(${a}) + ${r2(m)}(${b})` : `${a} + ${r2(m)}(${b} - ${c || 'C'})`;
}
function setMethod(v) {
  method = v;
  $$('#mgMethodSeg button').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#mgCRow').hidden = v !== 'diff';
  $('#mgFormula').textContent = v === 'sum' ? 'Result = A × (1 − M) + B × M. At 0.5 the two weigh the same; lower keeps more of A.'
    : 'Result = A + (B − C) × M. What B has that C does not (B is often C with extra training) is added to A.';
  suggest();
}
function render(s) {
  go.disabled = !!s.busy; stop.hidden = !s.busy;
  for (const el of [...$$('#merge select'), name, slider, $('#mgMeta')]) el.disabled = !!s.busy;
  prog.hidden = !s.busy && !s.done && !s.error;
  bar.style.width = (s.busy ? s.pct || 0 : s.done ? 100 : 0) + '%';
  prog.classList.toggle('bad', !!s.error && !s.busy);
  text.textContent = s.busy ? `${s.text || 'Working'}… ${Math.round(s.pct || 0)}%` : s.error ? `Not merged: ${s.error}` : s.done ? `Done: ${s.name} is in Forge’s Stable-diffusion folder` : '';
}
async function tick() {
  clearTimeout(timer); timer = null;
  let s; try { s = await api('/studio/merge'); } catch (e) { return render({ error: e.message }); }
  render(s);
  if (s.busy) { timer = setTimeout(tick, 1000); return; }
  if (s.done && shownDone !== s.done) { // finished since we last looked: the new checkpoint goes into the lists
    shownDone = s.done; toast(`Merged: ${s.name} is now one of your checkpoints`);
    lists.cats = await api('/studio/models').catch(() => lists.cats); fillAll();
    if (forgeUp) loadLists().catch(() => {});
  }
}
go.onclick = async () => {
  if (!pick('A').value || !pick('B').value || (method === 'diff' && !pick('C').value)) return toast(`Pick checkpoint ${!pick('A').value ? 'A' : !pick('B').value ? 'B' : 'C'} first`, 'bad');
  if (pick('A').value === pick('B').value) return toast('A and B are the same file: pick two different checkpoints', 'bad');
  go.disabled = true;
  try { render(await api('/studio/merge', { method: 'POST', body: { a: pick('A').value, b: pick('B').value, c: pick('C').value, method, m: +slider.value, name: name.value, meta: $('#mgMeta').checked } })); timer = setTimeout(tick, 1000); }
  catch (e) { go.disabled = false; toast(e.message, 'bad'); }
};
stop.onclick = () => api('/studio/merge', { method: 'POST', body: { op: 'stop' } }).then(render, e => toast(e.message, 'bad'));
$('#mgMethodSeg').onclick = e => { const b = e.target.closest('[data-v]'); if (b) setMethod(b.dataset.v); };
for (const k of ['A', 'B', 'C']) pick(k).onchange = suggest;
slider.oninput = suggest;
setMethod('sum');
// Shown: the checkpoints are read again first (a page that opens on this tab has no lists yet, and a download may have added one)
window.Merge = { async shown() { lists.cats = await api('/studio/models').catch(() => lists.cats); fillAll(); tick(); } };
