/*
 * Finds out whether threads work. The page starts this file as a worker, and the worker starts it again as a thread, the way the
 * engine and the voices start theirs. A browser can offer shared memory and still refuse that second step.
 */
if (self.name === 'thread') {
  self.onmessage = ({ data }) => {
    Atomics.add(data, 0, 1);
    self.postMessage('done');
  };
} else {
  const memory = new Int32Array(new SharedArrayBuffer(4));
  const start = (type) => new Promise((resolve) => {
    const thread = new Worker(self.location.href, { name: 'thread', type });
    thread.onmessage = resolve;
    thread.onerror = () => self.postMessage(false);
    thread.postMessage(memory);
  });
  // The engine's threads are plain scripts, those of the voices are modules.
  Promise.all([start('classic'), start('module')]).then(() => self.postMessage(Atomics.load(memory, 0) === 2));
}
