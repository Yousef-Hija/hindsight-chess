/** Starts the service worker, and tells the app when a new version is waiting. */
import { MAIA_LEVELS } from '@/core/maia/predictor';
import { useUi } from '@/store/ui';
import { tryThreads } from '@/workers/threads';

/** The large files this device will want, fetched early so the first review starts at once and works offline. */
const engineFiles = async (): Promise<string[]> => {
  // Reviews run the plain build in several workers. Live analysis runs the threaded one where it can.
  const builds = ['stockfish-19-lite-single', ...((await tryThreads()) ? ['stockfish-19-lite'] : [])];
  return [...builds.flatMap((b) => [`engine/${b}.js`, `engine/${b}.wasm`]), ...MAIA_LEVELS.map((l) => `maia/maia-${l}.pb.gz`)];
};

const savesData = (): boolean => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

export function startOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const { serviceWorker } = navigator;
  let reloading = false;
  const offer = (worker: ServiceWorker) =>
    useUi.setState({
      update: () => {
        serviceWorker.addEventListener('controllerchange', () => {
          if (!reloading) location.reload();
          reloading = true;
        });
        worker.postMessage('take-over');
      },
    });
  // Some frames and browser extensions forbid service workers. The app then simply needs a network.
  serviceWorker.register(new URL('sw.js', document.baseURI), { updateViaCache: 'none' }).then((registration) => {
    if (registration.waiting && serviceWorker.controller) offer(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        // Without a controller this is the first visit, not an update.
        if (worker.state === 'installed' && serviceWorker.controller) offer(worker);
      });
    });
  }).catch(() => {});
  void serviceWorker.ready.then((registration) => setTimeout(async () => {
    if (!savesData()) registration.active?.postMessage({ keep: await engineFiles() });
  }, 4000));
}

/** Loads the page again, in the newest version there is. */
export async function toNewest(): Promise<void> {
  const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration().catch(() => undefined) : undefined;
  if (!useUi.getState().update) await registration?.update().catch(() => {});
  // Whatever was found has to arrive first.
  for (let i = 0; i < 40 && registration?.installing && !useUi.getState().update; i++) await new Promise((done) => setTimeout(done, 500));
  const { update } = useUi.getState();
  if (update) update();
  else location.reload();
}
