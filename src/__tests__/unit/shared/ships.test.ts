import { describe, expect, test } from 'vitest';
import { readdirSync } from 'fs';
import path from 'path';
import {
  SHIP_MODELS,
  SHIP_STAT_KEYS,
  SHIP_TIERS,
  DEFAULT_SHIP_ID,
  getAvailableShipIds,
  getQuestRewardShip,
  getShipModel,
  getShipMultipliers,
  getShipPrice,
  isStarterShip,
  type ShipTier,
} from '@/shared/ships';
import { QUESTS } from '@/shared/quests/questDefinitions';
import { AllResearches, ResearchType, getResearchEffect } from '@/lib/server/techs/techtree';

const IMAGE_DIR = path.join(process.cwd(), 'public', 'assets', 'images');

function shipPictureIds(): number[] {
  return readdirSync(IMAGE_DIR)
    .filter((file) => /^ship\d+\.png$/.test(file))
    .map((file) => Number(file.slice(4, -4)))
    .sort((a, b) => a - b);
}

function bonusSum(bonuses: Partial<Record<string, number>>): number {
  return Object.values(bonuses).reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

describe('ship catalog', () => {
  test('shipModels_everyPicture_hasExactlyOneModel', () => {
    const modelIds = SHIP_MODELS.map((model) => model.id).sort((a, b) => a - b);
    expect(modelIds).toEqual(shipPictureIds());
    expect(new Set(modelIds).size).toBe(modelIds.length);
  });

  test('shipModels_names_areUnique', () => {
    const names = SHIP_MODELS.map((model) => model.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test('shipModels_bonusSum_equalsTierBudget', () => {
    for (const model of SHIP_MODELS) {
      expect(bonusSum(model.bonuses), model.name).toBe(SHIP_TIERS[model.tier].bonusBudget);
    }
  });

  test('shipModels_bonuses_onlyKnownStatsWithPositiveValues', () => {
    for (const model of SHIP_MODELS) {
      for (const [stat, value] of Object.entries(model.bonuses)) {
        expect(SHIP_STAT_KEYS).toContain(stat);
        expect(value).toBeGreaterThan(0);
      }
    }
  });

  test('shipModels_starters_areFourTierZeroShipsIncludingDefault', () => {
    const starters = SHIP_MODELS.filter((model) => model.acquisition.type === 'starter');
    expect(starters).toHaveLength(4);
    expect(starters.every((model) => model.tier === 0)).toBe(true);
    expect(isStarterShip(DEFAULT_SHIP_ID)).toBe(true);
    expect(SHIP_MODELS.filter((model) => model.tier === 0)).toHaveLength(4);
  });

  test('shipTiers_priceAndBudget_growWithTier', () => {
    const tiers = Object.keys(SHIP_TIERS).map(Number) as ShipTier[];
    for (let i = 1; i < tiers.length; i++) {
      expect(SHIP_TIERS[tiers[i]].price).toBeGreaterThan(SHIP_TIERS[tiers[i - 1]].price);
      expect(SHIP_TIERS[tiers[i]].bonusBudget).toBeGreaterThan(SHIP_TIERS[tiers[i - 1]].bonusBudget);
    }
  });

  test('shipTiers_mostExpensiveShip_fitsIronCapacityLevel10', () => {
    // A price above the iron storage capacity could never be paid
    const capacityLevel10 = getResearchEffect(AllResearches[ResearchType.IronCapacity], 10);
    expect(SHIP_TIERS[5].price).toBeLessThanOrEqual(capacityLevel10);
  });

  test('shipModels_questShips_referenceExistingQuestsOncePerQuest', () => {
    const questShips = SHIP_MODELS.filter((model) => model.acquisition.type === 'quest');
    expect(questShips.length).toBeGreaterThan(0);
    const questIds = questShips.map((model) => (model.acquisition.type === 'quest' ? model.acquisition.questId : ''));
    expect(new Set(questIds).size).toBe(questIds.length);
    for (const questId of questIds) {
      const quest = QUESTS.find((q) => q.id === questId);
      expect(quest, questId).toBeDefined();
      expect(quest?.repeatable).not.toBe(true);
    }
  });

  test('shipModels_everyTierAboveZero_hasShopShips', () => {
    for (const tier of [1, 2, 3, 4, 5] as ShipTier[]) {
      expect(SHIP_MODELS.some((model) => model.tier === tier && model.acquisition.type === 'shop')).toBe(true);
    }
  });
});

describe('ship helpers', () => {
  test('getShipPrice_shopShip_returnsTierPrice', () => {
    const needle = getShipModel(12)!;
    expect(getShipPrice(needle)).toBe(SHIP_TIERS[needle.tier].price);
  });

  test('getShipPrice_starterOrQuestShip_returnsNull', () => {
    expect(getShipPrice(getShipModel(1)!)).toBeNull();
    expect(getShipPrice(getShipModel(17)!)).toBeNull();
  });

  test('getQuestRewardShip_questWithShip_returnsModel', () => {
    expect(getQuestRewardShip('c4_head_of_the_serpent')?.id).toBe(17);
    expect(getQuestRewardShip('c1_first_haul')).toBeUndefined();
  });

  test('getShipMultipliers_knownShip_returnsOnePlusPercent', () => {
    const multipliers = getShipMultipliers(16);
    expect(multipliers.hullStrength).toBeCloseTo(1.1, 10);
    expect(multipliers.shieldStrength).toBeCloseTo(1.05, 10);
    expect(multipliers.shipSpeed).toBe(1);
  });

  test('getShipMultipliers_unknownOrNullShip_returnsAllOnes', () => {
    for (const id of [null, undefined, 999]) {
      const multipliers = getShipMultipliers(id);
      expect(SHIP_STAT_KEYS.every((key) => multipliers[key] === 1)).toBe(true);
    }
  });

  test('getAvailableShipIds_ownedShips_addsStartersAndDropsUnknownIds', () => {
    expect(getAvailableShipIds([16, 999, 2])).toEqual([1, 2, 3, 4, 16]);
  });
});
