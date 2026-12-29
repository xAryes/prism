// Your links: the owner's affiliate codes, one line a DEX. Only a page open on the machine Prism runs on has it (the server refuses every other).
// What is pasted here is kept in .cache/links.json, and every link to that DEX carries it from then on (server/referrals.mjs).
import { esc } from '/format.js';
import { ic } from '/icons.js';

const WHO = [
  ['open', 'Anybody can have one', 'an account there is enough'],
  ['apply', 'They choose who', 'a form to fill in'],
  ['volume', 'After trading there', 'the amount beside each'],
];

/** o: { VN, vdot, heard(links): the rest of the page learns what changed } */
export function createMyLinks({ VN, vdot, heard }) {
  const box = document.createElement('div');
  box.className = 'keys mylinks';
  box.hidden = true;
  box.innerHTML = `<div class="keys-box" role="dialog" aria-label="Your links"><div class="keys-h"><span class="fp-title">Your links</span><span class="sub" id="mlSum"></span><span class="grow"></span><button type="button" class="icb" aria-label="Close">${ic('x')}</button></div><p class="ml-say">Paste a code, or the whole link a DEX gave you. Every link to that DEX then carries it.</p><div class="ml-l" id="mlList"></div></div>`;
  document.body.append(box);
  const $ = (s) => box.querySelector(s),
    said = new Map();
  let rows = [],
    was = null;
  const ask = (body) =>
    fetch('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
      .then((r) => r.json())
      .catch(() => ({ error: 'Prism does not answer. Try again.' }));
  const line = (r) => {
    const s = said.get(r.id);
    return `<div class="ml-r${r.code ? ' set' : ''}" data-v="${r.id}"><span class="ml-n">${vdot(r.id)}<b>${esc(VN(r.id))}</b>${r.need ? `<small>${esc(r.need)}</small>` : ''}</span><span class="ml-p">${esc(r.pays || '')}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span>
    <span class="ml-f"><input class="field" value="${esc(r.code || '')}" placeholder="${r.whole ? 'The whole link, https://…' : 'Code or link'}" aria-label="Code or link for ${esc(VN(r.id))}" autocomplete="off" autocapitalize="off" spellcheck="false">${s ? `<small class="${s.bad ? 'dn' : 'up'}">${esc(s.text)}</small>` : ''}</span>
    <span class="ml-o">${r.code ? `<a class="lk" href="${esc((r.join || r.market).url)}" target="_blank" rel="noopener noreferrer" data-tip="The page a visitor lands on to sign up. Look for your code there">Test${ic('out')}</a>` : `<a class="lk" href="${esc(r.get)}" target="_blank" rel="noopener noreferrer">Get one${ic('out')}</a>`}</span><span class="ml-c" data-tip="${r.clicks} clicks since the start${r.signups ? `, ${r.signups} on its sign-up page` : ''}">${r.week || ''}</span></div>`;
  };
  function draw() {
    const can = rows.filter((r) => r.who !== 'none'),
      none = rows.filter((r) => r.who === 'none'),
      week = rows.reduce((s, r) => s + r.week, 0),
      f = document.activeElement,
      at = box.contains(f) ? f.closest('.ml-r')?.dataset.v : null;
    $('#mlSum').textContent =
      `${can.filter((r) => r.code).length} of ${can.length} set${week ? `, ${week} click${week > 1 ? 's' : ''} in seven days` : ''}`;
    $('#mlList').innerHTML =
      WHO.map(
        ([k, t, s], i) =>
          `<div class="ml-h"><b>${t}</b><span class="sub">${s}</span>${i ? '' : '<i>Clicks, 7 days</i>'}</div>${can
            .filter((r) => r.who === k)
            .map(line)
            .join('')}`,
      ).join('') +
      (none.length
        ? `<div class="ml-h"><b>No programme</b></div>${none.map((r) => `<div class="ml-r"><span class="ml-n">${vdot(r.id)}<b>${esc(VN(r.id))}</b></span><span class="ml-p">${esc(r.note || '')}</span></div>`).join('')}`
        : '');
    if (at) $(`.ml-r[data-v="${at}"] input`)?.focus({ preventScroll: true });
  }
  async function save(id, code) {
    const r = rows.find((x) => x.id === id);
    if (!r || (r.code || '') === code.trim()) return;
    const d = await ask({ venue: id, code });
    if (d.error) said.set(id, { text: d.error, bad: true });
    else said.set(id, { text: code.trim() ? 'Saved' : 'Removed' });
    if (d.rows) rows = d.rows;
    if (d.links) heard(d.links);
    if (d.error) {
      const i = $(`.ml-r[data-v="${id}"] input`),
        kept = i?.value;
      draw();
      const n = $(`.ml-r[data-v="${id}"] input`);
      if (n && kept != null) n.value = kept;
    } else draw();
  }
  async function open() {
    was = document.activeElement;
    box.hidden = false;
    said.clear();
    const d = await ask({});
    if (d.rows) {
      rows = d.rows;
      draw();
    } else $('#mlList').innerHTML = `<p class="ml-say">${esc(d.error || 'Only on the machine Prism runs on.')}</p>`;
    $('.icb').focus();
  }
  function close() {
    box.hidden = true;
    was?.focus?.();
  }
  $('.icb').onclick = close;
  box.addEventListener('click', (e) => {
    if (e.target === box) close();
  });
  box.addEventListener('change', (e) => {
    const r = e.target.closest('.ml-r');
    if (r && e.target.matches('input')) save(r.dataset.v, e.target.value);
  });
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && e.target.matches('input')) e.target.blur();
  });
  return {
    open,
    close,
    get isOpen() {
      return !box.hidden;
    },
  };
}
