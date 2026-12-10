/**
 * Machine-readable `code` values of API error responses that the client reacts to
 * (in addition to the human-readable `error` text, which is English only).
 */

/** HTTP 429: too many attempts for an authentication endpoint (see `src/lib/server/rateLimit.ts`). */
export const RATE_LIMITED_CODE = 'RATE_LIMITED';

/** Ship actions (`/api/ships/select`, `/api/starbase/buy-ship`), see `src/lib/server/ships/ShipService.ts`. */
export const SHIP_ERROR_CODES = {
  unknownShip: 'SHIP_UNKNOWN',
  notForSale: 'SHIP_NOT_FOR_SALE',
  alreadyOwned: 'SHIP_ALREADY_OWNED',
  notOwned: 'SHIP_NOT_OWNED',
  insufficientIron: 'SHIP_INSUFFICIENT_IRON',
  inBattle: 'SHIP_IN_BATTLE',
} as const;

export type ShipErrorCode = (typeof SHIP_ERROR_CODES)[keyof typeof SHIP_ERROR_CODES];
