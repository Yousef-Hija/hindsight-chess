/** Interface icons, drawn on a 24 grid with one stroke weight. */
const PATHS = {
  games: 'M4 5h16v14H4zM4 10h16M9 5v14',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  board: 'M4 4h16v16H4zM12 4v16M4 12h16',
  train: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 12h.01M18.5 12a6.5 6.5 0 1 1-13 0a6.5 6.5 0 0 1 13 0z',
  insights: 'M4 20V11M10 20V4M16 20v-6M21 20H3',
  openings: 'M5 12h4M9 12c4 0 3-6 7-6h3M9 12h10M9 12c4 0 3 6 7 6h3',
  options: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  first: 'M6 5v14M19 5l-9 7l9 7z',
  prev: 'M15 5l-8 7l8 7',
  next: 'M9 5l8 7l-8 7',
  last: 'M18 5v14M5 5l9 7l-9 7z',
  flip: 'M7 4v14M7 18l-3.5-3.5M7 18l3.5-3.5M17 20V6M17 6l-3.5 3.5M17 6l3.5 3.5',
  hint: 'M9 18h6M10 21h4M8.5 15C6 13 5.5 10.5 6 8.5C6.7 5.5 9 4 12 4s5.3 1.5 6 4.5c.5 2 0 4.5-2.5 6.5z',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9c1.6 1.6 1.6 4.4 0 6M18 6.5c3 3 3 8 0 11',
  mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13a6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
  upload: 'M12 16V4M12 4L7.5 8.5M12 4l4.5 4.5M4 15v5h16v-5',
  download: 'M12 4v12M12 16l-4.5-4.5M12 16l4.5-4.5M4 15v5h16v-5',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  external: 'M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  up: 'M5 15l7-7l7 7',
  down: 'M5 9l7 7l7-7',
  clock: 'M12 20.5a8.5 8.5 0 1 0 0-17a8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.5-5.6M17 3v4h-4',
  back: 'M20 12H5M5 12l6-6M5 12l6 6',
  target: 'M12 20.5a8.5 8.5 0 1 0 0-17a8.5 8.5 0 0 0 0 17zM12 15.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7z',
  eye: 'M2.5 12C6 6.5 18 6.5 21.5 12C18 17.5 6 17.5 2.5 12zM12 14.8a2.8 2.8 0 1 0 0-5.6a2.8 2.8 0 0 0 0 5.6z',
  share: 'M8 11l8-4.5M8 13l8 4.5M6 14.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5zM18 8a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5zM18 21a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5z',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4',
  image: 'M4 5h16v14H4zM4 16l5-5l4 4l2.5-2.5L20 17M15.5 9.5h.01',
  keyboard: 'M3 7h18v10H3zM7 10.5h.01M10.5 10.5h.01M14 10.5h.01M17 10.5h.01M8 14h8',
  flag: 'M6 21V4M6 4.5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0',
  book: 'M12 6.5C9.5 4.5 6.5 4 4 4.5v13.5c2.5-.5 5.5 0 8 2c2.5-2 5.5-2.5 8-2V4.5c-2.5-.5-5.5 0-8 2zM12 6.5V20',
  bug: 'M8 9h8v5a4 4 0 0 1-8 0zM9.5 9a2.5 2.5 0 0 1 5 0M4 8l4 2.5M4 17l4-2M4 12.5h4M20 8l-4 2.5M20 17l-4-2M20 12.5h-4',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: ReadonlySet<IconName> = new Set(['play']);

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={FILLED.has(name) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.9}
      strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
