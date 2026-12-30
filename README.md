# Smart Video Player Pro

A private study studio for video lectures. It plays your own course folders straight from your disk, lets you write on the paused video, keeps a notebook for every lecture, and helps you remember what you learned. It runs in the browser, on computers, tablets and phones.

**Open the app: [shalinchaudhary.me/smart-video-player-pro](https://shalinchaudhary.me/smart-video-player-pro/)**

![The player with the list of lectures](docs/player.webp)

- **No upload, no copy.** A course of 200 GB stays on your disk or SSD. The app only remembers where it is.
- **No account, no server.** Playlists, progress and notes stay in your browser.
- **Works offline.** Install it like a program and study without internet.

Built with React 19, TypeScript, Vite, WebCodecs, the Web Audio API, the File System Access API and IndexedDB.

## Contents

1. [Your lectures](#1-your-lectures)
2. [The player](#2-the-player)
3. [Smart Adaptive speed](#3-smart-adaptive-speed)
4. [Pause Studio: write on the video](#4-pause-studio-write-on-the-video)
5. [Notebook](#5-notebook)
6. [Remember and plan](#6-remember-and-plan)
7. [Phones, tablets and big screens](#7-phones-tablets-and-big-screens)
8. [Your data is safe](#8-your-data-is-safe)
9. [Keyboard](#9-keyboard)
10. [Privacy and limits](#10-privacy-and-limits)
11. [For developers](#11-for-developers)
12. [New in version 3](#12-new-in-version-3)
13. [Go back to version 2](#13-go-back-to-version-2)

## 1. Your lectures

- **Pick a whole folder.** The app opens it read-only and saves only a link to it. A video is read from the disk when you play it, and never stored in the browser.
- **Reconnect without losing anything.** After a restart, or when the SSD was unplugged, one click opens the folder again. A folder that moved or has a new name can be connected to the same playlist. Order, progress, notes and captions stay.
- **Captions come along.** `.srt` and `.vtt` files find their lecture by name or number, also for a whole playlist at once and in several languages.
- **Whole YouTube playlists.** Paste the link of a playlist, and the app adds all its videos with their titles. When the teacher uploads new ones, *Add* finds them. YouTube tells other apps only the first 200 videos of a playlist.
- **More sources.** Single files (`.mp4`, `.webm`, `.mkv`, `.mov`), single YouTube videos, and direct links to a video.
- **Honest storage numbers.** *My progress → Storage* shows what the browser really uses, separate from the size of your videos on the disk.

## 2. The player

- **The speed stays where you set it**, from 0.25× to 4×: after a jump, after a pause, in the next lecture and after a restart. The voice keeps its pitch.
- **Browser extensions for speed** can not take it over. If one of them still holds the video at another speed, the app tells you.
- **Hold for 2×.** Keep `Space` pressed, or a finger on the video. Let go, and your own speed is back.
- **Next and Auto-play** start the next lecture at once. Repeat one lecture, the whole playlist, or only a part between two points. That part can be saved as a clip.
- **Sound:** louder up to 300 %, five-band equalizer with presets for lectures, and the same sound in both ears for recordings that play on one side only.
- **Picture:** brightness, contrast, colour, warmth, zoom, rotate, mirror, and presets such as *Clear board* and *Dark slides*.
- **Captions** with several languages, five text sizes and a timing correction.
- **Wide view, fullscreen, a mini player** on the other pages, and the small window of the browser over other programs.
- **Study timer** with any number of minutes. At the end the video stops and a full screen reminds you to take a break.

The mouse wheel changes the volume on the right half of the picture and the brightness on the left half.

## 3. Smart Adaptive speed

Switch it on in the settings of the player, and the lecture sets its own pace:

| What happens in the lecture | Speed |
| --- | --- |
| The teacher writes on the board | 1.0× to 1.2× |
| He looks at the class and explains | 1.25× to 1.75× |
| Nobody in the picture, slides: fast talk | 1.0× |
| Nobody in the picture, slides: slow talk, silence | up to 1.8× |

How it works:

1. A background worker reads the **file ahead of the player**, so the speed is already right when the next word begins. Watching only the running video would always be too late for that.
2. **The sound:** it measures the loudness of the room and of the voice again every few seconds, and counts how dense the speech is. A fan, a quiet microphone or another teacher needs no setting.
3. **The picture:** every few seconds it looks at one small picture. Thin new lines that stay on the board are writing. A small face finder knows whether somebody looks to the front. Dark, green and white boards, slides and tablets work. Everything happens on your computer.
4. Both become one speed plan. It is saved, so the next time it is there at once.
5. The speed fades from one part to the next within one to two seconds. If you jump back, that part plays at 1.0× the second time.

YouTube does not give its sound and picture to other websites. There the app uses captions, if you have added them.

## 4. Pause Studio: write on the video

![Pause Studio with the drawing tools](docs/pause-studio.webp)

Pause in fullscreen, and the drawing tools come by themselves. No tool is chosen, so a click still plays on. On a phone, tap *Write on the video*.

- **Draw:** pencil, nine brushes (brush, two calligraphy pens, airbrush, oil, crayon, marker, natural pencil, watercolour), eraser, 24 shapes, colour picker, and a fill bucket that fills only the inside of a closed area. Size and opacity are sliders at the edge.
- **Select** takes exactly what is inside the box, even if it has to cut a line. Move it, resize it with eight handles, copy it, or change its colour.
- **Hold `Space` and pull** to get a copy of anything, as often as you like.
- **Text:** press `Tab` and type. `Enter` places the text, `Shift + Enter` starts a new line.
- **Keep it:** the camera collects whole pictures for the PDF of the lecture. The crop button cuts out a part, with your drawing on it, and puts it into the notebook (`S`).
- **Next to the video:** your notes, picture and sound, the timer, and a calculator that listens to the keyboard.

## 5. Notebook

![Notebook with the video in a small window](docs/notebook.webp)

- **Cut a part out of the video,** like with the snipping tool of a computer. Press `S` or the crop button, pull a box, and change it at its handles until it fits. *Capture* (or `Enter`) puts it into your notebook, and the video plays on. Nothing pops up: open the notebook whenever you like, and everything is there. It works in every view, in the Pause Studio and in the notebook itself.
- **It is a picture like any other:** move it, resize it, copy it, delete it, draw on it. New parts stand on the right, your notes have the left side. Press `S` twice for a box around the whole board, without the teacher and the title bar.
- **Every part knows its second.** Click its yellow time, and the video plays from exactly there. The time is in the PDF too.
- **Like paper.** Click anywhere and type: the cursor stands on the line. `Enter` goes to the next row. Lined, plain or squared paper, up to 100 pages for each lecture.
- **It grows.** Scroll on at the end, or type past it, and a new page is there.
- **All drawing tools** of the Pause Studio work here too, for hand and pen.
- **Pictures:** *Add image*, drop a file on the page, or paste a screenshot with `Ctrl + V`.
- **The lecture goes on** in a small window that you can move, enlarge or shrink to sound only. *Video* brings you back and plays on.
- **Save & PDF** makes a landscape PDF and stores the pages in the browser. Until then the pages are a draft in memory, which keeps the disk of small computers free. The app asks before you close it with unsaved pages.

## 6. Remember and plan

![Progress with study time, streak and charts](docs/progress.webp)

- **Notes:** press `B` while a lecture plays. The note keeps the second and a picture of the video.
- **Flashcards:** turn a note into a card with one click. Cards come back just before you would forget them (SM-2 method).
- **Study plan:** spread a whole playlist over your study days, by lectures a day or by a date on which you want to be finished. Lectures that you missed can be moved with one click.
- **My progress:** all playlists together or each one alone, from the day it was added. Study time, month and year calendar, time saved by speed, the parts you repeated most, badges.
- **Honest numbers:** a day counts for the streak from 50 minutes on. A finish date is shown only after 30 minutes of study in that playlist.

## 7. Phones, tablets and big screens

![Home, player, drawing and notebook on a phone](docs/phones.webp)

- **Phones:** large round buttons on the picture, everything else in one sheet. Two quick taps jump 10 seconds, a long press plays at 2×. In fullscreen, swipe up or down on the left for brightness and on the right for volume. Menus open from the bottom, where the thumb is.
- **Tablets with a pen:** pressure changes the line. After the pen was used, the hand on the screen only moves the page. Two fingers move and zoom without leaving dots.
- **Very wide and very sharp screens:** drawings are as sharp as the screen, and nothing is stretched or cut off.

| Browser | Your folder is remembered |
| --- | --- |
| Chrome, Edge and most other Chromium browsers on a computer | Yes |
| Brave | Only after you switch on *File System Access API* in `brave://flags` |
| Chrome on Android | Yes, in current versions |
| Firefox, Safari, all browsers on iPhone and iPad | No. Choose the files again after a new start. Progress and notes stay |

**Install it:** *Menu → Install app*, or search for "install" with `Ctrl + K`.

Four looks can be chosen: **Neobrutalism** (standard), **Obsidian**, **Alabaster** and **OLED**.

## 8. Your data is safe

- **Backup** in one file with a checksum. Before a restore you see what is inside, a safety copy is made, and the restore can be undone. A damaged file is refused.
- **Two tabs** cannot overwrite each other. Only one of them saves, and you choose which.
- **Undo** for removed lectures.
- **Notebook pages** are stored only when you press *Save & PDF*.
- **If the app ever stops with an error**, that screen can still save a backup.

## 9. Keyboard

These keys do nothing while you type or draw.

| Key | What it does |
| --- | --- |
| `Space`, `K` | Play or pause. Hold `Space` for 2× |
| `←` `→` and `J` `L` | 5 and 10 seconds back or forward |
| `,` `.` | One picture back or forward |
| `0` … `9` | Jump to 0 % … 90 % |
| `<` `>` | Slower or faster |
| `P` `N` | Previous or next lecture |
| `X` | Lecture finished, or not |
| `[` `]` `\` | Start and end of a part that repeats, and stop repeating |
| `↑` `↓`, with `Shift` | Volume, brightness |
| `M` `C` | Sound off, captions |
| `F` `T` `I` | Fullscreen, wide view, small window |
| `B` | Write a note at this second |
| `S` | Cut a part out of the picture for the notebook. `Enter`: capture it |
| `Shift + S` | Save the picture as a file |
| `D` | Technical details of the video |
| `Ctrl + K` | Search lectures, notes and commands |
| `Alt + 1` … `5` | Player, Home, Progress, Planner, Guide |
| `?` | The guide with all keys, also those for drawing |

## 10. Privacy and limits

- Videos, notes, playlists and progress stay on your device. There is no server, no tracking and no advertising.
- The app itself loads everything from its own address, also the fonts. Only YouTube videos and links that you add are loaded from their websites.
- A backup is a readable file. Keep it for yourself. Your PIN and profile photo are never in it.
- The PIN keeps curious people away. It does not encrypt your data.
- YouTube allows at most 2×, and some videos may not be shown on other websites.
- YouTube hides its picture from other apps. To cut something out of it, the browser asks once whether the app may see its own tab. Without that, the notebook gets the title picture with the time.
- A browser can play only the formats that it knows. Some `.mkv` files have sound or video that no browser can play.

## 11. For developers

Needs Node.js 20.12 or newer.

```bash
npm install
npm run dev            # http://localhost:5199
npm test               # unit tests
npm run test:browser   # tests in a real Chrome, with real lectures
npm run build          # types and production build
npm run preview        # look at the build
```

On Windows, a double-click on `start.bat` gets everything ready and opens the finished app at `http://localhost:5300`.

The browser tests use the Chrome of your computer. If it is not found, set `CHROME_PATH`. Set `SHOW_BROWSER=1` to watch them.

For a website in a subfolder, such as GitHub Pages:

```bash
VITE_BASE_PATH=/smart-video-player-pro/ npm run build
```

**Checks and deploy.** Every branch and every pull request is checked on GitHub: types, build, unit tests and browser tests (`.github/workflows/check.yml`). A push to `main` runs the same checks and updates the website only when all of them pass.

**Where things are:**

```text
src/
├── App.tsx              Pages, windows, and what connects them
├── app/                 Saving the library, local files, timer, messages
├── player/              The player
│   ├── VideoStage.tsx       Everything on and around the video
│   ├── speed/               SpeedController: the only code that sets a speed
│   ├── adaptive/            Smart Adaptive: reading ahead, planning, driving
│   ├── cut/                 Cutting a part out of the video for the notebook
│   └── studio/              Pause Studio
├── draw/                Drawing kit of Pause Studio and Notebook
├── notebook/            Notebook pages
├── components/          Home, progress, planner, flashcards, windows
├── lib/                 Storage, backup, folders, captions, PDF, statistics
├── styles/              One style sheet for each part, base.css for all
├── serviceWorker.js     Offline use. The build adds the list of files
└── __tests__/           Unit tests
e2e/                     Tests in a real Chrome
docs/                    Pictures of this page
```

Four ideas that keep it fast and reliable:

- **One owner for the speed.** Hold, Smart Adaptive and your own choice are three wishes to one `SpeedController`, in this order. Nothing else touches `playbackRate`.
- **The clock lives outside React.** Time, speed and drawings are small stores. A playing video does not render the page again.
- **Finished lines are never drawn again.** New ink goes on a small layer of its own, so a full page is as fast as an empty one.
- **Each screen is loaded when it is needed**, with its own styles.

The other `.md` files in this folder describe version 2.

## 12. New in version 3

- Playback speed, Next and Auto-play were rebuilt and are covered by tests in a real browser.
- Smart Adaptive looks and listens ahead in the file: slower while the teacher writes, faster when he looks at the class.
- Capture any part of the video for the notebook, with a time that leads back to that second.
- Whole YouTube playlists can be added at once.
- Phones have a player of their own, with large buttons on the picture.
- Phones and tablets are supported. Version 2 only showed a notice there.
- Pause Studio and Notebook share one new drawing kit with pen pressure, palm rejection and zoom.
- Flashcards are back. The planner can spread a whole playlist over your days.
- On a simulated slow laptop, playing a lecture keeps the processor 3 to 8 % busy instead of 30 to 40 %. The first load is about half the size.
- The website is updated only when all tests pass.

The clock, your library and your backups are the same as in version 2.

The face finder is [pico](https://github.com/nenadmarkus/pico) by Nenad Markuš (MIT license, see `public/licenses/pico.txt`).

## 13. Go back to version 2

Both versions read the same library, so you can switch in both directions and keep your progress. The last commit of version 2 is `9468f19`.

**Version 3 is still on its own branch `v3`.** The website still shows version 2, so there is nothing to undo there. To throw version 3 away:

```bash
git switch main
git branch -D v3               # on your computer
git push origin --delete v3    # on GitHub
```

Or on GitHub: *Branches → v3 → bin symbol*.

**Version 3 was merged with a pull request.** Open that pull request on GitHub, press **Revert**, and merge the new pull request. The website goes back to version 2 by itself.

**To try version 3 before you decide** (Windows, with Git and Node.js):

1. Press the Windows key, type `cmd` and press `Enter`.
2. Paste this line and press `Enter`. It makes a separate copy on your desktop.

   ```bat
   cd %USERPROFILE%\Desktop && git clone -b v3 https://github.com/Shalin-student/smart-video-player-pro video-player-v3 && video-player-v3\start.bat
   ```

3. The app opens at `http://localhost:5300`. Use Chrome or Edge. Next time, double-click `start.bat` in the folder `video-player-v3`. When you are done, you can delete that folder.

On `localhost` the app has a library of its own, separate from the website. To take yours with you, download a backup on the website (*See my progress → Download Backup*) and open it in version 3 (*See my progress → Restore a backup*). It works the same way back.

---

<sub>© 2026 · made with ❤️ and ☕ by Shalin</sub>
