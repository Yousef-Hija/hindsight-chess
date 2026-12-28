/** What the state of an online account means for the reader. */
import { useSyncExternalStore } from 'react';
import { useAccounts } from '@/store/accounts';
import { useOnline, type Standing } from '@/store/online';

const onNetwork = (tell: () => void) => {
  window.addEventListener('online', tell);
  window.addEventListener('offline', tell);
  return () => {
    window.removeEventListener('online', tell);
    window.removeEventListener('offline', tell);
  };
};

/** Another tab may have found out first that the password is needed again. */
export function useStanding(): Standing {
  const standing = useOnline((s) => s.standing);
  const ended = useAccounts((s) => s.me?.online?.ended);
  const connected = useSyncExternalStore(onNetwork, () => navigator.onLine);
  // A password is of no use before there is a connection.
  if (ended === 'here') return connected ? 'password' : 'offline';
  return ended ? 'ended' : standing;
}

export interface Says {
  title: string;
  text: string;
  /** Nothing goes on until somebody does something. */
  stuck?: boolean;
}

const KEPT = 'What you do here is kept, and goes to the server later.';
const AGAIN: Says = { title: 'The server doesn\'t answer', text: `${KEPT} Hindsight tries again by itself.` };

export const SAYS: Partial<Record<Standing, Says>> = {
  busy: { title: 'Looking for changes', text: 'Games, reviews and results go to your other devices, and theirs come here.' },
  fine: { title: 'Everything is up to date', text: 'What you do here is on your other devices, too, as soon as you open Hindsight there.' },
  offline: { title: 'You are offline', text: KEPT },
  unreachable: AGAIN,
  often: { title: 'The server has a lot to do', text: AGAIN.text },
  broken: { title: 'Something went wrong on the server', text: AGAIN.text },
  ended: { title: 'Type your password again', text: 'Either the password was changed on another device, or this device was signed out. What you do here stays here until then.', stuck: true },
  password: { title: 'Type your password once more', text: 'You signed in without a connection, so the server doesn\'t know yet that it is you. What you do here stays here until then.', stuck: true },
  gone: { title: 'This account was deleted', text: 'That was done on another device, with the password. What is on this device is still here.', stuck: true },
  newer: { title: 'This page is too old', text: 'Another device uses a newer version of Hindsight, and this one can\'t read what it writes.', stuck: true },
  room: { title: 'This browser has no space left', text: 'What other devices have done can\'t be stored here.' },
};

export const FULL = {
  full: 'The account is full. New games and reviews stay on this device only. Delete some old games to make room.',
  crowded: 'The server has no room left at the moment. New games and reviews stay on this device only until there is some.',
  large: 'Something is too large to be sent, so it stays on this device only.',
} as const;
