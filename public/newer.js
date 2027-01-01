// The server was updated while this tab stayed open: one quiet line at the foot of the page, with Reload. Nothing is reloaded by itself.
/** hears the version the server tells at each connection; the first is the one this page came with */
export const createNewer = () => {
  let first = null,
    bar = null,
    left = null; // the version whose line was closed
  return (v) => {
    if (!v) return;
    first ??= v;
    if (v === first) return void (bar?.remove(), (bar = null)); // put back as it was
    if (bar || v === left) return;
    bar = document.createElement('div');
    bar.className = 'newer';
    bar.setAttribute('role', 'status');
    bar.innerHTML =
      '<span>Prism has a newer version.</span><button type="button" data-go>Reload</button><button type="button" aria-label="Later">Later</button>';
    bar.onclick = (e) => {
      if (e.target.closest('[data-go]')) return location.reload();
      if (!e.target.closest('button')) return;
      left = v;
      bar.remove();
      bar = null;
    };
    (document.querySelector('.footbar') || document.body.lastElementChild).before(bar);
  };
};
