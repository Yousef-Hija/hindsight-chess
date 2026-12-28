/** Two documents that aren't in the storage: the options, and the picture of the account. */
import { knownFace, type Face } from '@/db/space';
import { changeAccount, useAccounts } from '@/store/accounts';
import { knownSettings, useSettings, type SettingsData } from '@/store/settings';
import { mergeOptions, sharedOptions, type Kind, type Shared } from './docs';
import { canonical } from './pack';

export const options: Kind<Partial<Shared>> = {
  watched: true,
  read: async () => sharedOptions(knownSettings(useSettings.getState())),
  write: async (_step, _id, next) => {
    if (next) useSettings.setState(next as Partial<SettingsData>);
    return [];
  },
  out: (s) => s,
  into: (raw) => sharedOptions(knownSettings(raw)),
  base: (s) => s,
  merge: (here, there, base) => mergeOptions(here, there, base as Partial<Shared> | undefined),
};

/** The options as they would travel, to tell whether anything has changed that another device wants to know. */
export const optionsNow = (): string => canonical(sharedOptions(knownSettings(useSettings.getState())));

export const picture = (id: string): Kind<Face> => ({
  watched: true,
  read: async () => useAccounts.getState().accounts.find((a) => a.id === id)?.face,
  write: async (_step, _id, face) => {
    if (face) changeAccount(id, (a) => ({ ...a, face }));
    return [];
  },
  out: (face) => face,
  into: (raw) => (raw && typeof raw === 'object' ? knownFace(raw) : null),
  base: (face) => face,
  // Without a common past this is a new device, which has only a picture to begin with.
  merge: (here, there, base) => (base && canonical(here) !== canonical(base) ? here : there),
});
