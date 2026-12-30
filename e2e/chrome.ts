import type { LaunchOptions } from 'playwright-core';

/** The Chrome of this computer. SHOW_BROWSER=1 shows its window. */
export const CHROME: LaunchOptions = {
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: !process.env.SHOW_BROWSER,
  // The last one says yes when the app asks to see its own tab
  args: ['--no-sandbox', '--mute-audio', '--auto-accept-this-tab-capture'],
};
