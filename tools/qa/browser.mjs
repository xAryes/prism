// The browser of the page checks: the installed Chrome, or Safari's engine with ENGINE=webkit in front of any of them (nothing is ever shown on screen).
//   once:                      npm install
//   once, for Safari's engine: npx playwright-core install webkit
import pw from 'playwright-core';
export const engine = process.env.ENGINE || 'chrome';
export const launch = () => (engine === 'chrome' ? pw.chromium.launch({ channel: 'chrome' }) : pw[engine].launch());
