/** The server for online accounts, as the unit tests imitate it: the real rules of the database and the real server function, inside this process. */
import { ONLINE } from '../src/config/online.ts';
import { startHost } from '../tests/online/host.ts';

export { ONLINE };

/** `join` lets a browser reach the server, `leave` takes it away again: every request then fails as without a connection. */
export async function startServer() {
  const host = await startHost(ONLINE.url, ONLINE.key);
  const away = new Set();
  return {
    host,
    join: async (context) => {
      await context.route(`${ONLINE.url}/**`, async (route) => {
        const request = route.request();
        if (away.has(context)) return route.abort('internetdisconnected');
        try {
          const answer = await host.fetch(request.url(), { method: request.method(), headers: request.headers(), body: request.postDataBuffer() ?? undefined });
          await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(await answer.arrayBuffer()) });
        } catch {
          await route.abort('failed').catch(() => {});
        }
      });
    },
    leave: (context) => away.add(context),
    back: (context) => away.delete(context),
  };
}
