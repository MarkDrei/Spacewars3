import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createLockContext } from '@markdrei/ironguard-typescript-locks';
import { GET as shipsGET } from '@/app/api/ships/route';
import { POST as selectPOST } from '@/app/api/ships/select/route';
import { POST as buyShipPOST } from '@/app/api/starbase/buy-ship/route';
import { POST as loginPOST } from '@/app/api/login/route';
import { createRequest, extractSessionCookie } from '../../helpers/apiTestHelpers';
import { initializeIntegrationTestServer, shutdownIntegrationTestServer } from '../../helpers/testServer';
import { withTransaction } from '../../helpers/transactionHelper';
import { getDatabase } from '@/lib/server/database';
import { UserCache } from '@/lib/server/user/userCache';
import { WorldCache } from '@/lib/server/world/worldCache';
import { UserBonusCache } from '@/lib/server/bonus/UserBonusCache';
import { TechService } from '@/lib/server/techs/TechService';
import { USER_LOCK, WORLD_LOCK } from '@/lib/server/typedLocks';
import { SHIP_ERROR_CODES } from '@/shared/apiErrorCodes';
import { SHIP_TIERS, getShipModel, type ShipModelView } from '@/shared/ships';
import type { User } from '@/lib/server/user/user';
import type { UserBonuses } from '@/lib/server/bonus/userBonusTypes';

const BASE = 'http://localhost:3000/api';
/** Shop ship of tier 1 (Needle, +6 % speed). */
const NEEDLE = 12;
/** Shop ship of tier 5 (Leviathan, hull +10, armor +10, shield +5). */
const LEVIATHAN = 16;
/** Mission ship (Serpent). */
const SERPENT = 17;
/** Starter ship (Ember, +4 % speed). */
const EMBER = 2;

/** User "a" flies ship 1 (starter) in the seed data. */
async function login(): Promise<{ cookie: string; userId: number }> {
  const response = await loginPOST(createRequest(`${BASE}/login`, 'POST', { username: 'a', password: 'a' }));
  const cookie = extractSessionCookie(response);
  if (!cookie) throw new Error('Login of user "a" failed');
  const db = await getDatabase();
  const { rows } = await db.query<{ id: number }>(`SELECT id FROM users WHERE username = 'a'`);
  return { cookie, userId: rows[0].id };
}

async function listShips(cookie: string): Promise<{ ships: ShipModelView[]; activeShipId: number | null; iron: number }> {
  const response = await shipsGET(createRequest(`${BASE}/ships`, 'GET', undefined, cookie));
  expect(response.status).toBe(200);
  return response.json();
}

async function post(handler: typeof selectPOST, url: string, cookie: string, shipId: number) {
  const response = await handler(createRequest(url, 'POST', { shipId }, cookie));
  return { status: response.status, data: await response.json() };
}

const select = (cookie: string, shipId: number) => post(selectPOST, `${BASE}/ships/select`, cookie, shipId);
const buy = (cookie: string, shipId: number) => post(buyShipPOST, `${BASE}/starbase/buy-ship`, cookie, shipId);

/** Changes the cached user under USER_LOCK. */
async function updateUser(userId: number, change: (user: User) => void): Promise<void> {
  await createLockContext().useLockWithAcquire(USER_LOCK, async (userContext) => {
    const userCache = UserCache.getInstance2();
    const user = await userCache.getUserByIdWithLock(userContext, userId);
    change(user!);
    await userCache.updateUserInCache(userContext, user!);
  });
}

async function readUser(userId: number): Promise<{ user: User; bonuses: UserBonuses; pictureId: number | null }> {
  return createLockContext().useLockWithAcquire(USER_LOCK, async (userContext) => {
    const user = (await UserCache.getInstance2().getUserByIdWithLock(userContext, userId))!;
    const bonuses = await UserBonusCache.getInstance().getBonuses(userContext, userId);
    const pictureId = await userContext.useLockWithAcquire(WORLD_LOCK, async (worldContext) =>
      WorldCache.getInstance().getWorldFromCache(worldContext).getSpaceObject(worldContext, user.ship_id!)?.picture_id ?? null
    );
    return { user, bonuses, pictureId };
  });
}

/** Sets the picture of the user's ship directly, as players could before ships had to be acquired. */
async function setShipPicture(userId: number, pictureId: number): Promise<void> {
  await createLockContext().useLockWithAcquire(USER_LOCK, async (userContext) => {
    const user = (await UserCache.getInstance2().getUserByIdWithLock(userContext, userId))!;
    await userContext.useLockWithAcquire(WORLD_LOCK, async (worldContext) => {
      WorldCache.getInstance().getWorldFromCache(worldContext).getSpaceObject(worldContext, user.ship_id!)!.picture_id = pictureId;
    });
  });
  UserBonusCache.getInstance().invalidateBonuses(userId);
}

