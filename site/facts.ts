/** What the public pages say about the app. The same words go into the text, into the head and into the data for search engines. */
export const SITE = 'https://shalinchaudhary.me/smart-video-player-pro/';
export const CODE = 'https://github.com/Shalin-student/smart-video-player-pro';
export const NAME = 'Smart Video Player Pro';
export const AUTHOR = 'Shalin Chaudhary';
/** The day on which the texts were changed the last time. */
export const CHANGED = '2026-12-31';
export const TITLE = 'Smart Video Player Pro: free study player for video lectures';
export const DESCRIPTION =
  'Study with your own video lectures and YouTube playlists: smart speed, drawing on the video, notes with time stamps, flashcards. Free, private, works offline.';

export const QUESTIONS: [question: string, answer: string][] = [
  ['Is Smart Video Player Pro really free?', 'Yes. There is no paid version, no advertising, no trial and no account. You open the page and study.'],
  [
    'Where are my videos and notes?',
    'On your own device. The app reads a video from your disk when you play it, and keeps your playlists, notes and progress in your browser. Nothing is uploaded, because there is no server that could receive it.',
  ],
  [
    'Does it work without internet?',
    'Yes. Open it once with internet, and from then on the whole app starts offline, together with the lectures on your disk. You can also install it like a program. Only YouTube videos and web links need a connection.',
  ],
  [
    'Which videos can I play?',
    'Files such as MP4, WebM, MOV and MKV, single YouTube videos, whole YouTube playlists, and direct links to a video. Your browser must know the format, so a few MKV files have sound or pictures that it cannot play.',
  ],
  [
    'How does the smart speed know what the teacher is doing?',
    'It reads the file a little ahead of the player. It measures how dense the speech is, and looks for new lines on the board and for a face that looks at the class. From this it makes a plan: about 1× while he writes, faster while he explains, up to 1.8× in silence. All of this happens on your computer.',
  ],
  [
    'Does it work on a phone or a tablet?',
    'Yes. Phones have a player of their own with large buttons, and on tablets you can write on the video with a pen. On Android the app can remember your folder. On an iPhone or iPad you choose the files again after a new start, and your progress stays.',
  ],
  [
    'Can I watch a lecture together with friends?',
    'Yes. Open a room and send the code to up to seven friends. Each of you needs the same video: as a file, from YouTube or from a link. Play, pause and jumps happen everywhere at the same second, and everybody can draw on the paused picture. The video itself is never sent.',
  ],
  [
    'Can I use it for SSC, UPSC, Banking, Railway, JEE, NEET or college?',
    'Yes. It plays any course that you have as files or as a YouTube playlist, in any language. The study plan spreads the lectures over the days until your exam, and the flashcards come back just before you would forget them.',
  ],
  [
    'How do I take my progress to another computer?',
    'Save a backup, which is one small file, and open it on the other computer. It holds your playlists, progress, notes, flashcards and your rank. Then choose the folder with the videos there, and everything is connected again.',
  ],
];

/** For search engines, in their own language. */
export const FEATURES = [
  'Plays whole course folders from your own disk, without uploading or copying',
  'Smart Adaptive speed: slower while the teacher writes, faster in silence',
  'Playback speed from 0.25x to 4x with natural voice',
  'Drawing, shapes and text on the paused video',
  'Notebook with clickable time stamps and PDF export',
  'YouTube playlists without comments and recommendations',
  'Watch together: friends play the same lecture at the same second and draw on it',
  'Flashcards with spaced repetition',
  'Study planner, progress, streaks and study timer',
  'Captions in several languages',
  'Works offline and can be installed',
];

export const person = { '@type': 'Person', name: AUTHOR, url: 'https://shalinchaudhary.me/' };
export const appData = (pictures: string[]) => ({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE}#site`, url: SITE, name: NAME, description: DESCRIPTION, inLanguage: 'en', author: person },
    {
      '@type': 'WebApplication',
      '@id': `${SITE}#app`,
      name: NAME,
      url: SITE,
      description: DESCRIPTION,
      image: `${SITE}pictures/share.jpg`,
      screenshot: pictures.map((name) => `${SITE}pictures/${name}`),
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Windows, macOS, Linux, ChromeOS, Android, iOS',
      browserRequirements: 'Requires a current browser with JavaScript',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      featureList: FEATURES,
      audience: { '@type': 'EducationalAudience', educationalRole: 'student' },
      author: person,
      inLanguage: 'en',
    },
    {
      '@type': 'FAQPage',
      '@id': `${SITE}#questions`,
      mainEntity: QUESTIONS.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })),
    },
  ],
});
