import { isApp } from '../phone/bridge';

export const WEBSITE = 'https://shalinchaudhary.me/smart-video-player-pro/';

/** What a friend has to open. The Android app has no address that works for others, so its links go to the website. */
export const addressForFriends = () => (isApp ? WEBSITE : window.location.origin + window.location.pathname);
