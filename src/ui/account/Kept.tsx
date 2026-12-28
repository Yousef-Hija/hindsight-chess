import { ONLINE } from '@/config/online';

/** What becomes of the reader's data, said before they decide. */
export const Kept = ({ online }: { online: boolean }) => (
  <p className="text-sm text-muted">
    {online
      ? `Your name, picture, games, reviews, results and options are kept on a server in ${ONLINE.place}, run by Supabase, so that your devices can get them. Whoever runs this site can see them there. Other visitors can't. Nobody asks for your email address, and you can delete everything at once.`
      : 'This account is kept in this browser, not on a server. To use it on another device as well, you take it along as a file.'}
  </p>
);
