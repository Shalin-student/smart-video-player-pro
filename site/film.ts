export { FILM } from '../src/app/film';

/** The second at which each part starts, its name, and every word that is said. */
export const MISSIONS: [at: number, name: string, words: string][] = [
  [0, 'Hello, little pilot', 'Hello, little pilot! I am your play button. This is Smart Video Player Pro. Today, you learn to fly it!'],
  [9, 'Get your lectures', 'Press Add playlist, and pick your folder. Done! Your videos stay on your computer.'],
  [
    17,
    'Whole YouTube playlist',
    'Do you learn on YouTube? Copy the link of the whole playlist, and paste it here. Look! All the videos come at once. In the best quality!',
  ],
  [
    27,
    'Play and jump',
    'The big button plays, and stops. This one goes ten seconds back. This one goes ten seconds forward. And here is the next lecture.',
  ],
  [
    37,
    'Speed',
    'Is Sir too slow? Make him fast. Too fast? Make him slow. Now hold the space bar. Whoosh! Two times faster! Let go, and your own speed is back.',
  ],
  [
    50,
    'Smart Adaptive',
    'This is the magic switch. When Sir writes, the video goes slow. When Sir looks at you, it goes faster. It changes softly, all by itself.',
  ],
  [
    63,
    'Cut the board',
    'Wow, what a board! Press S. Pull a box around the best part. Now press Capture! It waits in your notebook. Press the yellow time, and the video flies back to that second.',
  ],
  [
    77,
    'Your notebook',
    'In your notebook, you can type. You can draw. You can add pictures. The video plays on, in a small window. Press Save and PDF, to keep your pages.',
  ],
  [
    89,
    'Draw on the video',
    'In full screen, just pause. Now the video is your paper! Draw lines, circles, and arrows. Write words. Hold space and pull, to make a copy.',
  ],
  [
    102,
    'Watch together',
    'Your friend lives far away? Open a room, and send the code. Now press Play. It plays for both of you, at the same second! Pause, and draw. Your friend sees the line grow.',
  ],
  [115, 'Never forget', 'Press B, and write a small note. Turn it into a card. The card comes back, just before you forget it.'],
  [125, 'Captions', 'Captions show you every word. Make them small, or make them big. Do they come too late? Just move them.'],
  [
    133,
    'Picture and sound',
    'Is the board too dark? Press Clear board. Is Sir too quiet? Make him louder. Up to three times! You can zoom, turn, and flip the picture, too.',
  ],
  [145, 'Again and again', 'Was that part hard? Mark the start. Mark the end. Now it plays again, and again, and again.'],
  [153, 'Study timer', 'Set the study timer. When the time is over, the video stops. Drink some water, and rest your eyes.'],
  [
    162,
    'More switches',
    'Auto-play starts the next lecture for you. Ambient glow puts soft light around the video. Full screen. Wide screen. Or a tiny window, that comes with you.',
  ],
  [174, 'Monk Mode', 'Switch on Monk Mode. Shh! No lists, no messages. Only you and Sir. Stay until the end, and your points count double.'],
  [
    185,
    'Plan and progress',
    'The planner tells you what to learn each day. And this is your flight log: your time, your days, and your fire. Study fifty minutes a day, and the fire grows.',
  ],
  [
    197,
    'Your universe',
    'Every lecture is a star. Finish it, and it shines! This is Taara. She runs to your next lecture. Click a star, and fly there.',
  ],
  [
    207,
    'The way of a student',
    'And now, the game! Every lecture that you really watch, moves you on. From Jigyasu, the curious one, up to GOD. It is a long road, little pilot!',
  ],
  [
    219,
    'Quests and the boss',
    'Every day, you get three quests. Finish them, and open the box! Every week, a monster comes. Every minute of study hits him.',
  ],
  [
    230,
    'Spend and show',
    'Buy new colours with your points. Send your code to a friend. Who studies more? And make a card of your week, to show everybody.',
  ],
  [241, 'On the phone', 'On a phone, your fingers are the pilot. Tap two times, to jump. Hold, to go fast. Slide up, for more light, or more sound.'],
  [252, 'Paint your jet', 'Yellow, dark, white, or black. You choose! Write your name. Set your goal for the day. And lock it with a secret PIN.'],
  [
    263,
    'Safe and ready',
    'Lost something? Press Ctrl and K, and search. Save a backup, so nothing gets lost. And it all flies without internet, too.',
  ],
  [
    273,
    'Mission complete',
    "Mission complete! Now you know every button. This app is made by Shalin, a student like you. Come on, little pilot. Let's fly!",
  ],
];

/**
 * A click on a time goes to that second of the film. Without this script, the link opens the film itself at the same second.
 * The error: the same as `playLight` in the app.
 */
export const FILM_SCRIPT = `(() => {
  const film = document.querySelector('.g-film video');
  const go = (second) => {
    film.currentTime = second;
    film.play().catch(() => {});
    film.scrollIntoView({ block: 'center' });
  };
  const light = film.querySelector('source:last-of-type').src;
  film.addEventListener('error', () => {
    if (film.currentSrc === light) return;
    const { currentTime } = film;
    film.src = light;
    go(currentTime);
  });
  addEventListener('click', (event) => {
    const link = event.target.closest('[data-at]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    history.replaceState(null, '', '#t=' + link.dataset.at);
    go(Number(link.dataset.at));
  });
  const start = /[?&#]t=(\\d+)/.exec(location.search + location.hash);
  if (start) go(Number(start[1]));
})();`;
