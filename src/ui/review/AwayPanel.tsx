import type { ReviewAway } from '@/store/derived';

/** In the place of a review that another device has made, as long as it can't be had. */
export const AwayPanel = ({ why, onAgain, onReview }: { why: ReviewAway['why']; onAgain: () => void; onReview: () => void }) => (
  <div className="grid gap-4 p-4">
    <div role="status">
      <h2 className="text-xl">The review is on another device</h2>
      <p className="mt-1 text-muted">{why === 'unreachable' ? 'It can\'t be fetched at the moment, because the server doesn\'t answer.' : 'It hasn\'t been sent yet. That happens as soon as Hindsight is open there and has a connection.'}</p>
    </div>
    <button type="button" className="btn btn-solid btn-lg" onClick={onAgain}>Try again</button>
    <button type="button" className="btn btn-lg" onClick={onReview}>Review it here</button>
  </div>
);
