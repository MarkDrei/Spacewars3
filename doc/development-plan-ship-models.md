# Development Plan: Ship Models (Hangar, Shipyard, Mission Ships)

Branch: `feature/ship-models` (based on `feature/npc-quests`, because three ships are mission rewards).

## Goal

Ships are no longer free pictures. Every ship picture is a ship model with a name, a tier and stat
bonuses that fit its look (bulky → defense, slim → speed, many guns → projectile weapons, glowing →
energy weapons). Four starter ships are available from the start; the others are bought at the
starbase shipyard or earned in missions. Owned ships can be switched at any time outside battles.

## Where to look

| What | Where |
| --- | --- |
| Catalog (names, tiers, prices, bonuses) | `src/shared/ships.ts` |
| Values and rationale | [balancing-analysis.md, Ship Models](./balancing-analysis.md#ship-models) |
| Requirements | [functional-requirements.md, Cap08_Feat003](./functional-requirements.md#cap08_feat003-ship-models), Cap03_Feat005_Req005, Cap12_Feat004_Req006, Cap01_Feat005 |
| Architecture | [arc42, 5.2.7](./architecture/arc42-architecture.md#527-ship-models), ADR-006 |
| Known limitations | [TechnicalDebt.md](./TechnicalDebt.md) (entries of 2026-12-10) |
| Texts | `ships` namespace in `src/locales/en.json` and `de.json` |

## Completed

- [x] Catalog of 31 ship models: 4 starters (tier 0), 24 shop ships (tiers 1–5), 3 mission ships
- [x] Table `user_ships` with migration (version 20), `ShipRepo`, `ShipService`
- [x] Ship bonuses in `UserBonusCache` (speed, six weapon factors, defense multipliers for max hull/armor/shield); `TechService.calculateMaxDefense` takes per-stat multipliers
- [x] API: `GET /api/ships`, `POST /api/ships/select`, `POST /api/starbase/buy-ship`; `/api/update-ship-picture` removed
- [x] Ship page: hangar and locked ships with how to get them; Starbase page: shipyard
- [x] Mission rewards: Wanderer (“Lost and Found”), Specter (“Rogue Signals”), Serpent (“Head of the Serpent”); shown on the mission card, message on completion, `doc/quests.md` regenerated
- [x] Existing players keep the ship they fly (always counts as owned, stored when switching away)
- [x] Tests: catalog (pictures ↔ models, budgets, mission references, price ≤ storage), bonus cache, quest engine, ShipCard UI, API early exits (unit), buy/switch/grandfathering/defense cap/battle lock/mission reward (integration)
- [x] Documentation: functional requirements, arc42, balancing, technical debt

## Open

- [ ] Review by Mark: names, stats per picture, prices and budgets (see “Open balancing decisions” in the balancing document)
- [ ] Developer test tool to grant ships (TechnicalDebt)
