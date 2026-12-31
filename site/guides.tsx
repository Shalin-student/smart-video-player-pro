import React from 'react';
import { SHORTCUTS } from '../src/player/shortcutList';
import { clock } from './chapters';
import { FILM, MISSIONS } from './film';
import { Shot } from './parts';
import { HourStrip } from './scenes';

/** A page of its own for one question that students really have. */
export interface GuidePage {
  path: string;
  /** In lists of links. */
  name: string;
  title: string;
  description: string;
  colour: 'yellow' | 'mint' | 'pink' | 'lavender' | 'orange';
  h1: string;
  lead: string;
  body: (links: { base: string; files: string }) => React.ReactNode;
  questions: [question: string, answer: string][];
  /** For "how to" pages: the steps, also for search engines. */
  steps?: [name: string, text: string][];
  /** The page with the film. */
  hasFilm?: boolean;
}

const Steps: React.FC<{ steps: [string, string][] }> = ({ steps }) => (
  <ol className="g-steps">
    {steps.map(([name, text]) => (
      <li key={name}>
        <h3>{name}</h3>
        <p>{text}</p>
      </li>
    ))}
  </ol>
);
const Table: React.FC<{ head: string[]; rows: React.ReactNode[][] }> = ({ head, rows }) => (
  <div className="g-table" tabIndex={0} role="group">
    <table>
      <thead>
        <tr>
          {head.map((cell) => (
            <th key={cell} scope="col">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, k) =>
              k === 0 ? (
                <th key={k} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={k} data-head={head[k]}>
                  {cell}
                </td>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const START: [string, string][] = [
  ['Open the app', 'It runs in the browser. Chrome and Edge are the best choice on a computer, because they can remember your folder.'],
  ['Press Add playlist', 'Choose Pick folder for a whole course on your disk, Pick files for a few lectures, or paste a YouTube link.'],
  ['Click a lecture', 'It plays from your disk. The app remembers the second where you stop, in every lecture.'],
  ['Pause and write', 'Go to fullscreen and pause: the drawing tools come by themselves. Press S to cut a part of the board into your notebook.'],
  ['Come back tomorrow', 'Press Resume on the first page. Your place, your notes and your plan are there, also without internet.'],
];
const YOUTUBE: [string, string][] = [
  ['Copy the link of the playlist', 'On YouTube, open the playlist and copy its address. There is “list=” in it.'],
  ['Press Add playlist, then paste', 'The app shows the name of the playlist and how many videos it has.'],
  ['Choose what to add', 'All videos, or only some of them. They keep the order of the teacher.'],
  ['Study', 'Every lecture keeps its own place. The next one starts by itself, and nothing else asks for your attention.'],
  ['New videos next month?', 'Paste the same link again. The app finds only what is new and puts it at the end.'],
];
const OFFLINE: [string, string][] = [
  ['Open the app once with internet', 'It saves itself in your browser. That takes a few megabytes.'],
  ['Pick the folder with your lectures', 'A folder on the disk, on an SSD or on a USB stick. The videos stay where they are.'],
  ['Switch the internet off', 'The app starts, the lectures play, and drawing, notes, flashcards and progress work as always.'],
  [
    'After a restart, connect the folder with one click',
    'Browsers ask once more before a page may read a folder again. Your progress was never gone.',
  ],
];

const TOGETHER: [string, string][] = [
  ['Everybody gets the same video', 'A file that each of you has on your own device, a YouTube video, or a direct link to a video.'],
  ['One of you opens a room', 'Open the lecture, press the button with the two people in the player, write your name, and press Open a room.'],
  ['Send the code', 'Eight letters and numbers, or a link with the code in it. Your friends open the link and press Come in.'],
  ['Press Play', 'The lecture opens on every device and plays at the same second. So do Pause, jumps, the speed and the next lecture.'],
  ['Pause and draw', 'Go to fullscreen and draw on the picture. The others see the line while it grows, with your name at its end.'],
];

export const GUIDES: GuidePage[] = [
  {
    path: 'guide/',
    colour: 'yellow',
    name: 'Guide and keys',
    title: 'Guide: first steps and all keyboard shortcuts | Smart Video Player Pro',
    description:
      'How to start with Smart Video Player Pro in five steps, what every part is for, and a table with all keyboard shortcuts for the player, drawing and notebook.',
    h1: 'Your first lecture in five steps',
    lead: 'You need no account and no installation. Take a course that you already have, and start with this page open next to it.',
    steps: START,
    questions: [
      [
        'Which browser should I use?',
        'Chrome or Edge on a computer, and Chrome on Android. They can remember your folder. In Firefox and Safari everything works too, but you choose the files again after a new start.',
      ],
      [
        'How do I install it?',
        'Open the menu and press Install app. It then has its own window and its own icon. You can remove it like every other app.',
      ],
      [
        'Can I lose my notes?',
        'They are stored in your browser. If you delete the data of all websites, they are gone too. So save a backup from time to time: Menu, then My progress, then Save a backup.',
      ],
    ],
    body: ({ base, files }) => (
      <>
        <Steps steps={START} />
        <Shot files={files} name="player" alt="The player with a list of nine lectures and a teacher at the board" />
        <h2>What every part is for</h2>
        <Table
          head={['Part', 'What it does for you']}
          rows={[
            [
              'Player',
              <>
                Plays files, YouTube and links from 0.25× to 4×. With <a href={`${base}smart-speed/`}>smart speed</a>, the lecture sets its own pace.
              </>,
            ],
            [
              'Pause Studio',
              <>
                Lets you <a href={`${base}draw-on-video/`}>write on the paused video</a>, and collects pages for a PDF.
              </>,
            ],
            ['Notebook', 'Lined pages for every lecture, with cut out pictures that know their second.'],
            ['Planner', 'Spreads a playlist over your days, by lectures a day or until the date of your exam.'],
            ['Flashcards', 'Repeat what you wrote down, just before you would forget it.'],
            ['Progress', 'Study time, streak, finished lectures, and the time that you saved.'],
            ['Rank', '21 Indian ranks, three quests a day and a boss every week. Points come only from lectures that you really watch.'],
            ['Universe', 'Your whole library as a sky. Finished lectures shine.'],
          ]}
        />
        <h2 id="keys">All keys</h2>
        <p>They do nothing while you type. In the app you see the same list with the question mark key.</p>
        {SHORTCUTS.map((group) => (
          <React.Fragment key={group.title}>
            <h3>{group.title}</h3>
            <Table
              head={['Key', 'What it does']}
              rows={group.items.map(({ keys, does }) => [
                <>
                  {keys.map((key, i) => (
                    <React.Fragment key={i}>
                      {i > 0 && ' '}
                      {key === '…' ? '…' : <kbd>{key}</kbd>}
                    </React.Fragment>
                  ))}
                </>,
                does,
              ])}
            />
          </React.Fragment>
        ))}
      </>
    ),
  },
  {
    path: 'film/',
    colour: 'orange',
    name: 'Watch the film',
    title: 'Film: every button in five minutes | Smart Video Player Pro',
    description:
      'A five minute film for beginners of every age: a small jet and Taara show every button of Smart Video Player Pro, in the real app, with all words to read.',
    h1: 'Every button in five minutes',
    lead: 'You are the pilot. A play button with wings and little Taara fly with you through the whole app, in 24 short missions. Turn the sound on.',
    hasFilm: true,
    questions: [
      [
        'Is this the real app?',
        'Yes. Every picture inside of the window was taken from the app itself while it was used. Only the clouds, the jet and the big words are drawn around it.',
      ],
      ['Do I have to watch it?', 'No. You can start with your first lecture right away. The film is there when you wonder what a button does.'],
      ['May I show it to my class or my friends?', 'Yes, please. Send them the address of this page. The film is free, like the app.'],
    ],
    body: ({ files }) => (
      <>
        <figure className="g-film">
          <video
            controls
            playsInline
            preload="none"
            width="1280"
            height="720"
            poster={`${files}pictures/${FILM.picture}.webp`}
            aria-label="The film: every button in five minutes"
          >
            {FILM.sources.map((source) => (
              <source key={source.src} {...source} src={files + source.src} />
            ))}
          </video>
        </figure>
        <p>
          Your browser does not show the film? <a href={files + FILM.file}>Open the film itself</a>.
        </p>
        <h2 id="missions">All missions</h2>
        <p>Press a time, and the film flies there. Below each name you can read every word.</p>
        <ol className="g-missions">
          {MISSIONS.map(([at, name, words]) => (
            <li key={at}>
              <a href={`${files}${FILM.file}#t=${at}`} data-at={at} aria-label={`${name}: play from ${clock(at)}`}>
                {clock(at)}
              </a>
              <h3>{name}</h3>
              <p>{words}</p>
            </li>
          ))}
        </ol>
        <h2 id="made">What is real, and what is not</h2>
        <p>
          The lectures are drawn, so that no real teacher has to appear. The YouTube playlist in mission 2 is made up, for the same reason. The room
          in mission 9 is a real one, with two browsers in it. The music was written for this film, and the voice comes from a computer.
        </p>
      </>
    ),
  },
  {
    path: 'smart-speed/',
    colour: 'mint',
    name: 'Smart speed',
    title: 'Watch lectures faster without missing anything: smart playback speed',
    description:
      'A fixed 1.5× is too fast while the teacher writes and too slow in silence. How automatic lecture speed works, what it saves, and how to set it up for free.',
    h1: 'Faster through a lecture, without missing a word',
    lead: 'You choose 1.5×, and then you press back ten times. The reason is simple: a lecture has no constant speed, so the player should not have one either.',
    questions: [
      [
        'Does it work with YouTube videos?',
        'YouTube does not let other websites hear or see its videos. If you add captions to the video, the app uses them to find fast and slow parts. Otherwise you choose the speed yourself, up to 2×.',
      ],
      ['Does the teacher sound like a mouse?', 'No. The pitch of the voice stays the same at every speed.'],
      ['Does it cut out the silence?', 'No, it plays silence faster. Nothing is skipped, so you never lose a line that he writes without a word.'],
      ['Is my lecture sent anywhere to be analysed?', 'No. Your own computer reads the file. It works without internet too.'],
    ],
    body: ({ base }) => (
      <>
        <h2>Why one speed is always wrong</h2>
        <p>
          While the teacher writes a formula, you read, copy and think. That needs time. When he turns round and explains, the words come slower than
          you can think. And when he cleans the board or looks for a page, nothing happens at all. One number cannot fit all three.
        </p>
        <h2>What Smart Adaptive does</h2>
        <Table
          head={['What happens in the lecture', 'Speed']}
          rows={[
            ['The teacher writes on the board', '1.0× to 1.2×'],
            ['He looks at the class and explains', '1.25× to 1.75×'],
            ['Slides without a teacher, fast talk', '1.0×'],
            ['Slides without a teacher, slow talk', 'up to 1.6×'],
            ['Nobody speaks', 'up to 1.8×'],
          ]}
        />
        <p>
          The app reads the file a little ahead of you. It measures the loudness of the room and of the voice again every few seconds, so a fan or a
          cheap microphone needs no setting. In the picture it looks for thin new lines that stay on the board, and for a face that looks to the
          front. From this it makes one plan, and the speed fades softly from one part to the next.
        </p>
        <h2>Switch it on</h2>
        <ol>
          <li>Open a lecture from your disk and press play.</li>
          <li>Press the gear, where the speeds are, and switch on Smart Adaptive.</li>
          <li>Go on watching. The app looks ahead while the lecture plays, and it saves the plan for the next time.</li>
        </ol>
        <p>If you jump back to hear something again, that part plays at 1.0×. You wanted to understand it, after all.</p>
        <h2>When you want to decide yourself</h2>
        <ul>
          <li>Set any speed from 0.25× to 4×. It stays there in the next lecture and after a restart.</li>
          <li>Hold Space, or keep a finger on the video, for 2×. Let go, and your own speed is back.</li>
          <li>
            Use <kbd>&lt;</kbd> and <kbd>&gt;</kbd> for slower and faster. <a href={`${base}guide/#keys`}>All keys</a>
          </li>
        </ul>
        <h2>What it saves</h2>
        <figure className="g-hour">
          <HourStrip />
          <figcaption>One hour: purple is writing, green is explaining, orange is silence. The yellow line is the speed.</figcaption>
        </figure>
        <p>
          That depends on your teacher. Take an hour like this one, with 22 minutes of writing, 26 of explaining and 12 of silence. At 1.1×, 1.5× and
          1.8×, it is over after 44 minutes. For a course of 100 such hours, that is more than 26 hours for practice questions. The page My progress
          shows how much time you have really saved.
        </p>
      </>
    ),
  },
  {
    path: 'draw-on-video/',
    colour: 'pink',
    name: 'Draw on a video',
    title: 'Draw and take notes on a video lecture, with time stamps and PDF',
    description:
      'Write on a paused video, cut the board into a notebook and jump back to the exact second. A free way to take notes from lectures in the browser, also with a pen.',
    h1: 'Notes that know where they come from',
    lead: 'A photo of the board in your gallery is lost after a week. A note that brings you back to the second in which your teacher explained it is not.',
    questions: [
      [
        'Can I draw on a YouTube video?',
        'Yes, you can pause it and draw on it. To save the picture of a YouTube video, the browser asks once whether the app may see its own tab. Without that, the notebook gets the title picture with the time.',
      ],
      ['Does my stylus work?', 'Yes. Pressure changes the line, and after you have used the pen, your hand on the screen draws nothing.'],
      ['Where are the drawings saved?', 'In your browser, together with the lecture. You can also download them as a PDF.'],
    ],
    body: ({ files }) => (
      <>
        <h2>Write on the paused video</h2>
        <p>
          Go to fullscreen and pause. The tools come by themselves: pencil, brushes, highlighter, eraser, 24 shapes, arrows and text. Mark the step
          that you always forget, write the rule next to it, and press the green tick. The picture is now a page in the PDF of this lecture, and the
          video plays on.
        </p>
        <Shot files={files} name="studio" alt="A circle, an arrow and the words 8 parts are 64 on a paused lecture" />
        <h2>Cut the board into your notebook</h2>
        <ol>
          <li>
            Press <kbd>S</kbd> while the lecture plays, or the crop button.
          </li>
          <li>Pull a box around the part that you need. Change it at its corners until it fits.</li>
          <li>
            Press Capture or <kbd>Enter</kbd>. The lecture plays on, and nothing pops up.
          </li>
        </ol>
        <p>
          Later you open the notebook, and everything is there. The pieces are pictures like any other: move them, make them larger, draw on them.
          Under each one stands a yellow time. Click it, and the video plays from exactly that second.
        </p>
        <Shot files={files} name="notebook" alt="Typed lines next to a piece of the board with the time 1:01, and the lecture in a small window" />
        <h2>Write your own words</h2>
        <p>
          The notebook is made like paper. Click anywhere and type, or write by hand. Lined, plain or dotted paper, up to 100 pages. Meanwhile the
          lecture goes on in a small window in the corner. At the end you press Save &amp; PDF and have something to print, or to send to a friend.
        </p>
        <h2>Three habits that help</h2>
        <ul>
          <li>Cut out only what you could not write down in one line yourself.</li>
          <li>Put your own sentence next to every picture. The picture is what he knows, the sentence is what you know.</li>
          <li>Turn one note of every lecture into a flashcard. The app shows it again just before you would forget it.</li>
        </ul>
      </>
    ),
  },
  {
    path: 'youtube-playlist/',
    colour: 'lavender',
    name: 'YouTube playlists',
    title: 'Study a YouTube playlist without distractions and track your progress',
    description:
      'Turn a YouTube playlist into a course: no recommendations, no comments, your place in every video, notes, a study plan and progress. Free, in your browser.',
    h1: 'Turn a YouTube playlist into a real course',
    lead: 'Some of the best teachers are on YouTube. So is everything else. Here you get the first without the second.',
    steps: YOUTUBE,
    questions: [
      [
        'How long may the playlist be?',
        'YouTube tells other apps only the first 200 videos of a playlist. For longer ones, add the rest as single links.',
      ],
      ['Do I need a YouTube account?', 'No. The playlist only has to be public or unlisted.'],
      [
        'Can I watch the videos offline?',
        'No. YouTube videos are played by YouTube, so they need internet. Lectures that you have as files work offline.',
      ],
      [
        'Why does a video say that it cannot be played here?',
        'Its owner does not allow it on other websites. There is a button that opens it on YouTube.',
      ],
    ],
    body: ({ base }) => (
      <>
        <Steps steps={YOUTUBE} />
        <h2>What you have now that YouTube does not give you</h2>
        <Table
          head={['', 'On YouTube alone', 'Here']}
          rows={[
            ['After the video', 'Whatever keeps you watching', 'The next lecture of your teacher'],
            ['Next to the video', 'Recommendations and comments', 'Your list, with what is finished'],
            ['Notes', 'In another app, or on paper', 'Notes and drawings with their second'],
            ['A plan', 'In your head', 'So many lectures a day until your exam'],
            ['Progress', 'A red line under each video', 'Hours, streak, finish date and rank'],
          ]}
        />
        <h2>Make a plan before you start</h2>
        <p>
          A playlist with 120 videos looks endless, and it is easy to stop at number 14. Open the planner, choose the playlist, and tell it the date
          on which you want to be finished. It spreads the lectures over your study days. If you miss a day, one click moves everything.
        </p>
        <h2>Small things that make a difference</h2>
        <ul>
          <li>Choose captions with C, and the speed with the keys for slower and faster. YouTube allows up to 2×.</li>
          <li>Press B for a note. It keeps the second, so you find the place again.</li>
          <li>Monk Mode takes away even the list. Only the lecture is left, and the points count twice.</li>
        </ul>
        <p>
          <a href={`${base}draw-on-video/`}>How to draw on the video and take notes</a>
        </p>
      </>
    ),
  },
  {
    path: 'watch-together/',
    colour: 'yellow',
    name: 'Watch together',
    title: 'Watch a video together in sync with friends, without uploading it',
    description:
      'Free watch party for study groups: each friend plays their own copy of the file, or YouTube, at the same second. With drawing on the picture and chat.',
    h1: 'One lecture, many desks, the same second',
    lead: 'Sharing your screen in a call makes the board blurry, and only one of you can stop the video. Here everybody plays their own copy, and one button works for all.',
    steps: TOGETHER,
    questions: [
      [
        'Is my video sent over the internet?',
        'No. Every device plays its own copy. Only small messages travel: play, pause, the second, your drawings and the chat. That is about as much data as a chat needs.',
      ],
      [
        'What if my friend has the file under another name?',
        'The app finds it by its size and its length too. If it does not find it, your friend chooses the file once. When the two videos are not equally long, the app says so, and you can watch anyway.',
      ],
      [
        'Who can press Pause?',
        'At first only the person who opened the room. With one click, everybody can. And each of you can always pause just your own video: Play brings you back to the others.',
      ],
      ['How many people can come?', 'Eight in one room.'],
      [
        'Do we need an account?',
        'No. A free public helper brings your devices together, and it only sees scrambled text. After that, the devices talk to each other directly, as in a video call. So give the code only to people you know.',
      ],
      [
        'What if the code does not work?',
        'The network of a school or an office can block it. Then use “Invite with a text”: you send your friend a longer text, for example in WhatsApp, and paste the answer. That way needs no helper at all.',
      ],
    ],
    body: ({ base }) => (
      <>
        <Steps steps={TOGETHER} />
        <h2>Why not just share the screen?</h2>
        <Table
          head={['', 'Sharing the screen', 'A room here']}
          rows={[
            ['Picture', 'Sent as a video, so small writing gets blurry', 'Your own file, in full quality'],
            ['Data', 'As much as a video call', 'About as much as a chat'],
            ['Pause', 'Ask the one who shares', 'One click, if the host allows it'],
            ['A question', '“The line in the middle, no, further up!”', 'Draw a ring around it'],
            ['Notes', 'A photo of the screen', 'The drawing goes into the PDF of everybody'],
          ]}
        />
        <h2>How exact is it?</h2>
        <p>
          Every guest measures how long a message needs to the host, and knows the exact second of the lecture from that. If a video is a little late,
          it runs a tiny bit faster until it is there. You do not hear that. In the room you see a scale, like the one for tuning a guitar, with
          everybody on it.
        </p>
        <h2>Three ways to use it</h2>
        <ul>
          <li>
            <b>Doubt hour.</b> One of you has understood it. Pause at every difficult step, and let the others draw what they think comes next.
          </li>
          <li>
            <b>Study date.</b> Agree on one lecture every evening at the same time. It is harder to skip it when somebody is waiting.
          </li>
          <li>
            <b>Test each other.</b> Pause before the solution. Everybody writes the answer on the board, and then you press Play.
          </li>
        </ul>
        <p>
          <a href={`${base}draw-on-video/`}>What you can draw, and where it is saved</a>
        </p>
      </>
    ),
  },
  {
    path: 'offline-lectures/',
    colour: 'orange',
    name: 'Offline lectures',
    title: 'Play downloaded lectures offline: free player that remembers everything',
    description:
      'A video player for course folders on your disk, SSD or USB stick. It remembers your place, notes and progress in every lecture and works without internet.',
    h1: 'A course on your disk, and no internet needed',
    lead: 'Downloaded lectures are cheap, fast and always there. What they lack is somebody who remembers where you stopped. That is what this player is for.',
    steps: OFFLINE,
    questions: [
      [
        'Are my videos copied into the browser?',
        'No. The app opens your folder for reading only and saves where it is. A course of 200 GB takes no extra space.',
      ],
      [
        'Which formats work?',
        'MP4, WebM and MOV work almost always. MKV depends on the sound and picture inside. If a file does not play, the app tells you how to convert it.',
      ],
      [
        'What happens when I move the folder?',
        'Connect the new place to the same playlist. The lectures are found again by name and length, and progress, notes and captions stay.',
      ],
      [
        'Can I use my phone?',
        'Yes. Choose the files on the phone. Chrome on Android can remember a folder. On an iPhone you choose the files again after a new start.',
      ],
    ],
    body: ({ files }) => (
      <>
        <Steps steps={OFFLINE} />
        <h2>What a normal video player forgets</h2>
        <ul>
          <li>
            <b>Your place in every lecture.</b> Not only in the last one, but in all 214.
          </li>
          <li>
            <b>What is finished.</b> You see at once where to go on, and how much is left until the exam.
          </li>
          <li>
            <b>Your speed.</b> It stays where you set it, in the next lecture and tomorrow.
          </li>
          <li>
            <b>Your notes.</b> They stand at the second to which they belong.
          </li>
        </ul>
        <Shot files={files} name="progress" alt="Study time, finished lectures, streak and a chart of the last 14 days" />
        <h2>Order in the folder helps</h2>
        <p>
          Names that begin with a number, such as “01 Ratio.mp4” and “02 Percentage.mp4”, are sorted as you expect. Captions with the same name, for
          example “01 Ratio.srt”, find their lecture by themselves. Folders inside the folder become chapters in the list, each with its own count of
          finished lectures.
        </p>
        <h2>Bad recording?</h2>
        <p>
          Make a quiet teacher up to three times louder, put the sound of one side into both ears, and make a grey board clear with contrast. All of
          this changes only what you see and hear, never the file.
        </p>
        <h2>Keep a copy of your progress</h2>
        <p>
          Your progress is stored in the browser of this device. Save a backup from time to time. It is one file, and it is also the way to a new
          computer.
        </p>
      </>
    ),
  },
];
