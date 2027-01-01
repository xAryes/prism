// Settings: everything this browser keeps, as one file to take elsewhere, the way back, and a fresh start. The checks are in settingsfile.js.
import { ic } from '/icons.js';
import { stored } from '/format.js';
import { WALLETS, isOurs, MOST_BYTES, pack, taken, tally, unpack } from '/settingsfile.js';

const keptNow = () => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));

export function createSettings({ esc }) {
  const box = document.createElement('div');
  box.className = 'keys mylinks setts';
  box.hidden = true;
  document.body.append(box);
  const $ = (s) => box.querySelector(s);
  let was = null,
    file = '', // the text of the file picked, until it is used or left
    own = false,
    ask = ''; // '' · 'use' · 'again'
  const button = (act, l, c = '') => `<button type="button" class="pillbtn ${c}" data-act="${act}">${l}</button>`,
    row = (b, small, right) =>
      `<div class="st-r"><span><b>${b}</b><small>${small}</small></span><span>${right}</span></div>`;
  function draw(say = '') {
    const kept = pack(keptNow(), { own: true }).settings,
      has = tally(kept),
      mine = !!kept[WALLETS]?.length,
      f = file ? unpack(file, { own }) : null;
    // what it takes away is said before: alerts here are those of the Telegram chat too
    const n = kept['sl:alerts']?.length || 0,
      chat = !!stored('sl:tg', {}).linked,
      goes = !f?.alerts
        ? ''
        : n
          ? ` Your ${n > 1 ? `${n} alerts go` : 'alert goes'}${chat ? ', in Telegram too' : ''}.`
          : chat
            ? ' Its alerts go to Telegram too.'
            : '';
    const box2 = (on) =>
      `<label class="st-own"><input type="checkbox" ${on ? 'checked' : ''}>With my wallets. They are private</label>`;
    box.innerHTML = `<div class="keys-box" role="dialog" aria-modal="true" aria-label="Settings"><div class="keys-h"><span class="fp-title">Settings</span><span class="grow"></span><button type="button" class="icb" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <p class="ml-say">They stay in this browser.${has ? ` Here now: ${has}.` : ''}</p>${
        ask === 'use' && f && !f.why
          ? row(
              'Use this file?',
              `${f.has ? `It holds ${f.has}. ` : ''}What is in it replaces yours, the rest stays.${goes}`,
              button('use', 'Use it', 'accent') + button('back', 'Cancel'),
            ) + (f.own ? box2(own) : '')
          : row('Save to a file', 'To keep, or to open in another browser', button('save', 'Save')) +
            (mine ? box2(own) : '') +
            row('Open a file', 'One saved from here', button('pick', 'Open'))
      }${
        ask === 'again'
          ? row(
              'Remove everything?',
              'Stars, alerts, layouts and lines go for good. Alerts in Telegram stay there: /stop ends them.',
              button('again', 'Remove', 'bad') + button('back', 'Cancel'),
            )
          : ask
            ? ''
            : row('Start again', 'Prism as on the first day', button('ask', 'Start again'))
      }<p class="ml-say st-say" role="status">${esc(say)}</p><input type="file" accept="application/json,.json" hidden></div>`;
  }
  function save() {
    const d = pack(keptNow(), { own }),
      a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }));
    a.download = `prism-settings-${d.at.slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    draw(`Saved${own ? ', with your wallets' : ''}.`);
  }
  /** the page writes some settings as it leaves: it is reloaded at once, and what it wrote meanwhile is put right */
  function put(keys) {
    const go = () => {
      for (const k of Object.keys(localStorage)) if (isOurs(k) && keys.drop(k)) localStorage.removeItem(k);
      for (const [k, t] of Object.entries(keys.set)) localStorage.setItem(k, t);
    };
    go();
    addEventListener('pagehide', go);
    location.reload();
  }
  function use() {
    const f = unpack(file, { own });
    if (f.why) return draw(f.why);
    try {
      put({ drop: () => false, set: taken(keptNow(), f.keys) }); // what the file says nothing of stays
    } catch {
      draw('This browser has no room left for them.');
    }
  }
  function again() {
    sessionStorage.removeItem('sl:boot');
    put({ drop: () => true, set: {} });
  }
  async function picked(x) {
    if (!x) return;
    file = x.size > MOST_BYTES ? '' : await x.text().catch(() => '');
    const f = unpack(file);
    own = false;
    ask = f.why ? '' : 'use';
    if (f.why) file = '';
    draw(f.why || '');
    $('[data-act="use"], [data-act="pick"]').focus();
  }
  function open() {
    was = document.activeElement;
    file = ask = '';
    own = false;
    box.hidden = false;
    draw();
    $('[data-act="save"]').focus();
  }
  function close() {
    box.hidden = true;
    was?.focus?.();
  }
  box.addEventListener('click', (e) => {
    if (e.target === box) return close();
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (!a) return;
    if (a === 'close') return close();
    if (a === 'save') return save();
    if (a === 'pick') return $('input[type=file]').click();
    if (a === 'use') return use();
    if (a === 'again') return again();
    ask = a === 'ask' ? 'again' : '';
    file = '';
    own = false;
    draw();
    $(ask ? '[data-act="back"]' : '[data-act="save"]').focus(); // the harmless answer is the one under the key
  });
  box.addEventListener('change', (e) => {
    if (e.target.type === 'file') return picked(e.target.files[0]);
    own = e.target.checked;
    draw();
    $('.st-own input')?.focus();
  });
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') return close();
    if (e.key !== 'Tab') return;
    const l = [...box.querySelectorAll('button, input:not([hidden])')],
      i = l.indexOf(document.activeElement);
    e.preventDefault();
    l[(i + (e.shiftKey ? l.length - 1 : 1)) % l.length]?.focus();
  });
  return {
    open,
    close,
    get isOpen() {
      return !box.hidden;
    },
  };
}
