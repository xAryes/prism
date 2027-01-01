// Keep time windows (last hour of trades, the next earnings, etc.) relative to the recording.
(() => {
  window.DEMO = new Date(Number(document.currentScript.dataset.time)).toISOString().slice(0, 10);
  const RealDate = Date,
    offset = RealDate.now() - Number(document.currentScript.dataset.time);
  window.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [RealDate.now() - offset]));
    }
    static now() {
      return RealDate.now() - offset;
    }
  };
  const get = window.fetch;
  let timer;
  function explain(text) {
    const el = document.getElementById('demo-note');
    el.textContent = ' · ' + text;
    clearTimeout(timer);
    timer = setTimeout(() => (el.textContent = ''), 6000);
  }
  window.fetch = async (...args) => {
    const r = await get(...args);
    if (r.headers.has('x-demo-missing')) {
      const u = new URL(r.url);
      if (
        u.pathname === '/api/candles' &&
        ['240', '600'].includes(u.searchParams.get('limit')) &&
        !u.searchParams.has('end')
      )
        explain('Try 1h for BTC, ETH, SOL, HYPE or NVDA.');
      if (u.pathname === '/api/wallet') explain('Try the first two whales or the example in Your wallets.');
    }
    return r;
  };
  window.open = () => {
    explain('External links are off in this demo.');
    return null;
  };
  for (const event of ['click', 'auxclick'])
    document.addEventListener(
      event,
      (e) => {
        const a = e.target.closest('a[href]');
        if (a && (a.pathname.startsWith('/go/') || (a.protocol.startsWith('http') && a.origin !== location.origin))) {
          e.preventDefault();
          explain('External links are off in this demo.');
        }
      },
      true,
    );
})();
