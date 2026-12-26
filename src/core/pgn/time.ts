import type { SpeedClass, TimeControl } from '../types';

/** Parses "[%clk 1:23:45.6]" style values into seconds. */
export function parseClock(text: string): number | undefined {
  const parts = text.trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  return parts.reduce((sum, n) => sum * 60 + n, 0);
}

export function formatClock(seconds: number, tenthsBelow = 20): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(sec)).padStart(2, '0')}`;
  const whole = s < tenthsBelow ? (Math.floor(sec * 10) / 10).toFixed(1).padStart(4, '0') : String(Math.floor(sec)).padStart(2, '0');
  return `${m}:${whole}`;
}

/** Clock text for PGN output: h:mm:ss with tenths when present. */
export function pgnClock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const h = Math.floor(tenths / 36000);
  const m = Math.floor((tenths % 36000) / 600);
  const s = (tenths % 600) / 10;
  const text = Number.isInteger(s) ? String(s).padStart(2, '0') : s.toFixed(1).padStart(4, '0');
  return `${h}:${String(m).padStart(2, '0')}:${text}`;
}

/** Speed class from the estimated length of a 40-move game. */
export function speedOf(base: number, increment: number): SpeedClass {
  const estimate = base + 40 * increment;
  if (estimate < 180) return 'bullet';
  if (estimate < 480) return 'blitz';
  if (estimate < 1500) return 'rapid';
  return 'classical';
}

/**
 * Reads a PGN TimeControl tag. Handles "600", "600+5", "40/7200:3600+30", "1/86400" (daily),
 * "*60" (hourglass) and the "15+10" minutes form some exporters use.
 */
export function parseTimeControl(raw: string | undefined): TimeControl {
  const text = (raw ?? '').trim();
  const unknown: TimeControl = { raw: text, base: null, increment: 0, speed: 'unknown' };
  if (!text || text === '?' || text === '-') return text === '-' ? { ...unknown, speed: 'correspondence' } : unknown;
  const first = text.split(':')[0];
  const daily = /^1\/(\d+)$/.exec(first);
  if (daily) return { raw: text, base: Number(daily[1]), increment: 0, speed: 'correspondence' };
  const m = /^(?:\d+\/|\*)?(\d+(?:\.\d+)?)(?:\+(\d+(?:\.\d+)?))?$/.exec(first);
  if (!m) return unknown;
  let base = Number(m[1]);
  const increment = Number(m[2] ?? 0);
  // Some exporters write minutes ("10+0"). Bases under a minute are taken as minutes, except the
  // 15 s and 30 s ultrabullet controls.
  const ultrabullet = (base === 15 || base === 30) && increment < 5;
  if (m[2] !== undefined && base > 0 && base < 60 && !ultrabullet) base *= 60;
  return { raw: text, base, increment, speed: speedOf(base, increment) };
}

export function describeTimeControl(tc: TimeControl): string {
  if (tc.base === null) return tc.speed === 'correspondence' ? 'Correspondence' : 'No clock';
  if (tc.speed === 'correspondence') {
    const days = Math.max(1, Math.round(tc.base / 86400));
    return `${days} day${days === 1 ? '' : 's'} per move`;
  }
  const min = tc.base / 60;
  const base = Number.isInteger(min) ? `${min}` : tc.base < 60 ? `${tc.base}s` : min.toFixed(1);
  return tc.increment || tc.base >= 60 ? `${base}+${tc.increment}` : base;
}

/** Fills in seconds spent per move from consecutive clocks. */
export function fillTimeSpent(moves: { clock?: number; spent?: number }[], tc: TimeControl): void {
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.spent !== undefined || m.clock === undefined) continue;
    const before = i >= 2 ? moves[i - 2].clock : (tc.base ?? undefined);
    if (before === undefined) continue;
    const spent = before + tc.increment - m.clock;
    // Servers that start the clock on move two can report a hair above the base time.
    m.spent = Math.max(0, Math.round(spent * 10) / 10);
  }
}
