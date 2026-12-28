// When the app looks at the server of an online account. The page and the clock are imitated.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSchedule, type Outcome, type Schedule } from '@/online/schedule';

const S = 1000;
const MINUTE = 60 * S;
let page: EventTarget & { visibilityState: string };
let win: EventTarget;
let schedule: Schedule;
/** When each look began, in seconds, and whether somebody asked for it. */
let looks: [number, boolean][] = [];
let next: () => Outcome | Promise<Outcome> = () => 'fine';
let start = 0;

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const show = (visible: boolean) => { page.visibilityState = visible ? 'visible' : 'hidden'; page.dispatchEvent(new Event('visibilitychange')); };
const times = () => looks.map(([at]) => at);

beforeEach(async () => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  win = new EventTarget();
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', win);
  looks = [];
  next = () => 'fine';
  start = Date.now();
  schedule = createSchedule(async (asked) => { looks.push([Math.round((Date.now() - start) / S), asked]); return next(); });
  await schedule.now();
  expect(looks).toEqual([[0, true]]);
  looks = [];
});
afterEach(() => {
  schedule.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('looks at the server', () => {
  it('a few seconds after the last change, and not too often', async () => {
    await wait(20 * S);
    schedule.changed();
    await wait(3 * S);
    schedule.changed();
    await wait(3 * S);
    expect(looks).toEqual([]);
    await wait(1 * S);
    expect(looks).toEqual([[27, false]]);
    // The next change has to wait until some time has passed since the last look.
    schedule.changed();
    await wait(11 * S);
    expect(times()).toEqual([27]);
    await wait(1 * S);
    expect(times()).toEqual([27, 39]);
    await wait(2 * MINUTE);
    expect(times()).toHaveLength(2);
  });

  it('in the middle of a long row of changes', async () => {
    await wait(60 * S);
    for (let i = 0; i < 40; i++) {
      schedule.changed();
      await wait(1 * S);
    }
    expect(times()).toEqual([90]);
  });

  it('now and then while the page is open, and when it comes back', async () => {
    await wait(11 * MINUTE);
    expect(times()).toEqual([300, 600]);
    show(false);
    await wait(60 * MINUTE);
    expect(times()).toHaveLength(2);
    show(true);
    await wait(0);
    expect(times()).toHaveLength(3);
    // Someone who only looks away for a moment doesn't need it.
    show(false);
    await wait(10 * S);
    show(true);
    await wait(10 * S);
    expect(times()).toHaveLength(3);
  });

  it('before the reader goes, if there is something to send', async () => {
    await wait(20 * S);
    show(false);
    await wait(0);
    expect(looks).toEqual([]);
    show(true);
    schedule.changed();
    show(false);
    await wait(0);
    expect(times()).toEqual([20]);
  });

  it('less and less often while it fails, and at once when the network is back', async () => {
    next = () => 'failed';
    await wait(20 * S);
    schedule.changed();
    await wait(4 * S);
    expect(times()).toEqual([24]);
    // More changes don't make it any faster.
    schedule.changed();
    await wait(30 * MINUTE);
    expect(times()).toEqual([24, 24 + 60, 24 + 60 + 300, 24 + 60 + 300 + 900]);
    win.dispatchEvent(new Event('online'));
    await wait(0);
    expect(times()).toHaveLength(5);
    // What could not be sent is sent as soon as it works again.
    next = () => 'fine';
    win.dispatchEvent(new Event('online'));
    await wait(0);
    expect(times()).toHaveLength(6);
    await wait(MINUTE);
    expect(times()).toHaveLength(6);
  });

  it('again when another tab was at it, because that one may not know of the change', async () => {
    await wait(20 * S);
    next = () => 'busy';
    schedule.changed();
    await wait(4 * S);
    next = () => 'fine';
    await wait(12 * S);
    expect(times()).toEqual([24, 36]);
    await wait(MINUTE);
    expect(times()).toHaveLength(2);
  });

  it('not any more once it is over, unless somebody asks', async () => {
    next = () => 'over';
    await schedule.now();
    schedule.changed();
    win.dispatchEvent(new Event('online'));
    show(false);
    show(true);
    await wait(60 * MINUTE);
    expect(looks).toHaveLength(1);
    next = () => 'fine';
    await schedule.now();
    expect(looks).toHaveLength(2);
    await wait(5 * MINUTE);
    expect(looks).toHaveLength(3);
  });

  it('once more when somebody asks during a look', async () => {
    let end: (o: Outcome) => void = () => {};
    next = () => new Promise((done) => { end = done; });
    win.dispatchEvent(new Event('online'));
    schedule.changed();
    let done = false;
    void schedule.now().then(() => { done = true; });
    await wait(MINUTE);
    expect([looks.length, done]).toEqual([1, false]);
    next = () => 'fine';
    end('fine');
    await wait(0);
    expect([looks, done]).toEqual([[[0, false], [60, true]], true]);
  });

  it('never again after the end', async () => {
    schedule.changed();
    schedule.stop();
    show(false);
    show(true);
    win.dispatchEvent(new Event('online'));
    await schedule.now();
    await wait(60 * MINUTE);
    expect(looks).toEqual([]);
  });
});