describe('Ships (API with database)', () => {
  beforeEach(async () => {
    await initializeIntegrationTestServer();
  });

  afterEach(async () => {
    await shutdownIntegrationTestServer();
  });

  it('ships_newPlayer_ownsOnlyTheStarterShipsAndFliesShip1', async () => {
    await withTransaction(async () => {
      const { cookie } = await login();

      const { ships, activeShipId } = await listShips(cookie);

      expect(activeShipId).toBe(1);
      expect(ships.filter((ship) => ship.owned).map((ship) => ship.id)).toEqual([1, 2, 3, 4]);
      expect(ships.find((ship) => ship.id === 1)?.active).toBe(true);
      expect(ships.find((ship) => ship.id === NEEDLE)?.price).toBe(SHIP_TIERS[1].price);
      expect(ships.find((ship) => ship.id === SERPENT)?.price).toBeNull();
    });
  });

  it('buyShip_enoughIron_deductsPriceAndAddsShipToHangarWithoutSwitching', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await updateUser(userId, (user) => { user.iron = 5000; });

      const { status, data } = await buy(cookie, NEEDLE);

      expect(status).toBe(200);
      expect(data.newIron).toBe(5000 - SHIP_TIERS[1].price);
      const { ships, activeShipId } = await listShips(cookie);
      expect(ships.find((ship) => ship.id === NEEDLE)?.owned).toBe(true);
      expect(activeShipId).toBe(1);
    });
  });

  it('buyShip_secondTime_isRejectedAndChargesNothing', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await updateUser(userId, (user) => { user.iron = 9000; });
      await buy(cookie, NEEDLE);

      const { status, data } = await buy(cookie, NEEDLE);

      expect(status).toBe(400);
      expect(data.code).toBe(SHIP_ERROR_CODES.alreadyOwned);
      expect((await listShips(cookie)).iron).toBe(9000 - SHIP_TIERS[1].price);
    });
  });

  it('buyShip_notEnoughIron_isRejectedWithoutAddingTheShip', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await updateUser(userId, (user) => { user.iron = 100; });

      const { status, data } = await buy(cookie, NEEDLE);

      expect(status).toBe(400);
      expect(data.code).toBe(SHIP_ERROR_CODES.insufficientIron);
      expect((await listShips(cookie)).ships.find((ship) => ship.id === NEEDLE)?.owned).toBe(false);
    });
  });

  it('buyShip_starterMissionOrUnknownShip_isRejected', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await updateUser(userId, (user) => { user.iron = 5000; });

      expect((await buy(cookie, EMBER)).data.code).toBe(SHIP_ERROR_CODES.notForSale);
      expect((await buy(cookie, SERPENT)).data.code).toBe(SHIP_ERROR_CODES.notForSale);
      const unknown = await buy(cookie, 999);
      expect(unknown.status).toBe(404);
      expect(unknown.data.code).toBe(SHIP_ERROR_CODES.unknownShip);
    });
  });

  it('selectShip_starterShip_updatesWorldDatabaseAndBonuses', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      const before = await readUser(userId);

      const { status } = await select(cookie, EMBER);

      expect(status).toBe(200);
      const after = await readUser(userId);
      expect(after.pictureId).toBe(EMBER);
      const db = await getDatabase();
      const { rows } = await db.query<{ picture_id: number }>('SELECT picture_id FROM space_objects WHERE id = $1', [after.user.ship_id]);
      expect(rows[0].picture_id).toBe(EMBER);
      // Ship 1 has no speed bonus, Ember +4 %
      expect(after.bonuses.activeShipId).toBe(EMBER);
      expect(after.bonuses.maxShipSpeed).toBeCloseTo(before.bonuses.maxShipSpeed * 1.04, 6);
    });
  });

  it('selectShip_shipNotOwned_isRejected', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();

      const { status, data } = await select(cookie, LEVIATHAN);

      expect(status).toBe(403);
      expect(data.code).toBe(SHIP_ERROR_CODES.notOwned);
      expect((await readUser(userId)).pictureId).toBe(1);
    });
  });

  it('selectShip_boughtShip_canBeFlown', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await updateUser(userId, (user) => { user.iron = 5000; });
      await buy(cookie, NEEDLE);

      expect((await select(cookie, NEEDLE)).status).toBe(200);

      expect((await readUser(userId)).pictureId).toBe(NEEDLE);
    });
  });

  it('selectShip_duringBattle_isRejected', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await updateUser(userId, (user) => { user.inBattle = true; });

      const { status, data } = await select(cookie, EMBER);

      expect(status).toBe(409);
      expect(data.code).toBe(SHIP_ERROR_CODES.inBattle);
      await updateUser(userId, (user) => { user.inBattle = false; });
    });
  });

  it('selectShip_awayFromAShipChosenBeforeShipsHadToBeAcquired_keepsItInTheHangar', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await setShipPicture(userId, LEVIATHAN);
      expect((await listShips(cookie)).ships.find((ship) => ship.id === LEVIATHAN)).toMatchObject({ owned: true, active: true });

      expect((await select(cookie, EMBER)).status).toBe(200);

      expect((await listShips(cookie)).ships.find((ship) => ship.id === LEVIATHAN)).toMatchObject({ owned: true, active: false });
      expect((await select(cookie, LEVIATHAN)).status).toBe(200);
    });
  });

  it('selectShip_toShipWithLessDefense_cutsDefenseToTheNewMaximum', async () => {
    await withTransaction(async () => {
      const { cookie, userId } = await login();
      await setShipPicture(userId, LEVIATHAN);
      const { user, bonuses } = await readUser(userId);
      const leviathanMax = TechService.calculateMaxDefense(user.techCounts, user.techTree, bonuses.defenseMultipliers);
      await updateUser(userId, (u) => {
        u.hullCurrent = leviathanMax.hull;
        u.armorCurrent = leviathanMax.armor;
        u.shieldCurrent = leviathanMax.shield;
      });

      await select(cookie, EMBER);

      const after = await readUser(userId);
      const emberMax = TechService.calculateMaxDefense(after.user.techCounts, after.user.techTree, after.bonuses.defenseMultipliers);
      expect(emberMax.hull).toBeLessThan(leviathanMax.hull);
      expect(after.user.hullCurrent).toBe(emberMax.hull);
      expect(after.user.armorCurrent).toBe(emberMax.armor);
      expect(after.user.shieldCurrent).toBeLessThanOrEqual(emberMax.shield);
      expect(getShipModel(LEVIATHAN)?.bonuses.hullStrength).toBe(10);
    });
  });
});
