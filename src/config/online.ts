/**
 * Where online accounts are kept: a Supabase project, set up with the files in "supabase". All of this is public, every
 * visitor's browser gets it. What keeps the accounts apart are the rules in the database. Without an address the app only
 * offers accounts that stay in the browser.
 */
export const ONLINE = {
  url: 'https://egywtdmlgpiikthatrov.supabase.co',
  key: 'sb_publishable_RDzgmrxuWsspsWcnq5rj1w_og0lP59H',
  /** Where the computers of this project are, for the reader to know. */
  place: 'Ireland',
  /** What Supabase calls that place. Its function then runs next to the database. If this is empty, it runs close to the visitor. */
  region: 'eu-west-1',
};
