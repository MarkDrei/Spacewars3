// ---
// Ship models: every ship picture (`public/assets/images/ship<id>.png`) is a ship model with a
// name, a tier and stat bonuses. The id of a model is its picture id (`space_objects.picture_id`).
//
// - Starter ships (tier 0) are available to every player from the start.
// - Shop ships are bought at a starbase; the price is the price of their tier.
// - Mission ships are the reward of one mission and cannot be bought.
//
// The bonus of a ship is a percentage on top of the player's other bonuses (research, level,
// commanders). The sum of a ship's bonuses is the bonus budget of its tier, so ships of the same
// tier are equally strong and differ only in what they improve. The stats follow the look of the
// picture: bulky ships improve hull, armor or shield, slim ones speed, gun-heavy ones weapons.
// ---

export type ShipStatKey =
  | 'shipSpeed'
  | 'projectileWeaponDamage'
  | 'projectileWeaponReloadRate'
  | 'projectileWeaponAccuracy'
  | 'energyWeaponDamage'
  | 'energyWeaponReloadRate'
  | 'energyWeaponAccuracy'
  | 'hullStrength'
  | 'armorStrength'
  | 'shieldStrength';

export const SHIP_STAT_KEYS: readonly ShipStatKey[] = [
  'shipSpeed',
  'projectileWeaponDamage',
  'projectileWeaponReloadRate',
  'projectileWeaponAccuracy',
  'energyWeaponDamage',
  'energyWeaponReloadRate',
  'energyWeaponAccuracy',
  'hullStrength',
  'armorStrength',
  'shieldStrength',
];

export type ShipTier = 0 | 1 | 2 | 3 | 4 | 5;

export interface ShipTierInfo {
  /** Iron price of a shop ship of this tier (0 for starter ships). */
  price: number;
  /** Sum of all bonus percentages of a ship of this tier. */
  bonusBudget: number;
}

/**
 * Price and strength per tier. The price grows much faster than the bonus: a cheap ship is a small
 * step up from a starter ship, the expensive ones need a well-researched iron storage
 * (tier 5 needs Iron Capacity level 10, about 235,000 iron).
 */
export const SHIP_TIERS: Readonly<Record<ShipTier, ShipTierInfo>> = {
  0: { price: 0, bonusBudget: 4 },
  1: { price: 4_000, bonusBudget: 6 },
  2: { price: 12_000, bonusBudget: 9 },
  3: { price: 35_000, bonusBudget: 13 },
  4: { price: 90_000, bonusBudget: 18 },
  5: { price: 200_000, bonusBudget: 25 },
};

export type ShipAcquisition =
  | { type: 'starter' }
  | { type: 'shop' }
  /** Reward of the mission with this id (see `src/shared/quests/questDefinitions.ts`). */
  | { type: 'quest'; questId: string };

export interface ShipModel {
  /** Picture id: the image is `/assets/images/ship<id>.png`. */
  id: number;
  /** Proper name, the same in every language. */
  name: string;
  tier: ShipTier;
  acquisition: ShipAcquisition;
  /** Bonus percentages, e.g. `{ shipSpeed: 6 }` = +6 % ship speed. */
  bonuses: Readonly<Partial<Record<ShipStatKey, number>>>;
}

const STARTER: ShipAcquisition = { type: 'starter' };
const SHOP: ShipAcquisition = { type: 'shop' };

