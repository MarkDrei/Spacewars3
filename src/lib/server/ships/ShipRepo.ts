// ---
// ShipRepo - database access for the ship models a player has acquired (table user_ships).
// Callers hold USER_LOCK (LOCK_4): buying a ship (iron check, deduction, insert) and switching
// ships are serialized per player.
// ---

import { HasLock4Context, IronLocks } from '@markdrei/ironguard-typescript-locks';
import { getDatabase } from '../database';

export class ShipRepo {
  /** Ids of the ship models the player has acquired (without the starter ships). */
  async getOwnedShipIds<THeld extends IronLocks>(_context: HasLock4Context<THeld>, userId: number): Promise<number[]> {
    const db = await getDatabase();
    const result = await db.query<{ ship_id: number }>(
      'SELECT ship_id FROM user_ships WHERE user_id = $1 ORDER BY ship_id',
      [userId]
    );
    return result.rows.map((row) => row.ship_id);
  }

  /** Stores the ship as acquired. Returns false when the player already had it. */
  async addShip<THeld extends IronLocks>(
    _context: HasLock4Context<THeld>,
    userId: number,
    shipId: number,
    nowMs: number = Date.now()
  ): Promise<boolean> {
    const db = await getDatabase();
    const result = await db.query(
      `INSERT INTO user_ships (user_id, ship_id, acquired_at) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, ship_id) DO NOTHING`,
      [userId, shipId, nowMs]
    );
    return result.rowCount > 0;
  }
}
