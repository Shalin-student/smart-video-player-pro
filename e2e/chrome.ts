import type { LaunchOptions } from 'playwright-core';

/** The Chrome of this computer. SHOW_BROWSER=1 shows its window. */
export const CHROME: LaunchOptions = {
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: !process.env.SHOW_BROWSER,
  args: [
    '--no-sandbox',
    '--mute-audio',
    // Says yes when the app asks to see its own tab
    '--auto-accept-this-tab-capture',
    // Two browsers on one computer find each other without a network
    '--disable-features=WebRtcHideLocalIpsWithMdns',
  ],
};