/** All ship models, sorted by tier. Every ship picture has exactly one entry. */
export const SHIP_MODELS: readonly ShipModel[] = [
  // ─── Tier 0: starter ships, available from the start ────────────────────────
  { id: 1, name: 'Kestrel', tier: 0, acquisition: STARTER, bonuses: { energyWeaponDamage: 2, shieldStrength: 2 } },
  { id: 2, name: 'Ember', tier: 0, acquisition: STARTER, bonuses: { shipSpeed: 4 } },
  { id: 3, name: 'Warden', tier: 0, acquisition: STARTER, bonuses: { hullStrength: 2, armorStrength: 2 } },
  { id: 4, name: 'Lancer', tier: 0, acquisition: STARTER, bonuses: { projectileWeaponDamage: 2, projectileWeaponAccuracy: 2 } },

  // ─── Tier 1 ──────────────────────────────────────────────────────────────────
  { id: 5, name: 'Halcyon', tier: 1, acquisition: SHOP, bonuses: { shieldStrength: 3, energyWeaponAccuracy: 3 } },
  { id: 12, name: 'Needle', tier: 1, acquisition: SHOP, bonuses: { shipSpeed: 6 } },
  { id: 26, name: 'Sentinel', tier: 1, acquisition: SHOP, bonuses: { hullStrength: 3, armorStrength: 3 } },
  { id: 29, name: 'Hornet', tier: 1, acquisition: SHOP, bonuses: { projectileWeaponDamage: 3, projectileWeaponReloadRate: 3 } },

  // ─── Tier 2 ──────────────────────────────────────────────────────────────────
  { id: 8, name: 'Shade', tier: 2, acquisition: SHOP, bonuses: { shipSpeed: 6, energyWeaponAccuracy: 3 } },
  { id: 10, name: 'Falcon', tier: 2, acquisition: SHOP, bonuses: { projectileWeaponReloadRate: 5, projectileWeaponDamage: 4 } },
  { id: 21, name: 'Prospector', tier: 2, acquisition: SHOP, bonuses: { hullStrength: 5, shipSpeed: 4 } },
  { id: 22, name: 'Sunstreak', tier: 2, acquisition: SHOP, bonuses: { shipSpeed: 9 } },
  { id: 25, name: 'Aegis', tier: 2, acquisition: SHOP, bonuses: { shieldStrength: 5, energyWeaponDamage: 4 } },
  { id: 31, name: 'Twinfang', tier: 2, acquisition: SHOP, bonuses: { projectileWeaponDamage: 5, projectileWeaponReloadRate: 4 } },

  // ─── Tier 3 ──────────────────────────────────────────────────────────────────
  { id: 6, name: 'Wraith', tier: 3, acquisition: SHOP, bonuses: { energyWeaponDamage: 7, energyWeaponReloadRate: 6 } },
  { id: 7, name: 'Reaver', tier: 3, acquisition: SHOP, bonuses: { projectileWeaponDamage: 7, projectileWeaponReloadRate: 6 } },
  { id: 9, name: 'Ironclad', tier: 3, acquisition: SHOP, bonuses: { armorStrength: 7, projectileWeaponDamage: 6 } },
  { id: 15, name: 'Comet', tier: 3, acquisition: SHOP, bonuses: { shipSpeed: 9, shieldStrength: 4 } },
  { id: 18, name: 'Longbow', tier: 3, acquisition: SHOP, bonuses: { projectileWeaponAccuracy: 8, projectileWeaponDamage: 5 } },
  { id: 32, name: 'Hellfire', tier: 3, acquisition: SHOP, bonuses: { projectileWeaponDamage: 8, projectileWeaponReloadRate: 5 } },
  {
    id: 34, name: 'Wanderer', tier: 3, acquisition: { type: 'quest', questId: 'c2_lost_and_found' },
    bonuses: { shipSpeed: 5, shieldStrength: 4, energyWeaponDamage: 4 },
  },

  // ─── Tier 4 ──────────────────────────────────────────────────────────────────
  { id: 11, name: 'Valkyrie', tier: 4, acquisition: SHOP, bonuses: { projectileWeaponDamage: 7, projectileWeaponReloadRate: 6, hullStrength: 5 } },
  { id: 19, name: 'Arclight', tier: 4, acquisition: SHOP, bonuses: { energyWeaponDamage: 7, energyWeaponReloadRate: 6, energyWeaponAccuracy: 5 } },
  { id: 20, name: 'Thunderbolt', tier: 4, acquisition: SHOP, bonuses: { shipSpeed: 8, projectileWeaponDamage: 5, hullStrength: 5 } },
  { id: 24, name: 'Paladin', tier: 4, acquisition: SHOP, bonuses: { shipSpeed: 7, energyWeaponDamage: 6, shieldStrength: 5 } },
  { id: 28, name: 'Hammerhead', tier: 4, acquisition: SHOP, bonuses: { projectileWeaponDamage: 6, projectileWeaponReloadRate: 6, shipSpeed: 6 } },
  {
    id: 33, name: 'Specter', tier: 4, acquisition: { type: 'quest', questId: 'c3_rogue_signals' },
    bonuses: { energyWeaponDamage: 7, energyWeaponReloadRate: 6, shieldStrength: 5 },
  },

  // ─── Tier 5 ──────────────────────────────────────────────────────────────────
  { id: 14, name: 'Citadel', tier: 5, acquisition: SHOP, bonuses: { projectileWeaponDamage: 10, projectileWeaponReloadRate: 8, armorStrength: 7 } },
  { id: 16, name: 'Leviathan', tier: 5, acquisition: SHOP, bonuses: { hullStrength: 10, armorStrength: 10, shieldStrength: 5 } },
  { id: 27, name: 'Seraph', tier: 5, acquisition: SHOP, bonuses: { shipSpeed: 12, energyWeaponDamage: 7, energyWeaponAccuracy: 6 } },
  {
    id: 17, name: 'Serpent', tier: 5, acquisition: { type: 'quest', questId: 'c4_head_of_the_serpent' },
    bonuses: { projectileWeaponDamage: 9, armorStrength: 8, hullStrength: 8 },
  },
];

