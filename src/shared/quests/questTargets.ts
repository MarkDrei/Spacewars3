// ---
// Where the current step of a mission takes place: the target the player can set course for or
// teleport to from the mission tracker.
// ---

import { getLocation, type LocationId } from './locations';
import { contactPosition, getContact, HOSTILE_ARCHETYPES, type ContactId } from './npcArchetypes';
import type { QuestView } from './questViews';

export type QuestTarget =
  /** A place: a location to visit, or the home of the hostiles to defeat. */
  | { kind: 'location'; locationId: LocationId }
  /** The contact to report to; their ship orbits its home, so the position depends on the time. */
  | { kind: 'contact'; contactId: ContactId };

/**
 * Target of the current step of an active mission: the first open objective that takes place at a
 * known position, otherwise the contact to report to once the step is complete. Objectives without
 * a fixed place (collecting anywhere, defeating any ship, gathering cargo) have no target.
 */
export function currentQuestTarget(view: QuestView): QuestTarget | null {
  for (const { objective, done } of view.objectives) {
    if (done) continue;
    if (objective.type === 'visit') return { kind: 'location', locationId: objective.locationId };
    if (objective.type === 'defeat' && objective.target !== 'any') {
      return { kind: 'location', locationId: HOSTILE_ARCHETYPES[objective.target].home };
    }
  }
  if (view.readyToReport && view.reportTo) return { kind: 'contact', contactId: view.reportTo };
  return null;
}

/** World position of a target at `nowMs` (contacts move on their orbit). */
export function questTargetPosition(
  target: QuestTarget,
  nowMs: number,
  timeMultiplier: number
): { x: number; y: number } {
  if (target.kind === 'location') {
    const { x, y } = getLocation(target.locationId);
    return { x, y };
  }
  return contactPosition(getContact(target.contactId), nowMs, timeMultiplier);
}
