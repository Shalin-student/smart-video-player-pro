export interface Shortcut {
  /** As it is shown in the guide. */
  keys: string[];
  does: string;
  /** Keys of the player. A test presses them and looks whether something happens. */
  press?: string[];
}

export const SHORTCUTS: { title: string; items: Shortcut[] }[] = [
  {
    title: 'While you watch',
    items: [
      { keys: ['Space'], does: 'Play or pause. Hold it: 2× speed' },
      { keys: ['K'], does: 'Play or pause', press: ['k'] },
      { keys: ['←', '→'], does: '5 seconds back or forward', press: ['ArrowLeft', 'ArrowRight'] },
      { keys: ['J', 'L'], does: '10 seconds back or forward', press: ['j', 'l'] },
      { keys: [',', '.'], does: 'One picture back or forward', press: [',', '.'] },
      { keys: ['0', '…', '9'], does: 'Jump to 0% … 90%', press: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] },
      { keys: ['<', '>'], does: 'Slower or faster', press: ['<', '>', 'Shift+Comma', 'Shift+Period'] },
      { keys: ['P', 'N'], does: 'Previous or next lecture', press: ['p', 'n'] },
      { keys: ['X'], does: 'Lecture finished, or not', press: ['x'] },
      { keys: ['[', ']'], does: 'Start and end of a part that repeats', press: ['[', ']'] },
      { keys: ['\\'], does: 'Stop repeating', press: ['\\'] },
    ],
  },
  {
    title: 'Sound, picture and notes',
    items: [
      { keys: ['↑', '↓'], does: 'Volume', press: ['ArrowUp', 'ArrowDown'] },
      { keys: ['Shift', '↑', '↓'], does: 'Brightness', press: ['Shift+ArrowUp', 'Shift+ArrowDown'] },
      { keys: ['M'], does: 'Sound off or on', press: ['m'] },
      { keys: ['C'], does: 'Captions', press: ['c'] },
      { keys: ['F'], does: 'Fullscreen', press: ['f'] },
      { keys: ['T'], does: 'Wide view', press: ['t'] },
      { keys: ['I'], does: 'Small window over other programs', press: ['i'] },
      { keys: ['B'], does: 'Write a note at this second', press: ['b'] },
      { keys: ['S'], does: 'Cut a part out of the picture for the notebook. Enter: capture it', press: ['s'] },
      { keys: ['Shift', 'S'], does: 'Save the picture as a file', press: ['Shift+s'] },
      { keys: ['D'], does: 'Technical details of the video', press: ['d'] },
      { keys: ['Esc'], does: 'Close what is open', press: ['Escape'] },
    ],
  },
  {
    title: 'Drawing: Pause Studio and Notebook',
    items: [
      { keys: ['Tab'], does: 'Write text' },
      { keys: ['Enter'], does: 'Place the text. In the Notebook: next row' },
      { keys: ['Shift', 'Enter'], does: 'New line in the same text' },
      { keys: ['Hold Space'], does: 'Pull a copy out of anything' },
      { keys: ['Shift'], does: 'While you draw a shape: straight line, square, circle' },
      { keys: ['Ctrl', 'Z'], does: 'Undo. Ctrl + Y: redo' },
      { keys: ['Ctrl', 'C'], does: 'Copy. Ctrl + V: paste, also pictures from other programs' },
      { keys: ['Ctrl', 'D'], does: 'Duplicate what is selected' },
      { keys: ['Ctrl', 'A'], does: 'Select everything' },
      { keys: ['Del'], does: 'Delete what is selected' },
      { keys: ['← ↑ ↓ →'], does: 'Move what is selected. With Shift: faster' },
      { keys: ['Ctrl', 'wheel'], does: 'Zoom in the Notebook' },
      { keys: ['Esc'], does: 'Put the tool away' },
    ],
  },
  {
    title: 'Everywhere',
    items: [
      { keys: ['Ctrl', 'K'], does: 'Search lectures, notes and commands' },
      { keys: ['Alt', '1 … 7'], does: 'Player, Home, Progress, Planner, Guide, Rank, Universe' },
      { keys: ['?'], does: 'This page', press: ['?'] },
      { keys: ['Space'], does: 'Flashcards: show the answer' },
      { keys: ['1', '…', '4'], does: 'Flashcards: how well you knew it' },
    ],
  },
  {
    title: 'Universe',
    items: [
      { keys: ['← ↑ ↓ →'], does: 'Fly around' },
      { keys: ['+', '−'], does: 'Nearer or farther. The mouse wheel does it too' },
      { keys: ['F'], does: 'To the open playlist' },
      { keys: ['0'], does: 'The whole sky' },
      { keys: ['/'], does: 'Search a lecture or a playlist' },
    ],
  },
];
