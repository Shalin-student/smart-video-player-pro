/**
 * Safari, and every browser on an iPhone or iPad. Whenever the speed changes there, the video stands still for a moment
 * (measured on a Mac: 0.1 to 0.6 seconds), and with ten small changes per second it does not get on at all.
 * So there are only a few changes there, and each one goes all the way.
 */
export const isApple = typeof navigator !== 'undefined' && /apple/i.test(navigator.vendor);