/** Picture id that new players start with. */
export const DEFAULT_SHIP_ID = 1;

const MODELS_BY_ID: ReadonlyMap<number, ShipModel> = new Map(SHIP_MODELS.map((model) => [model.id, model]));

export function getShipModel(id: number): ShipModel | undefined {
  return MODELS_BY_ID.get(id);
}

export function isStarterShip(id: number): boolean {
  return getShipModel(id)?.acquisition.type === 'starter';
}

/** Iron price of a shop ship, or null when the ship cannot be bought. */
export function getShipPrice(model: ShipModel): number | null {
  return model.acquisition.type === 'shop' ? SHIP_TIERS[model.tier].price : null;
}

/** The ship that is the reward of the mission, if any. */
export function getQuestRewardShip(questId: string): ShipModel | undefined {
  return SHIP_MODELS.find((model) => model.acquisition.type === 'quest' && model.acquisition.questId === questId);
}

/**
 * Multiplier per stat of the ship (1 + bonus/100; 1 for stats the ship does not improve).
 * Unknown ids — e.g. NPC pictures — have no bonus.
 */
export function getShipMultipliers(id: number | null | undefined): Record<ShipStatKey, number> {
  const model = id == null ? undefined : getShipModel(id);
  const multipliers = {} as Record<ShipStatKey, number>;
  for (const key of SHIP_STAT_KEYS) {
    multipliers[key] = 1 + (model?.bonuses[key] ?? 0) / 100;
  }
  return multipliers;
}

/** Ids the player may fly: the starter ships plus the ships the player has acquired. */
export function getAvailableShipIds(ownedShipIds: readonly number[]): number[] {
  const ids = new Set<number>(ownedShipIds);
  for (const model of SHIP_MODELS) {
    if (model.acquisition.type === 'starter') ids.add(model.id);
  }
  return [...ids].filter((id) => MODELS_BY_ID.has(id)).sort((a, b) => a - b);
}

/** Status of a ship model for one player, as the Ship page and the shipyard show it. */
export interface ShipModelView extends ShipModel {
  /** Price in iron for shop ships, null for starter and mission ships. */
  price: number | null;
  owned: boolean;
  active: boolean;
}
