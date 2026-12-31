/** Interface icons, drawn on a 24 grid. */
const PATHS = {
  games: 'M4 5h16v14H4zM4 10h16M9 5v14',
  play: 'M7.5 5.2v13.6l11-6.8z',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  board: 'M4 4h16v16H4zM12 4v16M4 12h16',
  train: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 12h.01M18.5 12a6.5 6.5 0 1 1-13 0a6.5 6.5 0 0 1 13 0z',
  insights: 'M4 20V11M10 20V4M16 20v-6M21 20H3',
  openings: 'M5 12h4M9 12c4 0 3-6 7-6h3M9 12h10M9 12c4 0 3 6 7 6h3',
  options: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  first: 'M6.5 5v14M18 5l-8 7l8 7',
  prev: 'M15.5 5l-8 7l8 7',
  next: 'M8.5 5l8 7l-8 7',
  last: 'M17.5 5v14M6 5l8 7l-8 7',
  mask: 'M5.5 3.5c.6 2 1.9 3.2 3.6 3.6M18.5 3.5c-.6 2-1.9 3.2-3.6 3.6M5.5 8.6c0 6.6 2.7 11.9 6.5 11.9s6.5-5.3 6.5-11.9C16.6 7.4 14.3 7 12 7s-4.6.4-6.5 1.6zM8.6 11.3l2.3 1.2M15.4 11.3l-2.3 1.2M9.3 15.4c1.7 1.3 3.7 1.3 5.4 0',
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
  gear: 'M10.1 4.7L10.4 1.9L13.6 1.9L13.9 4.7L15.8 5.4L18.0 3.7L20.3 6.0L18.6 8.2L19.3 10.1L22.1 10.4L22.1 13.6L19.3 13.9L18.6 15.8L20.3 18.0L18.0 20.3L15.8 18.6L13.9 19.3L13.6 22.1L10.4 22.1L10.1 19.3L8.2 18.6L6.0 20.3L3.7 18.0L5.4 15.8L4.7 13.9L1.9 13.6L1.9 10.4L4.7 10.1L5.4 8.2L3.7 6.0L6.0 3.7L8.2 5.4ZM12 8.7a3.3 3.3 0 1 0 0 6.6a3.3 3.3 0 0 0 0 -6.6Z',
  sun: 'M12 16.2a4.2 4.2 0 1 0 0-8.4a4.2 4.2 0 0 0 0 8.4zM12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4',
  moon: 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z',
  help: 'M8.6 9.2a3.5 3.5 0 1 1 5.3 3c-1.2.7-1.9 1.4-1.9 2.8M12 18.6h.01',
  shield: 'M12 3.2c2.6 1.8 5 2.5 7.5 2.6c.3 6.5-1.9 11.7-7.5 14.7C6.4 17.5 4.2 12.3 4.5 5.8C7 5.7 9.4 5 12 3.2z',
  star: 'M12 3.6l2.5 5.5l6 .7l-4.4 4.1l1.2 5.9L12 16.9l-5.3 2.9l1.2-5.9L3.5 9.8l6-.7z',
  brush: 'M20 4c-5 2-9 5.5-11 9.5l1.8 1.8C15 13.3 18.5 9.2 20 4zM8 14.5c-2.5 0-3.5 1.8-3.6 5.5c3.6 0 6-.9 6-3.4',
  report: 'M5 20V12M12 20V5M19 20v-6',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2',
  user: 'M12 11.5a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4.5 20.5c.6-4 3.6-6 7.5-6s6.900 2 7.500 6',
  leave: 'M10 4H5v16h5M9.500 12H20M20 12l-4-4M20 12l-4 4',
  cloud: 'M7.400 18.500h9.400a4.100 4.100 0 0 0 .8-8.100a5.800 5.800 0 0 0-11.100-1.300a4.750 4.750 0 0 0 .9 9.400z',
  key: 'M12.500 8.200a4.200 4.200 0 1 1-8.400 0a4.200 4.200 0 0 1 8.400 0zM11.300 11.200l8.900 8.900M15.600 15.500l2.600-2.600M18.600 18.500l2-2',
  pencil: 'M4.500 19.500l1-4.200L16 4.800l3.200 3.200L8.700 18.500zM13.700 7.100l3.200 3.200',
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: ReadonlySet<IconName> = new Set(['play', 'gear', 'star', 'moon']);
/** Signs of a stroke or two, which look thin beside the others. */
const HEAVY: ReadonlySet<IconName> = new Set(['first', 'prev', 'next', 'last', 'pause', 'close', 'check', 'plus', 'up', 'down', 'back', 'report', 'more', 'help']);

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={FILLED.has(name) ? 'currentColor' : 'none'} fillRule="evenodd" stroke="currentColor" strokeWidth={name === 'gear' ? 0.8 : HEAVY.has(name) ? 3 : 2.1}
      strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
