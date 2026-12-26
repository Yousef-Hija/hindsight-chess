import { Component, type ReactNode } from 'react';
import { Empty } from './bits';

/** What browsers say when a part of the app can't be fetched: no network, or a new version has replaced it. */
const NOT_LOADED = /dynamically imported module|importing a module script/i;

/** Keeps one broken screen from taking the whole app down. */
export class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const missing = NOT_LOADED.test(error.message);
    return (
      <div role="alert">
        <Empty main title={missing ? 'This screen could not be loaded' : 'Something broke on this screen'} action={<button type="button" className="btn btn-solid btn-lg" onClick={() => location.reload()}>Reload</button>}>
          {missing ? 'Check your connection, then reload.' : 'Your games and reviews are safe. Reload, or go on with another screen.'}
          {!missing && <span className="mt-3 block font-mono text-sm break-words">{error.message}</span>}
        </Empty>
      </div>
    );
  }
}
