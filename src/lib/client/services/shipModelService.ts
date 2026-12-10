// ---
// Ship model service: hangar list, switching ships and buying ships at the starbase shipyard.
// ---

import type { ShipModelView } from '@/shared/ships';
import { SHIP_ERROR_CODES, type ShipErrorCode } from '@/shared/apiErrorCodes';

export interface ShipListResponse {
  ships: ShipModelView[];
  activeShipId: number | null;
  iron: number;
}

/** Result of a ship action: success, or the error code (when the server sent a known one). */
export type ShipActionResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: ShipErrorCode | null; error: string };

const KNOWN_CODES = new Set<string>(Object.values(SHIP_ERROR_CODES));

async function postShipAction<T>(url: string, shipId: number): Promise<ShipActionResult<T>> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ shipId }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = typeof data.code === 'string' && KNOWN_CODES.has(data.code) ? (data.code as ShipErrorCode) : null;
      return { ok: false, code, error: data.error ?? `Server error: ${response.status}` };
    }
    return { ok: true, ...(data as T) };
  } catch (error) {
    return { ok: false, code: null, error: error instanceof Error ? error.message : 'Network error' };
  }
}

/** All ship models with the player's status. Null when the request failed. */
export async function fetchShips(): Promise<ShipListResponse | null> {
  try {
    const response = await fetch('/api/ships', { credentials: 'include' });
    if (!response.ok) return null;
    return (await response.json()) as ShipListResponse;
  } catch {
    return null;
  }
}

export function selectShip(shipId: number): Promise<ShipActionResult<{ activeShipId: number }>> {
  return postShipAction('/api/ships/select', shipId);
}

export function buyShip(shipId: number): Promise<ShipActionResult<{ newIron: number }>> {
  return postShipAction('/api/starbase/buy-ship', shipId);
}

/** Translation key (namespace `ships`) for a failed ship action. */
export function shipErrorKey(code: ShipErrorCode | null): string {
  switch (code) {
    case SHIP_ERROR_CODES.unknownShip: return 'errors.unknownShip';
    case SHIP_ERROR_CODES.notForSale: return 'errors.notForSale';
    case SHIP_ERROR_CODES.alreadyOwned: return 'errors.alreadyOwned';
    case SHIP_ERROR_CODES.notOwned: return 'errors.notOwned';
    case SHIP_ERROR_CODES.insufficientIron: return 'errors.insufficientIron';
    case SHIP_ERROR_CODES.inBattle: return 'errors.inBattle';
    default: return 'errors.generic';
  }
}
