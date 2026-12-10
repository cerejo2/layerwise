import type { FarmError } from './api';

/** The words for what went wrong: farm mode's own, else the account's. */
export const farmErrorKey = (r: FarmError): string =>
  r === 'slugTaken' || r === 'clientLimit' || r === 'shopLimit' || r === 'tooBig'
    ? `client.error.${r}`
    : `account.error.${r}`;
