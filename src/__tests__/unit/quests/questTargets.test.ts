import { describe, it, expect } from 'vitest';
import { buildQuestView } from '@/shared/quests/questViews';
import { getQuest } from '@/shared/quests/questDefinitions';
import { createInitialQuestState } from '@/shared/quests/questEngine';
import { currentQuestTarget, questTargetPosition } from '@/shared/quests/questTargets';
import { getLocation } from '@/shared/quests/locations';
import { contactPosition, getContact } from '@/shared/quests/npcArchetypes';
import type { CargoHold, QuestProgress } from '@/shared/quests/questTypes';

const NOW = 1_800_000_000_000;
const EMPTY_HOLD: CargoHold = { counts: {}, freeSlots: 16 };

function activeView(questId: string, stage: number, progress: number[]) {
  const quest = getQuest(questId)!;
  const state = {
    ...createInitialQuestState(),
    quests: {
      [questId]: { status: 'active', stage, progress, acceptedAt: NOW, completedAt: null, completions: 0 } as QuestProgress,
    },
  };
  return buildQuestView(state, quest, 5, EMPTY_HOLD);
}

describe('currentQuestTarget', () => {
  it('currentQuestTarget_openVisitObjective_targetsTheLocation', () => {
    expect(currentQuestTarget(activeView('side_tams_stash', 0, [0]))).toEqual({ kind: 'location', locationId: 'azure_drift' });
    expect(currentQuestTarget(activeView('side_tams_stash', 1, [0]))).toEqual({ kind: 'location', locationId: 'listening_post_tau' });
  });

  it('currentQuestTarget_defeatSpecificHostiles_targetsTheirHome', () => {
    expect(currentQuestTarget(activeView('c3_thin_the_herd', 0, [0]))).toEqual({ kind: 'location', locationId: 'ironstrike_station' });
  });

  it('currentQuestTarget_stepComplete_targetsTheContactToReportTo', () => {
    expect(currentQuestTarget(activeView('c3_thin_the_herd', 0, [3]))).toEqual({ kind: 'contact', contactId: 'halden' });
    expect(currentQuestTarget(activeView('side_tams_stash', 2, []))).toEqual({ kind: 'contact', contactId: 'tam' });
  });

  it('currentQuestTarget_objectiveWithoutPlace_hasNoTarget', () => {
    // Gathering ore samples happens anywhere; the report is not due yet
    expect(currentQuestTarget(activeView('side_tams_ore', 0, [1]))).toBeNull();
  });
});

describe('questTargetPosition', () => {
  it('questTargetPosition_location_isTheLocationCentre', () => {
    const { x, y } = getLocation('azure_drift');
    expect(questTargetPosition({ kind: 'location', locationId: 'azure_drift' }, NOW, 1)).toEqual({ x, y });
  });

  it('questTargetPosition_contact_isTheShipOnItsOrbitAtThatTime', () => {
    expect(questTargetPosition({ kind: 'contact', contactId: 'tam' }, NOW, 1)).toEqual(
      contactPosition(getContact('tam'), NOW, 1),
    );
  });
});
