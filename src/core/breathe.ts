/**
 * For long loops that share a thread with the page. Await the returned function at every step: it lets the page catch up
 * when it has been a while, and costs next to nothing otherwise.
 */
export function breather(every = 12): () => Promise<void> | undefined {
  let last = performance.now();
  return () => {
    if (performance.now() - last < every) return undefined;
    return new Promise((done) => {
      setTimeout(() => {
        last = performance.now();
        done();
      });
    });
  };
}
