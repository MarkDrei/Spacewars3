# Architecture Documentation (arc42)

**Spacewars Ironstrike**

Version: 1.0  
Date: October 24, 2025  
Status: Work in Progress

---

## Table of Contents

1. [Introduction and Goals](#1-introduction-and-goals)
2. [Constraints](#2-constraints)
3. [Context and Scope](#3-context-and-scope)
4. [Solution Strategy](#4-solution-strategy)
5. [Building Block View](#5-building-block-view)
6. [Runtime View](#6-runtime-view)
7. [Deployment View](#7-deployment-view)
8. [Crosscutting Concepts](#8-crosscutting-concepts)
9. [Architecture Decisions](#9-architecture-decisions)
10. [Quality Requirements](#10-quality-requirements)
11. [Risks and Technical Debt](#11-risks-and-technical-debt)
12. [Glossary](#12-glossary)

---

## 1. Introduction and Goals

### 1.1 Requirements Overview

> **External requirements document:** detailed functional requirements, the full feature overview, and future balancing scenarios are maintained in
> **[doc/functional-requirements.md](../functional-requirements.md)**.
> The arc42 sections below summarise the most architecturally relevant aspects only.

Spacewars Ironstrike is a 2D space exploration game built with Next.js 16, TypeScript, and React. Players navigate space, collect resources, upgrade their ships through a technology tree, and engage in battles.

**Key Features:**

- Real-time space navigation with HTML5 Canvas rendering
- Resource collection (iron) from asteroids, shipwrecks, and escape pods
- Technology research system with resource costs and build times
- Ship defense systems (hull, armor, shields) with regeneration
- Turn-based battle system between players
- Message notification system for game events
- English/German multilingual UI with persisted locale preference and localized server notifications
- Player inventory system (10×10 grid) with typed items (Commander)

### 1.2 Quality Goals

| Priority | Quality Goal        | Scenario                                                                 |
| -------- | ------------------- | ------------------------------------------------------------------------ |
| 1        | **Correctness**     | No race conditions or data corruption in concurrent operations           |
| 2        | **Performance**     | Sub-100ms response times for game actions; async message creation ~0.5ms |
| 3        | **Maintainability** | Clear separation of concerns; compile-time lock validation               |
| 4        | **Scalability**     | Efficient caching to minimize database load                              |

### 1.3 Stakeholders

| Role                 | Goal                                 | Contact          |
| -------------------- | ------------------------------------ | ---------------- |
| Game Developer       | Implement features without deadlocks | Development team |
| Players              | Smooth gameplay experience           | End users        |
| System Administrator | Monitor and maintain deployment      | Ops team         |

---

## 2. Constraints

### 2.1 Technical Constraints

- **Platform:** Next.js 16 with App Router
- **Language:** TypeScript (strict mode)
- **Database:** PostgreSQL (relational, ACID-compliant)
- **Lock System:** IronGuard TypeScript Locks for compile-time deadlock prevention
- **Runtime:** Node.js 24 LTS (`engines.node >= 24`, Docker `node:24-alpine`)
- **Deployment:** Docker, Vercel, Render (see configuration files)

### 2.2 Organizational Constraints

- Single-developer project
- Open-source development model
- Git-based version control (GitHub)

---

## 3. Context and Scope

### 3.1 Business Context

```mermaid
graph TB
    Browser["Browser<br/>(Player)"]
    Server["Spacewars Ironstrike Server<br/>(Next.js Application)"]
    DB["PostgreSQL Database"]

    Browser -->|HTTP Requests| Server
    Server -->|SQL Queries| DB

    style Browser fill:#e1f5ff
    style Server fill:#fff4e1
    style DB fill:#e8f5e9
```

### 3.2 Technical Context

- **Frontend:** React Server Components + Client Components
- **API:** Next.js API Routes (`/api/*`)
- **Internationalization:** `next-intl` with locale catalogs in `src/locales/*.json` and locale selection via the `NEXT_LOCALE` cookie
- **Rendering:** HTML5 Canvas for game visualization
- **State Management:** Server-side with cookie-based sessions (iron-session)

---

## 4. Solution Strategy

### 4.1 Core Architectural Decisions

1. **Compile-Time Deadlock Prevention:** Using IronGuard lock system to enforce strict lock ordering at compile time
2. **Four-Layer Caching:** Separate cache managers for different data domains with explicit dependency injection
3. **Repository Pattern:** Data access layer (repos) separate from business logic and caching
4. **Async-First Design:** Message creation is asynchronous with temporary IDs for immediate availability
5. **Session-Based Authentication:** HTTP-only cookies with iron-session for security

### 4.2 Technology Stack

| Layer          | Technology            | Purpose             |
| -------------- | --------------------- | ------------------- |
| Frontend       | React 19 + Next.js 16 | UI framework        |
| Backend        | Next.js API Routes    | RESTful endpoints   |
| Database       | PostgreSQL            | Persistent storage  |
| Internationalization | next-intl        | UI and server-side localization |
| Lock System    | IronGuard             | Deadlock prevention |
| Canvas         | HTML5 Canvas API      | Game rendering      |
| Authentication | iron-session          | Secure sessions     |
| PWA / Offline  | Serwist (`@serwist/turbopack`) | Service worker: precache build assets, runtime caching |

### 4.3 Responsive Navigation Strategy

**Context:** The application requires efficient navigation across multiple game pages (Home, Game, Factory, Research, Ship, Profile) while maintaining mobile-first design principles and providing contextual shortcuts for content-heavy pages.

**Solution:** A dual-navigation system that adapts to screen size and page context:

#### Desktop Navigation (>1280px)

- **Top Bar Navigation:** Traditional horizontal navbar with full page names and admin access
- **Implementation:** `Navigation.tsx` with responsive CSS media queries
- **Benefits:** Familiar desktop UX, full feature access, clear visual hierarchy

#### Mobile Navigation (≤1280px)

- **Bottom Tab Bar:** Fixed bottom navigation with icon-based shortcuts to main pages
- **Contextual Shortcut Bar:** Page-specific shortcuts above the bottom bar for quick access to scrollable sections
- **Implementation:** Conditional rendering based on `pathname` with smooth scrolling via `scrollIntoView()`

**Page-Specific Shortcuts:**

| Page     | Shortcuts                                 | Purpose                       |
| -------- | ----------------------------------------- | ----------------------------- |
| Home     | Battle, Messages, Progress, Defense, Tech | Dashboard sections navigation |
| Factory  | Queue, Defense, Projectile, Energy        | Build categories quick access |
| Research | Projectile, Energy, Defense, Ship, Spies  | Research tree navigation      |

**Key Design Decisions:**

1. **Progressive Enhancement:** Desktop gets full navigation; mobile gets optimized touch-friendly interface
2. **Context Awareness:** Shortcuts only appear on pages with scrollable content, reducing UI clutter
3. **Performance:** Hidden by default, conditionally rendered only on relevant pages
4. **Accessibility:** Smooth scrolling with `behavior: 'smooth'`, proper ARIA labels, keyboard navigation support
5. **Consistency:** Shared styling system with green accent colors matching the game's theme

**Benefits:**

- **Mobile UX:** Thumb-friendly bottom navigation with contextual shortcuts reduces scrolling fatigue
- **Desktop UX:** Traditional navigation maintains familiarity for larger screens
- **Scalability:** Easy to extend shortcuts to additional pages without affecting existing navigation
- **Maintainability:** Centralized in `Navigation.tsx` component with clear separation of concerns

## 5. Building Block View

See [Building Blocks - Cache Systems](./building-blocks-cache-systems.md) for detailed documentation of the cache managers.

### 5.1 Level 1: System Overview

```mermaid
graph TB
    subgraph Spacewars["Spacewars Application"]
        Router["Next.js App Router<br/>Pages & API Routes"]
        Engine["Game Engine<br/>(HTML5 Canvas)"]
        Cache["Cache Layer<br/>(IronGuard Locks)"]

        Router -.-> Engine
        Router -.-> Cache
        Engine -.-> Cache
    end

    DB[(PostgreSQL<br/>Database)]

    Cache -->|Persist| DB

    style Spacewars fill:#f9f9f9,stroke:#333,stroke-width:2px
    style Router fill:#61dafb
    style Engine fill:#ffd700
    style Cache fill:#90ee90
    style DB fill:#4169e1,color:#fff
```

### 5.2 Level 2: Cache and Repository Architecture

The application employs a layered architecture separating caching, business logic, and data access:

#### 5.2.1 Cache Layer (Four Independent Caches + One Derived Cache)

Five cache managers handle different data domains. Four are persistent singletons with explicit dependency injection; one is a runtime-only derived cache:

**UserBonusCache** (`src/lib/server/bonus/UserBonusCache.ts`)

- **Responsibility:** Pre-computed bonus multipliers derived from player level, commanders, research and the active ship model
- **Storage:** Map<userId, UserBonuses> (runtime-only, no DB persistence)
- **Lock Hierarchy:** No lock needed — `invalidate()` is synchronous Map.delete in single-threaded JS
- **Initialization:** Lazy per user; rebuilt on first `getBonuses()` call after invalidation
- **Key Features:** Sub-microsecond reads; invalidated on level-up, research completion, bridge changes and ship changes; lost on server restart (rebuilt lazily); depends on UserCache + InventoryService for recalculation, plus an optional `activeShipProvider` (wired in `main.ts` to `getActiveShipModelId`, reads the ship's `picture_id` from WorldCache under WORLD_LOCK, order 4 → 6)

**UserCache** (`src/lib/server/user/userCache.ts`)

- **Responsibility:** User data and username-to-ID mappings
- **Storage:** Map<userId, User> + Map<username, userId>
- **Lock Hierarchy:** USER_LOCK (3) → DATABASE_LOCK (4)
- **Initialization:** Explicit via `intialize2()` during server startup
- **Key Features:** Coordinates with WorldCache and MessageCache; dirty tracking for background persistence

**WorldCache** (`src/lib/server/world/worldCache.ts`)

- **Responsibility:** Authoritative game world state (space objects, boundaries)
- **Storage:** Single World instance
- **Lock Hierarchy:** WORLD_LOCK (2) → DATABASE_LOCK (10)
- **Initialization:** Explicit via `initializeWithWorld()` or `initializeFromDb()`
- **Key Features:** Save callback for dirty marking; delegates to worldRepo for persistence

**Level Information in WorldCache (Option B — Load on Initialisation)**

Player-ship `SpaceObject` entries carry a `level` field that is calculated once when the
WorldCache is loaded from the database (`loadWorldFromDb` in `worldRepo.ts`). The user's
`xp` value is fetched via a JOIN with the `users` table and the level is derived using
`calculateLevelFromXp()` from `@shared/utils/levelUtils`.

_Rationale for Option B:_ The level is a slowly-changing, non-critical value (changes
only when a research completes). Loading it once at startup (and when a new ship is added
to the world via registration) avoids per-request DB look-ups while still exposing accurate
level information to all clients. The worst-case staleness is bounded by the next server
restart or WorldCache re-initialisation.

_Consequences:_

- The `level` field on a `SpaceObject` may lag behind the true player level by up to one
  research cycle (minutes to hours).
- The server-side attack validation (`POST /api/attack`) uses the _UserCache_ (which always
  reflects the current level) as the authoritative source for the ±3-level range check.
- The client renderer uses the `level` provided in the world snapshot for visual coloring
  only; this small lag is acceptable for cosmetic purposes.

**MessageCache** (`src/lib/server/messages/MessageCache.ts`)

- **Responsibility:** User messages and notifications
- **Storage:** Map<userId, Message[]>
- **Lock Hierarchy:** MESSAGE_LOCK (8) → DATABASE_LOCK_MESSAGES (12)
- **Initialization:** Auto-initialize on first access (lightweight)
- **Key Features:** Async message creation with temporary negative IDs (~0.5ms); uses MessagesRepo for all DB operations

**BattleCache** (`src/lib/server/battle/BattleCache.ts`)

- **Responsibility:** Active battle state and combat data
- **Storage:** Map<battleId, Battle> + Map<userId, battleId>
- **Lock Hierarchy:** BATTLE_LOCK (2) → DATABASE_LOCK_BATTLES (13)
- **Initialization:** Explicit via `initialize()` during server startup
- **Key Features:** Starts battle scheduler; uses battleRepo for persistence

**Dependency Graph:**

```mermaid
graph TD
    MC[MessageCache<br/>Standalone]
    WC[WorldCache]
    UC[UserCache]
    BC[BattleCache]
    UBC[UserBonusCache<br/>Derived/Runtime-Only]
    IS[InventoryService<br/>Direct DB Access]

    WC -->|depends on| MC
    UC -->|depends on| WC
    UC -->|depends on| MC
    BC -->|depends on| UC
    BC -->|depends on| WC
    BC -->|depends on| MC
    UBC -->|reads user+level| UC
    UBC -->|reads bridge| IS

    style MC fill:#ffeb3b
    style WC fill:#4caf50,color:#fff
    style UC fill:#2196f3,color:#fff
    style BC fill:#f44336,color:#fff
    style UBC fill:#e1bee7,color:#000
    style IS fill:#b0bec5,color:#000
```

**Initialization Order (in main.ts):**

1. PostgreSQL connection established
2. World loaded from database
3. MessageCache initialized (standalone)
4. WorldCache initialized with world instance
5. UserCache initialized with WorldCache and MessageCache dependencies
6. BattleCache initialized with all cache dependencies

All caches are wired together explicitly during server startup (`main.ts`) via dependency injection. This enables:

- Clean separation of concerns (caching vs business logic)
- Testability (mock dependencies easily)
- Proper initialization order

#### 5.2.2 Repository Pattern (Data Access Layer)

Repositories provide a clean separation between caching/business logic and database operations:

**Purpose:**

- Single responsibility: Handle all direct database interactions for a specific domain
- SQL query execution and data transformation
- Type-safe database operations with lock context verification

**Repository Implementations:**

- **userRepo** (`src/lib/server/user/userRepo.ts`): User CRUD operations
- **worldRepo** (`src/lib/server/world/worldRepo.ts`): World state persistence
- **messagesRepo** (`src/lib/server/messages/messagesRepo.ts`): Message database operations
- **battleRepo** (`src/lib/server/battle/battleRepo.ts`): Battle state persistence
- **InventoryRepo** (`src/lib/server/inventory/InventoryRepo.ts`): Inventory grid persistence (upsert)

**Design Principles:**

- Cache-backed repos are called ONLY by their corresponding cache
- `InventoryRepo` is called ONLY by `InventoryService` (no cache layer – see §5.2.4)
- No business logic in repos (pure data access)
- Lock context passed via type parameters for compile-time safety
- Stateless (no instance state, mostly static methods or simple classes)

**Example Flow:**

```mermaid
sequenceDiagram
    participant API as API Route
    participant Cache as UserCache<br/>(Cache Layer)
    participant Repo as userRepo<br/>(Data Access)
    participant DB as PostgreSQL

    API->>Cache: Request user data
    Cache->>Cache: Check in-memory cache
    alt Cache hit
        Cache-->>API: Return cached data
    else Cache miss
        Cache->>Repo: Load from DB
        Repo->>DB: Execute SQL query
        DB-->>Repo: Return rows
        Repo-->>Cache: Transform to User object
        Cache->>Cache: Store in cache
        Cache-->>API: Return user data
    end
```

#### 5.2.4 Direct-Access Services (No Cache Layer)

Not all server-side subsystems require caching. Where data volumes are small, access frequency is low, or strong consistency is more important than latency, a **Service → Repo → DB** pattern without a cache is used.

**InventoryService** (`src/lib/server/inventory/InventoryService.ts`)

- **Responsibility:** Player item inventories – add, move, remove items; lazy initialisation
- **Storage:** `inventories` table (`user_id PK`, `inventory_data JSONB`, FK → `users`)
- **Lock:** `USER_INVENTORY_LOCK` (LOCK_5) – acquired internally by every public method
- **Repo:** `InventoryRepo` (upsert via `ON CONFLICT DO UPDATE`)
- **No cache:** reads and writes go directly to the database on every call
- **Error types:** `InventorySlotOccupiedError`, `InventorySlotEmptyError`, `InventorySlotInvalidError`, `InventoryFullError`
- **Access rule:** All callers use `InventoryService` exclusively; direct `InventoryRepo` calls are forbidden outside the service

```mermaid
sequenceDiagram
    participant API as API / Game Logic
    participant Svc as InventoryService
    participant Repo as InventoryRepo
    participant DB as PostgreSQL

    API->>Svc: addItem(userId, item, slot)
    Svc->>Svc: Acquire USER_INVENTORY_LOCK
    Svc->>Repo: getInventory(lockCtx, userId)
    Repo->>DB: SELECT inventory_data FROM inventories
    DB-->>Repo: Row (or empty)
    Repo-->>Svc: InventoryGrid (or null → create empty)
    Svc->>Svc: Validate slot, check occupancy
    Svc->>Repo: saveInventory(lockCtx, userId, grid)
    Repo->>DB: INSERT … ON CONFLICT DO UPDATE
    Svc-->>API: void (or throws typed error)
```

---

#### 5.2.5 Shared Patterns

All cache-backed services follow consistent patterns:

1. **Singleton Pattern:** Global instances stored in `globalThis`
2. **Write-Behind Persistence:** Updates modify cache immediately, background timer (30s) flushes dirty data
3. **Dirty Tracking:** Separate tracking per entity (users, world, battles, messages)
4. **IronGuard Locks:** Compile-time deadlock prevention through strict lock hierarchy
5. **Graceful Shutdown:** Stop timers, flush dirty data, wait for pending operations

**Design Rationale:**

- Separation ensures message/battle operations don't block user/world updates
- Different initialization strategies: heavy caches (User, World, Battle) initialized explicitly at startup; lightweight cache (Message) auto-initializes
- Repository pattern keeps database logic separate and testable

#### 5.2.6 Missions, Contacts and NPC Ships

Functional view: [Cap12: Missions, Contacts & NPC Ships](../functional-requirements.md#cap12-missions-contacts--npc-ships). All missions with a manual test procedure: [doc/quests.md](../quests.md) (generated by `npm run quest-doc`).

**Building blocks**

| Block | Location | Responsibility |
| ----- | -------- | -------------- |
| Definitions | `src/shared/quests/questDefinitions.ts`, `npcArchetypes.ts`, `locations.ts` | Static data: missions with prerequisites, stages, objectives and rewards; mission cargo; achievements; contacts and hostile archetypes with their orbits; locations. Display texts are not part of the definitions; they live in the `quests` namespace of the locale catalogues, keyed by id. |
| Quest engine | `src/shared/quests/questEngine.ts` | Pure functions without I/O: `acceptQuest`, `reportQuest`, `abandonQuest`, `applyQuestEvent` and the test-tool variants take a `PlayerQuestState` and a `QuestContext` (time, level, cargo hold, contacts in range, random source) and return the new state plus `QuestEffects` (cargo to add/remove, XP, iron, commander, notifications). Rule violations throw `QuestRuleError` with a code. |
| Views and texts | `questViews.ts`, `questTexts.ts`, `questMessages.ts` | Derive the display state of missions and achievements and render objective and notification texts from a translate function. Used by the server (notifications), the client (Missions page, tracker) and the document generator. |
| `QuestService` | `src/lib/server/quests/QuestService.ts` | Applies the engine to a player: loads player data and cargo, runs the rules, stores the result and hands out the effects. Entry points: `getOverview`, `accept`, `report`, `abandon`, `recordEvent` (harvest, battle result), `recordVisits` (world poll) and the admin test tools. |
| `QuestRepo` | `src/lib/server/quests/QuestRepo.ts` | Reads and writes `quest_progress` (one row per player, `PlayerQuestState` as JSONB). |
| Cargo helpers | `src/lib/server/inventory/cargo.ts` | Mission cargo in the inventory grid: one stack per cargo type, counting, adding, removing. |
| `NPCManager` | `src/lib/server/npc/NPCManager.ts` | In-memory singleton with the hostile ships of each player (generated from `HOSTILE_ARCHETYPES` and the player level), their orbit angles, defeat and respawn times and the ambush grace period. Not persisted; regenerated after a restart or a level change. |
| Ambush | `src/lib/server/npc/npcAmbush.ts` | Starts a battle with an aggressive NPC ship as the attacker. |
| API | `src/app/api/quests/route.ts`, `src/app/api/admin/quests/route.ts` | Player actions and developer test tools. A `QuestRuleError` is answered with `400`, the translated message and the rule code. |

**Sources of quest events**

- `POST /api/harvest` → `object_collected`
- Battle resolution (`resolveBattle` in `battleService.ts`) → `npc_defeated` or `pvp_won`
- `GET /api/world` → `recordVisits` with the ship position (location discovery and visit objectives), followed by the ambush check (`NPCManager.findAmbusher`), which only considers ship kinds returned by `getWantedArchetypes` for the player's mission state. Both are skipped while the player is in a battle; a failure is logged and the world is delivered regardless.

**World response**: `GET /api/world` appends the starbases, the player's visible hostile ships and the contacts to the cached space objects. Orbiting ships carry orbit centre, radius, angle and angular velocity, so the client continues the orbit between polls. Contact positions are a pure function of time (`contactPosition`), so server and client agree without stored state. The response also carries `questRevision` (the client reloads the mission state when it changes) and `ambush` when a battle was just started by an NPC.

**Locking in `QuestService`**: each phase takes its lock and releases it before the next one, so no two of these locks are held together:

1. USER_LOCK → WORLD_LOCK: level, locale, inventory size, ship position
2. USER_INVENTORY_LOCK: load mission state and inventory, run the engine, save both
3. USER_LOCK: XP and iron (iron is capped by the storage capacity)
4. Notifications through the message cache

The database is the source of truth for the mission state; the in-memory copy in `QuestService` only serves the world poll (`getState`). Mission state and inventory are stored in two statements, and the rewards follow in a separate phase; see [TechnicalDebt.md](../TechnicalDebt.md) ("Quest effects are not atomic").

**Persistence**: table `quest_progress (user_id PRIMARY KEY → users, data JSONB)`, created by `CREATE_TABLES` on new databases and by the migration `add_quest_progress_table` on existing ones.

Mission ships: a mission whose id is the `questId` of a ship model (`src/shared/ships.ts`) adds the ship id to `QuestEffects.ships` on its first completion; `QuestService` stores it in phase 3 (USER_LOCK) through `ShipService.grantShip`.

#### 5.2.7 Ship Models

Functional view: [Cap08_Feat003: Ship Models](../functional-requirements.md#cap08_feat003-ship-models). Balancing: [balancing-analysis.md](../balancing-analysis.md#ship-models).

| Block | Location | Responsibility |
| ----- | -------- | -------------- |
| Catalog | `src/shared/ships.ts` | `SHIP_MODELS` (one entry per ship picture: name, tier, acquisition `starter`/`shop`/`quest`, bonus percentages), `SHIP_TIERS` (price and bonus budget per tier) and pure helpers (`getShipMultipliers`, `getAvailableShipIds`, `getQuestRewardShip`). Used by server, client and the mission document generator. |
| `ShipService` | `src/lib/server/ships/ShipService.ts` | List (`getShipViews`), buy (`buyShip`), switch (`selectShip`), mission reward (`grantShip`), active model (`getActiveShipModelId`). Direct-access service without cache. |
| `ShipRepo` | `src/lib/server/ships/ShipRepo.ts` | Table `user_ships (user_id → users ON DELETE CASCADE, ship_id, acquired_at, PRIMARY KEY (user_id, ship_id))`. Starter ships are not stored. |
| API | `GET /api/ships`, `POST /api/ships/select`, `POST /api/starbase/buy-ship` | Errors carry a code from `SHIP_ERROR_CODES` (`src/shared/apiErrorCodes.ts`) that the client translates. |
| UI | `src/components/Ships/ShipCard.tsx`, Ship page (hangar), Starbase page (shipyard) | |

**Active model**: the model a player flies is the picture of the player's ship (`space_objects.picture_id`); there is no separate column. The flown model always counts as owned, so pictures chosen before ships had to be acquired stay usable; `selectShip` stores such a ship in `user_ships` before switching away. NPC users (`isNpcId`) get no ship bonus — their `picture_id` refers to `npc<id>.png`.

**Bonuses**: `UserBonusCache` multiplies `shipMultipliers` (1 + percent/100) into `maxShipSpeed` and the six weapon factors, and provides `defenseMultipliers` (level × ship) that `TechService.calculateMaxDefense` applies to hull, armor and shield.

**Locking**: all `ShipService` functions run under USER_LOCK (4); the space object is read or changed under WORLD_LOCK (6). Buying (iron check, `user_ships` insert, iron deduction) is serialized per player by USER_LOCK. Switching writes `picture_id` to the database directly (it is not part of the periodic position persistence), invalidates the user's bonuses and cuts hull, armor and shield to the new maximum.

**Persistence**: `user_ships` is created by `CREATE_TABLES` on new databases and by the migration `add_user_ships_table` (version 20) on existing ones.

---

## 6. Runtime View

### 6.1 User Login Flow

```mermaid
sequenceDiagram
    participant Player
    participant API as POST /api/login
    participant Session as iron-session
    participant Cache as UserCache
    participant Repo as userRepo
    participant DB as PostgreSQL

    Player->>API: POST credentials
    API->>API: Validate input
    API->>API: Acquire USER_LOCK
    API->>Cache: getUserByUsername()
    Cache->>Repo: Query user by username
    Repo->>DB: SELECT * FROM users
    DB-->>Repo: User row
    Repo-->>Cache: User object
    Cache-->>API: User with hashed password
    API->>API: bcrypt.compare(password)
    alt Valid credentials
        Note over Cache: getUserByUsername() already ran updateStats(now)<br/>and marked the user dirty (write-behind persistence)
        API->>Session: Set userId in session
        Session->>Session: Encrypt session cookie
        API-->>Player: 200 OK + session cookie
    else Invalid credentials
        API-->>Player: 400 Invalid credentials
    end

    Note over Cache,DB: Background persistence<br/>flushes dirty users<br/>every 30 seconds
```

### 6.2 Resource Collection Flow

```mermaid
sequenceDiagram
    participant Player
    participant API as POST /api/harvest
    participant UC as UserCache
    participant WC as WorldCache
    participant MC as MessageCache
    participant DB as PostgreSQL

    Player->>API: POST {objectId}
    API->>API: Validate session
    API->>API: Acquire USER_LOCK
    API->>API: Acquire WORLD_LOCK
    API->>UC: getUserByIdWithLock()
    UC-->>API: User object
    API->>WC: getWorldFromCache()
    WC-->>API: World with space objects

    API->>API: Calculate distance to object
    alt Object in range
        API->>API: Calculate iron gain
        API->>API: user.iron += ironGain
        API->>UC: Mark user as dirty
        API->>WC: world.collected(objectId)
        WC->>WC: Remove object, spawn new
        WC->>WC: Mark world as dirty

        par Async message creation
            API->>MC: sendMessageToUser()
            MC->>MC: Assign temp ID (-1, -2, ...)
            MC->>MC: Add to cache immediately
            MC-->>API: Return temp ID (~0.5ms)
            Note over MC: Async: Persist to DB<br/>with real ID
        end

        API-->>Player: Success + iron gained
    else Object out of range
        API-->>Player: 400 Object out of range
    end

    Note over UC,DB: Background persistence<br/>flushes dirty data<br/>every 30 seconds
```

---

## 7. Deployment View

```mermaid
graph TB
    subgraph Platform["Deployment Platform<br/>(Docker / Vercel / Render)"]
        subgraph App["Next.js Server (Node.js v22.17.0)"]
            Routes["API Routes<br/>(20+ endpoints)"]
            Pages["SSR/SSG Pages<br/>(Game, Login, Profile, etc.)"]
            Logic["Game Logic<br/>(Physics, Combat)"]
            Caches["Cache Layer<br/>(4 singleton caches)"]

            Routes --> Caches
            Pages --> Caches
            Logic --> Caches
        end

        DB[(PostgreSQL Database<br/>Persistent Storage)]

        Caches -->|Background<br/>Persistence| DB
    end

    style Platform fill:#f0f0f0,stroke:#333,stroke-width:2px
    style App fill:#fff,stroke:#666,stroke-width:1px
    style Routes fill:#61dafb
    style Pages fill:#90ee90
    style Logic fill:#ffd700
    style Caches fill:#ff9800
    style DB fill:#4169e1,color:#fff
```

**Deployment Options:**

- **Docker**: Full containerization with docker-compose.yml (includes PostgreSQL)
- **Vercel**: Serverless deployment with external PostgreSQL (requires connection pooling)
- **Render**: Container-based deployment with managed PostgreSQL
- **Self-hosted**: Any Node.js host with PostgreSQL access

**Process lifecycle** (`startServer()` in `src/lib/server/main.ts`, called from `src/instrumentation.ts`):

- **Startup:** `initializeServer()` checks the session secret and loads the caches while holding all locks. If it fails in production the process exits with code 1, so the process manager (Docker `restart: unless-stopped`) retries; Next.js would otherwise keep a server alive that answers every request with 500.
- **Shutdown:** on `SIGTERM`/`SIGINT` the handler from `src/lib/server/shutdown.ts` stops the battle scheduler and writes all cached state to the database (battles → users, world, messages → statistics), then exits with 0. A failed step does not stop the following steps; a failed step or a run longer than 8 s (Docker sends `SIGKILL` after 10 s) exits with 1. Each deployment recreates the container, so without this flush every deployment lost the changes since the last background persist (up to 30 s, statistics 60 s).
- **`NEXT_MANUAL_SIG_HANDLE=true`** (set in the `Dockerfile`): Next.js registers its own signal handlers that exit as soon as the HTTP server is closed, usually before the flush is done. The variable leaves signal handling to the application. Without it (`next dev`, `next start`) the flush is best effort. The HTTP server keeps accepting requests during the flush (a few ten milliseconds); changes made in that window are lost.

---

## 8. Crosscutting Concepts

### 8.1 Lock Ordering (IronGuard)

**Global Lock Hierarchy:**

```mermaid
graph TD
    L2[Level 2: BATTLE_LOCK<br/>Battle state operations]
    L4[Level 4: USER_LOCK<br/>User data access]
    L5[Level 5: USER_INVENTORY_LOCK<br/>Inventory read/write]
    L6[Level 6: WORLD_LOCK<br/>World state operations]
    L8[Level 8: MESSAGE_LOCK<br/>Message operations]
    L9[Level 9: CACHES_LOCK<br/>Cache management]
    L10[Level 10: DATABASE_LOCK_USERS<br/>User DB persistence]
    L11[Level 11: DATABASE_LOCK_SPACE_OBJECTS<br/>World DB persistence]
    L12[Level 12: DATABASE_LOCK_MESSAGES<br/>Message DB persistence]
    L13[Level 13: DATABASE_LOCK_BATTLES<br/>Battle DB persistence]

    L2 --> L4
    L4 --> L5
    L5 --> L6
    L6 --> L8
    L8 --> L9
    L9 --> L10
    L10 --> L11
    L11 --> L12
    L12 --> L13

    style L2 fill:#f44336,color:#fff
    style L4 fill:#2196f3,color:#fff
    style L5 fill:#673ab7,color:#fff
    style L6 fill:#4caf50,color:#fff
    style L8 fill:#ffeb3b
    style L9 fill:#9c27b0,color:#fff
    style L10 fill:#00bcd4,color:#fff
    style L11 fill:#8bc34a
    style L12 fill:#ff9800
    style L13 fill:#e91e63,color:#fff
```

**Lock Acquisition Rule:** Locks must be acquired in ascending order (2 → 4 → 6 → 8 → ...). IronGuard enforces this at compile time through TypeScript's type system. Attempting to acquire locks out of order results in a compilation error.

**Common Lock Patterns:**

- **User operations**: USER_LOCK → DATABASE_LOCK_USERS
- **World updates**: WORLD_LOCK → DATABASE_LOCK_SPACE_OBJECTS
- **Message creation**: MESSAGE_LOCK → DATABASE_LOCK_MESSAGES
- **Battle actions**: BATTLE_LOCK → USER_LOCK → DATABASE_LOCK_BATTLES
- **Harvest flow**: USER_LOCK → WORLD_LOCK → MESSAGE_LOCK (async)
- **Inventory operations**: USER_INVENTORY_LOCK (standalone – no other lock needed)
- **Mission actions** (`QuestService`): (USER_LOCK → WORLD_LOCK), then USER_INVENTORY_LOCK, then USER_LOCK — one after the other, see [5.2.6](#526-missions-contacts-and-npc-ships)
- **Ship actions** (`ShipService`): USER_LOCK → WORLD_LOCK; bonus recomputation after a switch extends USER_LOCK to USER_INVENTORY_LOCK and WORLD_LOCK one after the other, see [5.2.7](#527-ship-models)
- **Ambush**: BATTLE_LOCK → USER_LOCK → WORLD_LOCK, as for a player's attack

### 8.2 Caching Strategy

- **Write-Through:** Updates go to cache immediately, marked as dirty
- **Write-Behind:** Background persistence flushes dirty data every 30s
- **Flush on Shutdown:** `SIGTERM`/`SIGINT` write all dirty data before the process exits (see [Deployment View](#7-deployment-view))
- **Cache Invalidation:** Clear cache on schema changes or manual flush
- **TTL:** No time-based expiration (session-based lifecycle)
- **No-Cache (Direct DB):** Inventory data is read and written directly on every operation via `InventoryService → InventoryRepo`. No in-memory cache is maintained because inventory access frequency is low and strong consistency is preferred over latency.

### 8.3 Error Handling

- Database errors: Logged and propagated to API layer
- API routes: `handleApiError()` (`src/lib/server/errors.ts`) turns a thrown error into the JSON response. It logs only unexpected errors (non-`ApiError`, or `ApiError` with status ≥ 500). Rejected requests (401, 400, 429, malformed JSON) are not logged, so a client without a session cannot fill the log. A unique violation of the email index (`23505` on `idx_users_email`) is answered with 400 "Email already in use".
- Logging: no log line per request on polled endpoints and none per background persistence cycle; start, shutdown and errors are logged.
- Lock acquisition: Guaranteed by IronGuard (no deadlocks)
- Async failures: Message creation errors logged, message removed from cache

### 8.4 Time Multiplier (Turbo Mode)

**Purpose:** Admin/debug feature to accelerate all game-time-based calculations for rapid end-game testing without affecting real-time timestamps.

**Architecture:**

```mermaid
graph TB
    Admin["Admin Page UI<br/>(Preset & Custom Controls)"]
    API["Admin API Endpoint<br/>/api/admin/time-multiplier"]
    Service["TimeMultiplierService<br/>(In-Memory Singleton)"]
    Server["Server-Side Game Logic<br/>(Iron, Research, Builds,<br/>Defense, Battles, Physics)"]
    UserStats["/api/user-stats<br/>(Polling 5s)"]
    Client["Client-Side Hooks<br/>(Iron, Defense, Physics)"]

    Admin -->|POST multiplier + duration| API
    API -->|setMultiplier()| Service
    Service -->|getMultiplier()| Server
    Service -->|getStatus()| UserStats
    UserStats -->|timeMultiplier field| Client
    Client -->|Apply to predictions| Client

    style Admin fill:#e1f5ff
    style API fill:#fff4e1
    style Service fill:#ffcccc
    style Server fill:#ccffcc
    style UserStats fill:#ffffcc
    style Client fill:#e1f5ff
```

**Key Design Decisions:**

1. **Delta Multiplication Pattern:** Multiplies elapsed time deltas rather than creating a "virtual clock"

   ```typescript
   // Server: Multiply elapsed time before calculations
   const elapsed = now - this.last_updated;
   const gameElapsed =
     elapsed * TimeMultiplierService.getInstance().getMultiplier();
   // Use gameElapsed for calculations, update this.last_updated = now (real time)
   ```

2. **Two Time-Calculation Patterns:**
   - **Delta-based (iron, research, defense):** `gameElapsed = elapsed × multiplier`
   - **Absolute-timestamp (build queue):** `effectiveTime = duration / multiplier`

3. **Real Timestamps Preserved:** Database timestamps (`last_updated`, `defenseLastRegen`, `buildStartSec`) remain in real time for synchronization anchoring

4. **In-Memory Only:** No database persistence - multiplier state is ephemeral, resets on server restart

5. **Auto-Expiration:** Multiplier automatically resets to 1 after configured duration

6. **Client Synchronization:** Piggybacked on existing `/api/user-stats` polling (5s interval) to avoid additional API calls

7. **Module-Level State (Client):** Simple module-level variable instead of React Context to avoid complexity and re-render cascades

**Integration Points:**

- **User Stats:** `User.updateStats()`, `User.updateDefenseValues()` - Iron production, research progression, defense regeneration
- **Build Queue:** `TechService.processCompletedBuilds()`, `TechService.getBuildQueue()` - Build completion and time estimates
- **Battle System:** `battleScheduler.fireWeapon()` - Weapon cooldown calculations
- **Physics:** `updateObjectPosition()` and variants in `shared/physics.ts` - Object movement speed
- **Admin API:** `/api/admin/time-multiplier` (GET/POST) - Status retrieval and activation (admin-only: users 'a' and 'q')
- **Client Hooks:** `useUserStats`, `useDefenseValues`, `projectWorldData` (game render loop) - Client-side prediction and interpolation (see [8.7](#87-client-data-synchronization-polling))

**Behavioral Characteristics:**

- **Mid-Change Discontinuities:** Activating/deactivating multiplier during active operations (e.g., mid-build) causes instant completion or slowdown - documented as acceptable for admin/debug feature
- **Consistency:** All game systems accelerate uniformly - no selective acceleration
- **Backward Compatible:** Default parameter values ensure zero breaking changes for existing code

**Admin Access Control:**

- Restricted to developer accounts (username 'a' or 'q')
- Uses IronGuard LOCK_4 (USER_LOCK) for user lookup and authorization
- Authentication via iron-session
- Input validation: multiplier ≥ 1, duration > 0

**Implementation:**

- Service: `src/lib/server/timeMultiplier.ts` (138 lines)
- Admin API: `src/app/api/admin/time-multiplier/route.ts` (195 lines)
- Client Module: `src/lib/client/timeMultiplier.ts` (38 lines)
- Admin UI: `src/app/admin/page.tsx` (Time Multiplier section)
- Test Coverage: 113 new tests across all integration points

---

### 8.5 Game Page Layout & Canvas Safe Area

**Goal:** Full-screen canvas gameplay with a minimal, mobile-friendly control bar that never covers important canvas content.

#### Layout Structure

```
┌──────────────────────────────────┐  ← React AuthenticatedLayout
│  Top Navbar (Navigation links)   │  ← hidden on mobile (bottom bar instead)
├──────────────────────────────────┤
│                                  │
│   canvas-container (flex: 1)     │  ← fills all remaining height
│   #gameCanvas (absolute inset)   │  ← drawn at CSS w×h * devicePixelRatio
│                                  │
│  ┌── control-bar (absolute) ─┐   │
│  │  icon-bar  (48px fixed)   │   │  ← always visible
│  │  control-panel (0–200px)  │   │  ← expands when icon clicked
│  └───────────────────────────┘   │
└──────────────────────────────────┘
  [Mobile bottom navbar ~70px]      ← outside game-page, added by browser/nav
```

**Key rules:**

- `.game-page` uses `flex: column`, canvas container takes `flex: 1` (grows to fill).
- `.control-bar` is `position: absolute; bottom: 0` inside the canvas container — it floats over the canvas, so the canvas _does not resize_ when the panel expands or collapses.
- On mobile (≤1280px) the global navigation renders as a fixed bottom bar (~70px). The game page adds `margin-bottom: 70px` to stay clear of it.

#### Canvas Resize Strategy

The canvas buffer (`canvas.width` / `canvas.height`) is kept in sync with CSS rendered size via a `ResizeObserver` on the canvas container, multiplied by `devicePixelRatio` for HiDPI accuracy. Resizing only triggers when the container's physical size changes — not when the control panel opens/closes (since the canvas container size is unchanged).

#### Safe Area for Canvas Drawings

Certain drawings (crosshairs, coordinate labels) are rendered near the bottom of the canvas by `RadarRenderer`. They would be hidden under the control bar.

**Solution — dynamic safe-area offset:**

1. A second `ResizeObserver` watches `.control-bar`.
2. On every size change (panel expand/collapse) **and** on `window resize` (mobile navbar appearance), `GamePageClient` computes:
   ```
   safeAreaBottom = controlBar.height + max(0, window.innerHeight − controlBar.bottom)
   ```
   The second term captures space below the control bar (i.e. the mobile navbar) that is outside the game-page element.
3. This value (in CSS pixels) is passed via `Game.setSafeAreaBottom()` → `GameRenderer.setSafeAreaBottom()`, which converts it to world-scale units:
   ```
   worldUnits = cssPixels / (devicePixelRatio × worldScale)
   ```
4. `RadarRenderer` stores `safeAreaBottom` in world units and subtracts it from the bottom-edge Y coordinate when drawing crosshair lines and coordinate labels.

**Result:** Canvas is never resized for UI reasons; all rendering adapts in-place to the current control bar state and platform.

#### Renderer Stack

`GameRenderer` orchestrates all sub-renderers in order:

| Renderer               | Draws                         | Safe-area aware |
| ---------------------- | ----------------------------- | --------------- |
| `BackgroundRenderer`   | Star field                    | No              |
| `CollectiblesRenderer` | Asteroids, wrecks, pods       | No              |
| `ShipRenderer`         | Player & NPC ships            | No              |
| `StarbaseRenderer`     | Starbases                     | No              |
| `RadarRenderer`        | Crosshairs, coordinate labels | **Yes**         |

Only `RadarRenderer` needs the safe-area offset because it is the only renderer that intentionally draws at the canvas edges.

### 8.6 Internationalization & Locale Persistence

**Goal:** Provide localized UI text and player-facing server messages without locale-prefixed routes.

**Implementation:**

- `next.config.ts` enables `next-intl` through `createNextIntlPlugin("./src/i18n/request.ts")`.
- `src/i18n/routing.ts` defines the supported locales `en` and `de` with `localePrefix: 'never'`.
- `src/i18n/request.ts` resolves the active locale from the `NEXT_LOCALE` cookie, loads `src/locales/{locale}.json`, and `src/app/layout.tsx` injects the messages via `NextIntlClientProvider`.
- The app defines no Next.js proxy (formerly middleware): locale resolution is cookie-based, and next-intl's proxy-based routing would require locale-segmented routes that this app does not use.
- `src/components/Navigation/LocaleSwitcher.tsx` and `src/app/profile/ProfilePageClient.tsx` expose the language switcher in the Profile page.
- `POST /api/set-locale` updates the `NEXT_LOCALE` cookie and persists the authenticated player's `preferred_locale` in the `users` table.
- `src/lib/server/i18n/serverTranslations.ts` provides locale-aware translations for API routes and server-side services such as harvest messages, battle messages, build completions, and message summaries.

**Consequences:**

- UI pages and server-generated notifications stay synchronized to the same locale source.
- Language changes do not alter URLs because routing remains locale-neutral.
- Missing locale files or keys fall back to English instead of failing the request path.

### 8.7 Client Data Synchronization (Polling)

The client polls REST endpoints; there is no push channel. Rules that keep the request rate and
React render work low:

- **Shared stores, one poll per endpoint:** data used by several components is held in a
  module-level store read with `useSyncExternalStore` — `userStatsStore` (`/api/user-stats`) and
  `useFactoryDataCache` (`/api/build-status`). `createSharedPoller` (`src/lib/client/polling/`)
  runs one poll loop per store at the shortest interval any mounted consumer requested and stops
  when the last consumer unmounts. Concurrent refreshes share one request.
- **Hidden pages do not poll:** every server poll uses `startVisibilityAwarePolling`; ticks are
  skipped while `document.hidden` is true and data is refreshed immediately when the page becomes
  visible again.
- **Static data is loaded once:** the tech catalog (`/api/tech-catalog`) changes only with a
  deployment.
- **Adaptive intervals:** afterburner status every 1 s while burning, 10 s while refuelling;
  home-page defense values every 2 s during a battle, 10 s otherwise (values are extrapolated
  client-side in between).
- **Canvas animation without React:** `useWorldData` stores the server snapshot (every 3 s). The
  `Game` render loop projects it to the current time in each animation frame
  (`projectWorldData`, shared physics, always from the snapshot so no drift accumulates); React
  state changes only when server data arrives. NPC ships are interpolated by their renderer.

Measured on the preview deployment with Playwright (logged-in player, 2026-11-08): visible tab —
home 48, factory 30, game 38 API requests/min, 60 fps, 0 DOM mutations/s on the game page; hidden
tab — 0 requests in 30 s, all stores refresh immediately when the tab becomes visible again.

### 8.8 Security

**Session cookie** (`src/lib/server/session.ts`): the session is a stateless iron-session cookie (`spacewars-session`, 24 h) that contains only the user id. There is no server-side session store, so the cookie and its secret are the only proof of identity.

| Property | Value | Reason |
| --- | --- | --- |
| `httpOnly` | always | Not readable by scripts (XSS cannot steal it) |
| `secure` | production | HTTPS only |
| `sameSite` | `lax` | Not sent with cross-site POST/fetch requests. API routes parse the request body as JSON regardless of its `Content-Type`, so without this any website could trigger game or admin actions for a logged-in visitor (CSRF) |
| secret | `SESSION_SECRET` | `getSessionSecret()` rejects a missing, short (< 32 characters) or published placeholder secret in production; `initializeServer()` calls it, so a misconfigured server fails at startup. Development and tests fall back to a fixed development secret |

**Rate limits of the authentication endpoints** (`src/lib/server/rateLimit.ts`): fixed-window counters in the memory of the server process (`getAuthRateLimits()`, on `globalThis` like the caches). They are lost on restart and are not shared between processes; the application runs as one process, see [7. Deployment View](#7-deployment-view).

| Limiter | Key | Limit | Applied in |
| --- | --- | --- | --- |
| `loginByIp` | client address | 20 attempts / 5 min | `POST /api/login`, before the body is read |
| `loginFailuresByUsername` | username (lower case) | 100 failed attempts / 15 min, cleared by a successful login | `POST /api/login` |
| `registerByIp` | client address | 20 attempts / 60 min | `POST /api/register`, after input validation and before the bcrypt hash |
| `passwordResetByIp` | client address | 10 requests / 15 min | `POST /api/forgot-password`, `POST /api/reset-password` |
| `passwordResetByEmail` | email address (lower case) | 3 mails / 60 min, exceeded requests are answered with the normal success response | `POST /api/forgot-password` |
| `changePasswordFailuresByUser` | user id | 10 wrong current passwords / 15 min | `POST /api/change-password` |

- An exceeded limit throws `RateLimitError`; `handleApiError()` turns it into HTTP 429 with `code: RATE_LIMITED` (`src/shared/apiErrorCodes.ts`) and a `Retry-After` header. The login and profile pages show a translated message for this code.
- All checks run before the first cache or database access, so a limited request costs neither a lock nor a bcrypt comparison.
- **Client address:** `getClientIp()` uses the last entry of `X-Forwarded-For`. Traefik is the only proxy in front of the application and appends the address of its peer; earlier entries can be sent by the client and are ignored. Requests without the header (local development, tests) share the key `unknown`. Precondition: Traefik sees the real client address. This holds for IPv4. The Docker network of Traefik has no IPv6, so if the domain ever gets an AAAA record, all IPv6 clients arrive through Docker's userland proxy with the address of the bridge gateway and share one counter.
- **Trade-off of the limit per username:** it bounds password guessing from many addresses (at most 9 600 guesses per account and day), but several addresses together can lock a player out for up to 15 minutes. The limit is higher than what one address can reach within the window (60 attempts), so a single address cannot do that.
- Each limiter holds at most 10 000 keys of at most 100 characters; when it is full, expired entries and then the oldest entry are dropped.

**HTTP response headers** (`buildSecurityHeaders()` in `src/shared/securityHeaders.ts`, applied to all paths by `headers()` in `next.config.ts`; `X-Powered-By` is switched off):

| Header | Value | Reason |
| --- | --- | --- |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` | The game cannot be embedded in other websites (clickjacking: a hidden frame could make a visitor click "attack" or "sell"); no `<base>` or form redirection, no plugins. Script and connection rules are missing, see `doc/TechnicalDebt.md` |
| `X-Frame-Options` | `DENY` | Same as `frame-ancestors` for older browsers |
| `X-Content-Type-Options` | `nosniff` | Responses are only used as their declared type |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Other websites learn the origin, not the path or query (e.g. a reset token) |
| `Permissions-Policy` | camera, microphone, geolocation and payment disabled | The game uses none of them |
| `Strict-Transport-Security` | `max-age=15552000` (180 days), production builds only | Browsers use HTTPS only after the first visit. No `includeSubDomains`, so preview deployments and other services on subdomains are not affected |

**Tokens in emailed links** (`src/lib/server/user/linkToken.ts`): password reset and email verification tokens are 256 random bits. The token is only part of the link in the email; `users.password_reset_token` and `users.email_verification_token` hold its SHA-256 hash (`setPasswordResetToken()`, `setEmailVerificationToken()` hash before storing, the `consume…Token()` functions hash before comparing). Read access to the database (backup, dump) therefore does not allow taking over accounts. A fast hash is sufficient because the token cannot be guessed. Tokens are single-use and expire after 1 hour (reset) or 24 hours (verification).

---

## 9. Architecture Decisions

### 9.1 ADR-001: Separate Message Cache

**Context:** Initial design had messages in UserCache, causing lock contention.

**Decision:** Extract MessageCache as independent singleton.

**Consequences:**

- ✅ Message operations don't block user/world updates
- ✅ Simpler lock hierarchy for each domain
- ✅ Async message creation without affecting game performance
- ⚠️ Need to coordinate shutdown/flush between caches

### 9.2 ADR-002: IronGuard Lock System

**Context:** Custom lock system was error-prone and lacked compile-time validation.

**Decision:** Migrate to IronGuard for compile-time deadlock prevention.

**Consequences:**

- ✅ Impossible to create deadlocks (compile-time enforcement)
- ✅ Clear lock hierarchy documented in types
- ✅ Better IDE support with type hints
- ⚠️ Learning curve for lock context patterns

### 9.3 ADR-003: Async Message Creation

**Context:** Synchronous DB writes caused ~5-10ms delays per message.

**Decision:** Use temporary negative IDs with async persistence.

**Consequences:**

- ✅ ~0.5ms message creation time (10-20x faster)
- ✅ Messages immediately available in cache
- ⚠️ Need to handle ID mapping and race conditions
- ⚠️ Shutdown must wait for pending writes

### 9.5 ADR-005: Inventory Direct DB Access (No Cache)

**Context:** The inventory system stores per-player item grids that are rarely accessed (only when a player explicitly views or interacts with their inventory). Caching this data would add complexity without a meaningful latency benefit.

**Decision:** Use a `Service → Repo → DB` pattern without a cache layer. `InventoryService` acquires `USER_INVENTORY_LOCK` internally, reads and writes the `inventories` table directly via `InventoryRepo` on every call.

**Consequences:**

- ✅ Simple implementation – no dirty tracking, no background timer, no shutdown logic
- ✅ Always consistent – no risk of stale reads after a server restart
- ✅ Testable with a mock repo (no DB required for unit tests)
- ⚠️ Higher per-request DB latency (~5–15ms) compared to a cached path – acceptable given low access frequency

---

### 9.6 ADR-006: Cache Derived Bonus Values in UserBonusCache

**Context:** Game bonuses (derived from player level, commanders, and research) are needed frequently across multiple API endpoints (navigate, ship-stats, battle, harvest, etc.). Recalculating them on every request requires reading from UserCache and InventoryService, introducing unnecessary lock contention and latency. The bonus values are pure functions of existing source data — they contain no novel state that requires persistence.

**Decision:** Cache derived bonus values in a runtime-only `UserBonusCache` (`src/lib/server/bonus/UserBonusCache.ts`). The cache is:

- **Lazily initialised** per user — computed on first `getBonuses(userId)` call after invalidation or server start
- **Invalidated synchronously** on source data changes (level-up, research completion, bridge item changes) via `invalidateBonuses(userId)` — a plain `Map.delete()`, no lock needed in single-threaded JS
- **Not persisted** — purely runtime, lost on server restart (rebuilt lazily from existing source data)
- **Combination formula** — all bonus sources multiply: `finalValue = researchEffect × levelMultiplier × commanderMultiplier × shipMultiplier` (ship model of the flown ship; maximum hull, armor and shield use `levelMultiplier × shipMultiplier`)

**Consequences:**

- ✅ Sub-microsecond reads after first computation (simple Map lookup)
- ✅ No new lock level needed — recalculation reuses existing `USER_LOCK` (LOCK_4) and `USER_INVENTORY_LOCK` (LOCK_5) in valid order
- ✅ No schema changes — purely in-memory
- ✅ Stale for at most one request after an invalidating event (lazy rebuild on next read)
- ⚠️ Lost on server restart — users experience one slightly slower request while bonuses are rebuilt
- ⚠️ Stats without a `CommanderStatKey` (iron capacity, iron rate, defense regen) receive only level × research multiplier; no commander bonus

---

### 9.4 ADR-004: Transaction-Based Test Isolation

**Context:** Tests were interfering with each other due to shared database state. Manual cleanup in `initializeIntegrationTestServer()` was brittle and masked issues with background persistence escaping transaction boundaries.

**Decision:**

1. Wrap all integration tests in database transactions using `withTransaction()` helper
2. Automatic ROLLBACK after each test provides perfect isolation
3. Disable background persistence in test mode (synchronous persistence instead)
4. Use AsyncLocalStorage to propagate transaction context throughout test execution

**Implementation:**

- `withTransaction()` helper in `src/__tests__/helpers/transactionHelper.ts`
- AsyncLocalStorage for transaction context propagation
- `getDatabasePool()` export used by transaction helper to create isolated clients
- `TestAwareAdapter` in `database.ts` dynamically switches between global pool and active transaction client, ensuring singletons respect test isolation
- Cache modifications detect test mode and persist immediately instead of using timers
- Timer-based background persistence disabled when `NODE_ENV === 'test'`

**Consequences:**

- ✅ Perfect test isolation - no data pollution between tests
- ✅ No manual cleanup needed - automatic ROLLBACK handles everything
- ✅ Enables parallel test execution (future improvement)
- ✅ Tests are deterministic and reproducible
- ✅ Catches bugs where background persistence escapes transaction scope
- ⚠️ Test mode has slightly different code path (synchronous vs async persistence)
- ⚠️ Tests must use `withTransaction()` wrapper for proper isolation
- ⚠️ Seeded test data must be visible within transaction (handled by database initialization)

---

### 9.7 ADR-007: Level-Based Attack Range and Ship Name Colouring

**Context:** Players at wildly different levels fighting each other creates an unbalanced experience. A weaker player cannot win against a much stronger one, and a much stronger player gains nothing meaningful by attacking weaker opponents. Additionally, the client needs a quick visual cue about which nearby ships are attackable.

**Decision:**

1. **Attack range restricted to ±3 levels.** Only players whose level difference `|targetLevel - attackerLevel| ≤ 3` may initiate a battle.

2. **Dual enforcement (defence in depth):**
   - _Frontend_: `Game.handleAttack()` checks `isAttackAllowed()` before calling the API. This provides instant feedback without a server round-trip.
   - _Server_: `POST /api/attack` re-validates the level constraint using the authoritative UserCache levels. The frontend check can be bypassed (e.g. via direct API calls), so the server guard is mandatory.

3. **Ship name colour encodes threat level** (rendered by `OtherShipRenderer`):
   | Level difference | Colour | Meaning |
   |------------------|--------------|------------------------------------|
   | `< −3` | Gray | Too weak to attack (out of range) |
   | `−3` | Green | Weakest attackable opponent |
   | `0` | White | Same level |
   | `+3` | Red | Strongest attackable opponent |
   | `> +3` | Gray | Too strong to attack (out of range)|
   Intermediate values use smooth RGB interpolation between the anchor colours.

4. **Level data in WorldCache loaded via Option B** (see Section 5.2.1). The `SpaceObject` entries for player ships include a `level` field computed from `xp` at WorldCache load time. This value is used for rendering only; the server-side attack guard always reads from UserCache.

**Shared utility:** `calculateLevelFromXp`, `getShipNameColor`, and `isAttackAllowed` live in `src/shared/src/utils/levelUtils.ts` and are unit-tested in `src/__tests__/unit/shared/levelUtils.test.ts`.

**Consequences:**

- ✅ Balanced PvP — players only face opponents of similar strength
- ✅ Instant visual feedback via colour-coded names
- ✅ Server-side guard prevents circumvention
- ✅ Shared utility avoids logic duplication between client, server, and tests
- ⚠️ Rendered level may lag real level by up to one research cycle (cosmetic only)
- ⚠️ The ±3 threshold is hardcoded — changing it requires updating `isAttackAllowed` and the UI legend

---

## 10. Quality Requirements

### 10.1 Performance

| Metric                | Target  | Actual                     |
| --------------------- | ------- | -------------------------- |
| Message creation      | < 1ms   | ~0.5ms                     |
| User data load        | < 50ms  | ~10-20ms (cache hit: ~1ms) |
| Game action (harvest) | < 100ms | ~30-50ms                   |

**Lookup indexes** (`LOOKUP_INDEXES` in `src/lib/server/schema.ts`, created for existing databases by `applyLookupIndexMigration()`): `users (username)` for login and registration, `messages (recipient_id, created_at)` for the notification list, `battles (attacker_id, battle_start_time)` and `battles (attackee_id, battle_start_time)` for battle history and attack cooldowns. Without them these queries scan the whole table.

### 10.2 Reliability

- Zero deadlocks (guaranteed by IronGuard)
- Graceful degradation on DB errors
- Data consistency through dirty tracking

---

## 11. Risks and Technical Debt

See [TechnicalDebt.md](../TechnicalDebt.md) for current issues.

**Key Risks:**

1. **Cache Invalidation:** No distributed cache invalidation strategy
2. **Session Storage:** In-memory sessions don't survive restarts

---

## 12. Glossary

| Term                      | Definition                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| **IronGuard**             | TypeScript lock library with compile-time deadlock prevention                                    |
| **Dirty Tracking**        | Marking cached data as modified for background persistence                                       |
| **Temporary ID**          | Negative ID assigned to messages before DB insertion                                             |
| **Lock Hierarchy**        | Ordered sequence of locks that must be acquired in ascending order                               |
| **Commander**             | An inventory item that grants percentage-based bonuses to one to three ship stats                |
| **Inventory**             | A player's 10×10 item grid stored as JSONB in the `inventories` table                            |
| **Direct-Access Service** | A service that reads/writes the DB on every call with no in-memory cache (e.g. InventoryService) |
| **Notifications**         | System alerts for game events (formerly called "Messages" — use "Notifications" in new documentation) |
| **Mission**               | A task offered by a contact, with one or more steps, objectives and a reward. Called "quest" in code (`src/shared/quests/`, table `quest_progress`, `/api/quests`); the player-facing term is "Mission" |
| **Contact**               | A friendly NPC ship that offers missions and takes reports; visible to all players                |
| **Hostile ship**          | An NPC ship that can be fought. Exists once per player (`NPCManager`); aggressive kinds attack on their own while an active mission of the player targets them |
| **Archetype**             | A kind of hostile ship with orbit, strength, behaviour and respawn rule (`HOSTILE_ARCHETYPES`)    |
| **Location**              | A named place of the world with position and radius; can be discovered and be a mission objective |
| **Mission cargo**         | Inventory item of type `cargo` that belongs to a mission; stacked, not removable by the player    |
| **Ship model**            | A ship type a player can fly: picture, name, tier and stat bonuses (`SHIP_MODELS`). Not to be confused with the `ship_hull` tech (a defense item built in the factory) |
| **Hangar**                | The ship models a player owns: the four starter ships plus the entries in `user_ships`         |
| **Shipyard**              | The part of the starbase menu that sells ship models                                            |
| **Achievement**           | A counter with one or more thresholds (tiers); each tier pays XP once                             |
