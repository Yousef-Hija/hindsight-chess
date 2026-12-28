import { ENGINE } from '@/config/engine';

const SOURCE = 'https://github.com/Yousef-Hija/hindsight-chess';
const LINK = 'font-semibold underline decoration-line underline-offset-4 hover:decoration-ink';

const CREDITS: [name: string, what: string, licence: string, url: string][] = [
  [ENGINE.name, 'The engine behind every evaluation', 'GPL-3.0', 'https://github.com/nmrugg/stockfish.js'],
  ['Maia', 'Networks that predict what people play', 'GPL-3.0', 'https://github.com/CSSLab/maia-chess'],
  ['chess-openings', 'Names of openings, by lichess', 'CC0', 'https://github.com/lichess-org/chess-openings'],
  ['Lichess puzzle database', 'The rated puzzles', 'CC0', 'https://database.lichess.org/#puzzles'],
  ['Kokoro', 'The studio voices of the coaches, by hexgrad', 'Apache-2.0', 'https://huggingface.co/hexgrad/Kokoro-82M'],
  ['Kitten TTS', 'Their light voices, by KittenML', 'Apache-2.0', 'https://github.com/KittenML/KittenTTS'],
  ['ONNX Runtime Web', 'Runs the voices', 'MIT', 'https://github.com/microsoft/onnxruntime'],
  ['phonemizer with eSpeak NG', 'How words sound', 'Apache-2.0, GPL-3.0', 'https://github.com/xenova/phonemizer.js'],
  ['chess.js', 'Rules of the game', 'BSD-2-Clause', 'https://github.com/jhlywa/chess.js'],
  ['gifenc', 'GIF encoder', 'MIT', 'https://github.com/mattdesl/gifenc'],
  ['Figtree', 'Typeface of headings and buttons', 'OFL-1.1', 'https://github.com/erikdkennedy/figtree'],
  ['React, Zustand, idb, Tailwind CSS, Vite', 'What the app is built with', 'MIT, ISC', 'https://github.com/facebook/react'],
];

export function About() {
  return (
    <>
      <p className="text-muted">Hindsight is free software under the GNU General Public License, version 3 or later. Here is its <a href={SOURCE} target="_blank" rel="noreferrer" className={LINK}>source code</a>. The artwork, sounds, texts and coaches were made for it. It has no connection to Chess.com or Lichess.</p>
      <ul className="mt-3 divide-y divide-line">
        {CREDITS.map(([name, what, licence, url]) => (
          <li key={name} className="flex items-baseline justify-between gap-4 py-2">
            <span><a href={url} target="_blank" rel="noreferrer" className={LINK}>{name}</a><span className="block text-sm text-muted">{what}</span></span>
            <span className="shrink-0 text-sm text-muted">{licence}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
