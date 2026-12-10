import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import QuestTracker from '@/components/QuestTracker/QuestTracker';
import { createInitialQuestState } from '@/shared/quests/questEngine';
import type { QuestOverview, QuestProgress } from '@/shared/quests/questTypes';

// Keys instead of texts; parameters appended so the tests can see them
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) =>
    params ? `${key}(${Object.values(params).join(',')})` : key,
  useLocale: () => 'en',
}));

const NOW = 1_800_000_000_000;

function overviewWith(quests: Record<string, Pick<QuestProgress, 'stage' | 'progress'>>): QuestOverview {
  const state = createInitialQuestState();
  for (const [id, { stage, progress }] of Object.entries(quests)) {
    state.quests[id] = { status: 'active', stage, progress, acceptedAt: NOW, completedAt: null, completions: 0 };
  }
  return { state, level: 5, cargo: { counts: {}, freeSlots: 16 }, contactsInRange: [] };
}

function renderTracker(overview: QuestOverview, teleport: { available: boolean; ready: boolean }) {
  const onSetCourse = vi.fn();
  const onTeleport = vi.fn();
  render(
    <QuestTracker
      overview={overview}
      contactsInRange={[]}
      open
      onToggle={vi.fn()}
      onOpenMissions={vi.fn()}
      onSetCourse={onSetCourse}
      onTeleport={onTeleport}
      teleportAvailable={teleport.available}
      teleportReady={teleport.ready}
    />
  );
  return { onSetCourse, onTeleport };
}

describe('QuestTracker', () => {
  it('questTracker_stepWithTarget_courseAndTeleportUseTheTarget', () => {
    const { onSetCourse, onTeleport } = renderTracker(overviewWith({ side_tams_stash: { stage: 0, progress: [0] } }), {
      available: true,
      ready: true,
    });

    fireEvent.click(screen.getByText(/trackerCourse$/));
    fireEvent.click(screen.getByText(/trackerTeleport$/));

    expect(onSetCourse).toHaveBeenCalledWith({ kind: 'location', locationId: 'azure_drift' });
    expect(onTeleport).toHaveBeenCalledWith({ kind: 'location', locationId: 'azure_drift' });
  });

  it('questTracker_noTeleportResearch_showsOnlyTheCourseButton', () => {
    renderTracker(overviewWith({ side_tams_stash: { stage: 0, progress: [0] } }), { available: false, ready: false });

    expect(screen.getByText(/trackerCourse$/)).toBeInTheDocument();
    expect(screen.queryByText(/trackerTeleport$/)).toBeNull();
  });

  it('questTracker_noFullCharge_teleportButtonDisabled', () => {
    renderTracker(overviewWith({ side_tams_stash: { stage: 0, progress: [0] } }), { available: true, ready: false });

    expect(screen.getByText(/trackerTeleport$/).closest('button')).toBeDisabled();
  });

  it('questTracker_stepWithoutPlace_showsNoTargetButtons', () => {
    renderTracker(overviewWith({ side_tams_ore: { stage: 0, progress: [1] } }), { available: true, ready: true });

    expect(screen.queryByText(/trackerCourse$/)).toBeNull();
  });

  it('questTracker_readyToReport_namesTheContactUntranslated', () => {
    renderTracker(overviewWith({ side_tams_stash: { stage: 2, progress: [] } }), { available: true, ready: true });

    expect(screen.getByText('trackerReady(Tam)')).toBeInTheDocument();
  });
});
