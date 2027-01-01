// A browser sends six requests at a time and the rest wait. A page asks for about thirty as it opens, so what it is looked at for goes first:
// the candles of a chart and the state of the market. Order books, news and the past take their turn after them.
const FIRST = /^\/api\/(candles|ind|state|coins)\b/,
  send = window.fetch.bind(window);
/** The 15-minute line of the day is small and beside the chart: it can wait. */
export const isFirst = (url) => FIRST.test(url) && !/[?&]tf=15m&limit=120\b/.test(url);
window.fetch = (url, o) =>
  typeof url === 'string' && url.startsWith('/api/') && !o?.method && !o?.priority && !isFirst(url)
    ? send(url, { ...o, priority: 'low' })
    : send(url, o);
