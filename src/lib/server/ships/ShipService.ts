// ---
// ShipService - ship models of a player: list, buy, switch, receive as mission reward.
//
// The active ship model is the picture of the player's ship (`space_objects.picture_id`). Starter
// ships are available to everyone; all other models have to be acquired (table user_ships).
//
// Locking: all functions need USER_LOCK (4). WORLD_LOCK (6) is acquired inside for the ship's
// space object (order 4 → 6 is valid). Callers must not hold USER_INVENTORY_LOCK (5) or higher.
// ---

import { LockContext, LocksAtMostAndHas4 } from '@markdrei/ironguard-typescript-locks';
import { WORLD_LOCK } from '../typedLocks';
import { WorldCache } from '../world/worldCache';
import { UserCache } from '../user/userCache';
import { UserBonusCache } from '../bonus/UserBonusCache';
import { TechService } from '../techs/TechService';
import { getDatabase } from '../database';
import { ApiError } from '../errors';
import { isNpcId } from '../npc/npcConstants';
import { ShipRepo } from './ShipRepo';
import type { User } from '../user/user';
import { SHIP_ERROR_CODES } from '@/shared/apiErrorCodes';
import {
  SHIP_MODELS,
  getAvailableShipIds,
  getShipModel,
  getShipPrice,
  isStarterShip,
  type ShipModel,
  type ShipModelView,
} from '@/shared/ships';

type UserContext = LockContext<LocksAtMostAndHas4>;

const shipRepo = new ShipRepo();

/** Picture id of the user's ship in the world, or null when the user has no ship (yet). */
export async function getActiveShipId(context: UserContext, user: Pick<User, 'id' | 'ship_id'>): Promise<number | null> {
  const shipObjectId = user.ship_id;
  if (shipObjectId === undefined || isNpcId(user.id)) return null;
  return context.useLockWithAcquire(WORLD_LOCK, async (worldContext) => {
    const ship = WorldCache.getInstance().getWorldFromCache(worldContext).getSpaceObject(worldContext, shipObjectId);
    return ship ? ship.picture_id : null;
  });
}

/**
 * Ship model whose bonuses apply to the user: the picture of the player's ship.
 * NPC ships use their own pictures (npc<id>.png) with the same ids and get no ship bonus.
 */
export async function getActiveShipModelId(context: UserContext, userId: number): Promise<number | null> {
  if (isNpcId(userId)) return null;
  const user = UserCache.getInstance2().getUserByIdFromCache(context, userId);
  if (!user) return null;
  return getActiveShipId(context, user);
}

/** All ship models with price and the player's status (owned, active). */
export async function getShipViews(context: UserContext, user: User): Promise<{ ships: ShipModelView[]; activeShipId: number | null }> {
  const activeShipId = await getActiveShipId(context, user);
  const owned = new Set(getAvailableShipIds(await shipRepo.getOwnedShipIds(context, user.id)));
  // The ship the player flies belongs to them, even if it was chosen before ships had to be acquired
  if (activeShipId !== null) owned.add(activeShipId);

  const ships = SHIP_MODELS.map((model): ShipModelView => ({
    ...model,
    price: getShipPrice(model),
    owned: owned.has(model.id),
    active: model.id === activeShipId,
  }));
  return { ships, activeShipId };
}

function requireModel(shipId: number): ShipModel {
  const model = getShipModel(shipId);
  if (!model) {
    throw new ApiError(404, `Unknown ship ${shipId}`, SHIP_ERROR_CODES.unknownShip);
  }
  return model;
}

/**
 * Buys a shop ship: checks and deducts the iron and stores the ship as owned.
 * Does not switch to the new ship. Returns the iron left.
 */
export async function buyShip(context: UserContext, user: User, shipId: number): Promise<number> {
  const model = requireModel(shipId);
  const price = getShipPrice(model);
  if (price === null) {
    throw new ApiError(400, `${model.name} cannot be bought`, SHIP_ERROR_CODES.notForSale);
  }

  const ownedIds = await shipRepo.getOwnedShipIds(context, user.id);
  const activeShipId = await getActiveShipId(context, user);
  if (ownedIds.includes(shipId) || activeShipId === shipId) {
    throw new ApiError(400, `${model.name} is already in your hangar`, SHIP_ERROR_CODES.alreadyOwned);
  }
  if (user.iron < price) {
    throw new ApiError(400, `Insufficient iron. Need ${price}, have ${Math.floor(user.iron)}`, SHIP_ERROR_CODES.insufficientIron);
  }

  await shipRepo.addShip(context, user.id, shipId);
  user.subtractIron(price);
  await UserCache.getInstance2().updateUserInCache(context, user);
  return user.iron;
}

/**
 * Switches the player's ship to an available model (starter, acquired, or the current one).
 *
 * The ship flown so far is stored as owned before switching: players who picked any picture
 * before ships had to be acquired keep it. Bonuses are recomputed; hull, armor and shield above
 * the new maximum are cut to the maximum.
 */
export async function selectShip(context: UserContext, user: User, shipId: number): Promise<void> {
  requireModel(shipId);
  if (user.inBattle) {
    throw new ApiError(409, 'Cannot change ships during a battle', SHIP_ERROR_CODES.inBattle);
  }
  const shipObjectId = user.ship_id;
  if (shipObjectId === undefined) {
    throw new ApiError(404, 'User has no ship');
  }

  const ownedIds = await shipRepo.getOwnedShipIds(context, user.id);
  const activeShipId = await getActiveShipId(context, user);
  if (activeShipId === shipId) return;
  if (!getAvailableShipIds(ownedIds).includes(shipId)) {
    throw new ApiError(403, `You do not own this ship`, SHIP_ERROR_CODES.notOwned);
  }
  if (activeShipId !== null && !isStarterShip(activeShipId) && getShipModel(activeShipId) && !ownedIds.includes(activeShipId)) {
    await shipRepo.addShip(context, user.id, activeShipId);
  }

  await context.useLockWithAcquire(WORLD_LOCK, async (worldContext) => {
    const ship = WorldCache.getInstance().getWorldFromCache(worldContext).getSpaceObject(worldContext, shipObjectId);
    if (!ship) {
      throw new ApiError(404, 'Ship not found in world');
    }
    ship.picture_id = shipId;
  });
  // picture_id is not part of the periodic world persistence (positions only)
  const db = await getDatabase();
  await db.query('UPDATE space_objects SET picture_id = $1 WHERE id = $2', [shipId, shipObjectId]);

  const bonusCache = UserBonusCache.getInstance();
  bonusCache.invalidateBonuses(user.id);
  const bonuses = await bonusCache.getBonuses(context, user.id);
  const max = TechService.calculateMaxDefense(user.techCounts, user.techTree, bonuses.defenseMultipliers);
  user.hullCurrent = Math.min(user.hullCurrent, max.hull);
  user.armorCurrent = Math.min(user.armorCurrent, max.armor);
  user.shieldCurrent = Math.min(user.shieldCurrent, max.shield);
  await UserCache.getInstance2().updateUserInCache(context, user);
}

/**
 * Gives the ship to the player (mission reward). Returns false when the player already had it
 * (then nothing changes). Starter ships are never stored.
 */
export async function grantShip(context: UserContext, userId: number, shipId: number): Promise<boolean> {
  requireModel(shipId);
  if (isStarterShip(shipId)) return false;
  return shipRepo.addShip(context, userId, shipId);
}
