# CLAUDE.md — Dungeon Keeper (Phaser 3)

## Project Overview

Browser-based dungeon management sim inspired by Dungeon Keeper, built with Phaser 3 + TypeScript + Vite. Genre: strategy/simulation — the player is a dungeon overlord who digs rooms, attracts creatures, builds traps, and defends against hero raids. Target: modern browsers, no backend required (local state only for now).

## Architecture

- **Scene-based flow**: Boot → MainMenu → GameScene (primary) + UIScene (overlay)
- **Systems are decoupled from scenes** — GameScene owns system instances but systems don't import Phaser directly where possible (makes them testable). The one exception is that systems currently take `Phaser.Events.EventEmitter` for the event bus.
- **DungeonGrid is the source of truth** for map state — all room/trap placement goes through it
- **Game loop**: systems update each frame via `GameScene.update(time, delta)`
- **Data-driven design**: room types, creature stats, wave configs live in `/src/data/` as JSON — don't hardcode game balance values
- **CombatSystem uses `setSystems()`** to receive references to CreatureManager and HeroRaidSystem after construction (avoids circular dependency in constructors)

## Core Game Loop

1. Player digs tiles to carve out dungeon space (click on grid)
2. Player places rooms via the right-side room panel (click room button → click tile)
3. Creatures are attracted based on available rooms (spawn timer triggers on room placement)
4. Creatures have needs (hunger, tiredness, happiness) managed by CreatureManager's AI state machine
5. Periodic hero raids test the dungeon's defenses (first at 3 min, then every 2-4 min)
6. Gold is earned from mining and spent on rooms/traps
7. Dungeon heart has HP — heroes that reach it deal damage. Heart HP 0 = game over

## Commands

- `npm run dev` — start Vite dev server with hot reload (port 3000)
- `npm run build` — production build to /dist
- `npm run lint` — run ESLint
- `npm run format` — run Prettier
- `npm run typecheck` — run tsc --noEmit
- `npm run test` — run Vitest test suite
- `npm run test:watch` — run Vitest in watch mode

## Code Conventions

- All new files use TypeScript strict mode — no `any` types unless absolutely necessary with a `// TODO: type this` comment
- Use composition over inheritance for game entities — entities are data bags, systems operate on them
- Scenes are thin orchestrators — they wire up systems and handle input, they don't contain game logic
- All magic numbers go in constants or data files, never inline
- Use PascalCase for classes, camelCase for functions/variables, UPPER_SNAKE for constants
- Every system class has a single responsibility — if a system does two things, split it
- Grid coordinates use `{col, row}` objects, never bare x/y to avoid confusion with pixel coordinates
- Prefer interfaces over type aliases for object shapes in `/src/types/`

## Phaser-Specific Patterns

- Use Phaser.Scene lifecycle methods correctly: `init()` for data passing, `preload()` for assets, `create()` for setup, `update()` for game loop
- UIScene runs as a parallel scene overlaying GameScene — use `scene.launch()` not `scene.start()`
- Tilemaps: currently using image sprites with tinting for room types. Placeholder until real tilesets exist.
- Input: centralize input handling in GameScene, dispatch events to systems — don't scatter input listeners across systems
- Camera: GameScene has a scrollable/zoomable camera for the dungeon, UIScene camera is fixed
- Room placement mode: UIScene emits `PLACEMENT_MODE` event, GameScene enters placement mode showing highlight overlay

## Game Systems Reference

- **DungeonGrid** (`src/systems/DungeonGrid.ts`): 2D array of tile states (EARTH, DUG, ROOM, REINFORCED, DUNGEON_HEART). Source of truth for all spatial queries. Stored as flat array indexed by `col + row * width` for O(1) lookup. Provides: `getTile(coord)`, `dig(coord)`, `placeRoom(coord, roomType)`, `removeRoom(coord)`, `getNeighbors(coord)`, `findTilesWithRoom(roomType)`, `findWalkableTiles()`, `pathfind(start, end)`.
- **RoomManager** (`src/systems/RoomManager.ts`): Validates room placement against cost and tile state with multi-tile footprint support (`minSize` from room definitions). Tracks active rooms. Supports `sellRoom()` for 50% gold refund. Loads room definitions from JSON.
- **CreatureManager** (`src/systems/CreatureManager.ts`): Full AI state machine: IDLE → WANDERING → WORKING → EATING → SLEEPING → FIGHTING → FLEEING → DEAD. Needs system (hunger, tiredness, happiness). Payday timer every 60s. Spawn timers triggered by room placement. XP/leveling system. Movement along A* paths with speed-based interpolation.
- **ResourceManager** (`src/systems/ResourceManager.ts`): Tracks gold and mana. Provides `earn(type, amount, source)` and `spend(type, amount, purpose)` with event emission for UI updates.
- **CombatSystem** (`src/systems/CombatSystem.ts`): Auto-detects creatures and heroes within range every 500ms. Creates 1v1 combat pairings. Resolves combat rounds on a timer using damage formula: `attack * (1 - defense/(defense+50)) + random(-2, +2)`. Awards XP on kills. Guard room creatures have extended engagement range.
- **HeroRaidSystem** (`src/systems/HeroRaidSystem.ts`): Spawns hero waves on a timer (first at 3 min, then every 2-4 min). 30-second warning before each raid. Heroes pathfind to dungeon heart; dig through earth tiles (3s/tile) if path is blocked. Dungeon heart has HP (100). Waves scale by 15%/wave beyond defined waves. Every 5th wave includes a 3x-stats hero leader. Emits game:lost on heart destruction. **Trap awareness**: Heroes detect traps based on type-specific detection ranges (0-4 tiles base + 0.5/wave scaling). Rogues can DISARM traps (3s). Other hero types re-pathfind to avoid detected traps. 6 hero types: PEASANT, KNIGHT, WIZARD, THIEF, ROGUE, LORD.
- **TrapManager** (`src/systems/TrapManager.ts`): Manages trap lifecycle — placement validation (floor/wall/deployable/special), trigger detection (STEP/PROXIMITY/TIMED/MANUAL/INTERACT/PASSIVE), damage application with AoE, active effects (DOT/slow/freeze/fear/teleport/chain/alert), friendly fire, recharging. Uses spatial trapGrid for O(1) lookup. 12 trap types across 4 categories defined in `src/data/traps.json`. Save/load support via `loadState()`.
- **TrapComboSystem** (`src/systems/TrapComboSystem.ts`): Event-driven combo detection. Maintains a ring buffer of recent trap triggers. On each trigger, scans 8 combo definitions from `src/data/combos.json` for matches based on required traps, time windows, and target conditions. Emits `combo:triggered` with bonus effects. Combo popup in UIScene.
- **CraftingSystem** (`src/systems/CraftingSystem.ts`): FIFO crafting queue processed by Tinkerer creatures in Workshops. Craft speed scales with active tinkerers: `baseCraftTime / (1 + 0.3 × tinkererCount)`. No-workshop penalty: 3× craft time. Crafted traps go to trap inventory. Max 5 queue items per Workshop. Save/load via `loadQueue()`.
- **TrapUnlockManager** (`src/systems/TrapUnlockManager.ts`): Tracks trap unlock progression. Three unlock types: default (available from start), research (requires Library + mana + time), and condition-based (heroesDefeated count, wave reached). Research queue processed FIFO when Library exists. Unlock definitions in `src/data/unlocks.json`. Serialize/load support for save games.

## Creature AI State Machine

States: IDLE → WANDERING → WORKING → EATING → SLEEPING → FIGHTING → FLEEING → DEAD

- **IDLE**: Wait 2-3 seconds, check needs, then try to find work or wander
- **WANDERING**: Pick random walkable tile within 5 tiles, pathfind to it, go IDLE on arrival
- **WORKING**: At assigned room tile, periodically check needs (every 3s). Training rooms award XP
- **EATING**: Pathfind to nearest hatchery, eat for 2s, reset hunger, go IDLE
- **SLEEPING**: Pathfind to nearest lair, sleep for 4s, reset tiredness, go IDLE
- **FIGHTING**: Engaged by CombatSystem, waits for combat resolution
- **FLEEING**: Health < 25%, pathfind toward dungeon heart. Goes IDLE/SLEEPING on arrival
- **DEAD**: Removed from active creatures list next frame

Needs: hunger +1/s, tiredness +0.5/s. Thresholds at 60. Happiness drops without lair, when unpaid, during combat. At 0 happiness creature leaves.

## Pathfinding

- A* implementation in `/src/utils/pathfinding.ts` — pure function: `findPath(grid, gridWidth, gridHeight, start, end) → GridCoord[]`
- Only traverses DUG, ROOM, and DUNGEON_HEART tiles
- Grid utilities in `/src/utils/gridUtils.ts`: coordinate conversion, bounds checking, neighbor calculation
- DungeonGrid provides convenience `pathfind(start, end)` method
- **PathCache** (`src/utils/PathCache.ts`): Wraps A* with cache layer and request batching. Cache key: `"startCol,startRow-endCol,endRow"`. Full cache invalidation on GRID_CHANGED events. Batched async `requestPath()` processes up to 5 paths per frame to prevent frame spikes.

## State Management

- No external state library — game state lives in system classes
- Systems communicate via a shared `Phaser.Events.EventEmitter` (event bus)
- Events follow pattern: `'system:action'` (e.g., `'resource:earned'`, `'creature:spawned'`, `'raid:started'`)
- Event constants defined in `src/types/index.ts` as `EVENTS` object
- UI subscribes to events from systems — never polls
- Event bus is shared via `scene.registry` between GameScene and UIScene
- Systems also shared via registry: `resourceManager`, `dungeonGrid`, `roomManager`, `creatureManager`, `heroRaidSystem`, `soundManager`, `saveManager`, `trapManager`, `trapComboSystem`, `craftingSystem`, `trapUnlockManager`

## Performance Rules

- No object allocation in update loops — pre-allocate and reuse
- Use object pools for creatures, heroes, projectiles (Phaser.GameObjects.Group)
- Grid operations are O(1) lookup — the grid is a flat array indexed by `col + row * width`
- Profile before optimizing — don't prematurely optimize
- `findTilesWithRoom()` and `findWalkableTiles()` do full grid scans — fine for 50x50 but would need caching at larger sizes

## Asset Pipeline

- Placeholder art: using colored rectangles and circles generated in `BootScene.create()` until real art exists
- Room tiles use base `tile-room` texture with per-room-type color tinting
- All asset keys are defined as constants in `src/data/assetKeys.ts`
- Tilesets: 32x32 pixel tiles (standard for this type of game) — defined in `src/utils/gridUtils.ts` as `TILE_SIZE`
- Load all assets in `BootScene.preload()`, nowhere else
- Placeholder textures generated: `tile-earth` (brown), `tile-dug` (grey), `tile-room` (blue-grey), `tile-reinforced` (light grey), `tile-heart` (red), `creature-placeholder` (green circle), `hero-placeholder` (blue circle)

## Testing Strategy

- Systems are testable without Phaser — they take grid/state as input, return results
- Use Vitest for unit tests (already compatible with Vite)
- Test game balance by running simulations: spawn N creatures, run M raid waves, check outcomes
- Don't test Phaser rendering — test logic only

## Warnings and Gotchas

- Phaser's coordinate system: (0,0) is top-left, y increases downward
- Don't mix grid coordinates (col/row) with pixel coordinates (x/y) — always convert explicitly using `gridToPixel()` and `pixelToGrid()` helpers in `src/utils/gridUtils.ts`
- Phaser scenes are singletons by default — don't create multiple instances of the same scene
- Hot reload can break Phaser's WebGL context — if the screen goes black, hard refresh
- TypeScript strict mode will flag Phaser's own types sometimes — use type assertions sparingly with a comment explaining why
- Don't put game logic in UI components — UI reads state and emits input events, nothing more
- CombatSystem needs `setSystems()` called after construction — don't forget this when adding the system in GameScene.create()
- Room selling updates tile sprites in a 7x7 area scan around the click point to catch all multi-tile rooms
- Heroes dig through earth tiles at 3s/tile — reinforced tiles block them (they can't dig REINFORCED)

## Assumptions

- **Grid size**: Default dungeon is 50x50 tiles. This provides enough space for a full dungeon without performance issues from the tile sprite pool (~2500 sprites).
- **Dungeon heart position**: Placed at the center of the grid (25, 25) with a 3x3 cleared area around it.
- **Starting resources**: 500 gold, 100 mana. These are initial balance values subject to tuning.
- **Mining reward**: Digging a tile earns 10 gold. Subject to balance tuning.
- **Room placement**: Multi-tile rooms place their full `minSize` footprint from the origin tile. All tiles must be DUG state.
- **Save/Load**: SaveManager serializes game state to localStorage with 3 save slots. Auto-save every 60s to slot 0. Pause menu (ESC) provides Save/Load/Quit options.
- **Sound**: SoundManager wraps Phaser audio with event-driven sound effects. No-op when audio files aren't loaded. Mute toggle in UIScene. Drop audio files into public/assets/audio/ and load in BootScene.
- **Tests**: Vitest configured with 94 tests across 10 test files covering DungeonGrid, pathfinding, ResourceManager, CreatureManager, CombatSystem, SaveManager, TrapManager, TrapComboSystem, CraftingSystem, and TrapUnlockManager.
- **Phaser physics**: Arcade physics is enabled in config but not currently used. It's there for future creature/hero movement if needed.
- **Single-player only**: No multiplayer or networking considerations.

## Current State

All core gameplay systems are implemented and functional:
- **Grid & Rooms**: 50x50 grid with 8 room types, multi-tile placement, sell for 50% refund
- **Creature AI**: 8-state AI with needs system, XP/leveling, payday, spawn timers (7 creature types including Tinkerer and Ghost)
- **Combat**: Auto-detection, 1v1 pairings, damage formula with defense diminishing returns
- **Hero Raids**: Wave timer, pathfinding heroes, dungeon heart HP, wave scaling
- **Trap System**: 12 trap types (4 categories), placement validation, 6 trigger types, active effects (DOT/slow/freeze/fear/teleport/chain), friendly fire, recharging, combo detection (8 combos), Workshop crafting queue with Tinkerer speed bonuses. Full UI with tab toggle (Rooms/Traps), category-organized trap panel, crafting queue display, placement mode with range preview, direction selectors for wall/boulder traps, placed trap info popups with recharge/remove, visual indicators on grid, combo popups. Trap unlock progression (default/research/condition). Research via Library. Hero trap awareness AI with ROGUE hero disarming. Save/load integration for all trap state.
- **Infrastructure**: A* path caching with request batching, event-driven sound system (including trap sounds), save/load with localStorage and pause menu (version 2 format with traps), 94 Vitest unit tests across 10 files

## Implementation Decisions

- **Creature AI uses flat state machine, not hierarchical**: Each creature has a single `state` field and a switch-based update. Simpler to debug and extend. Utility-based AI considered but overkill for current scope.
- **Movement is grid-snapped with interpolation**: Creatures move tile-by-tile along A* paths, with `moveProgress` (0-1) tracking sub-tile position for smooth rendering. Speed is tiles-per-second from creature stats.
- **Needs thresholds at 60/100**: Hunger and tiredness trigger EATING/SLEEPING at 60. This gives creatures time to find food/lairs before maxing out. Happiness is a separate axis affected by pay, combat, and having a lair.
- **Payday every 60 seconds**: Creatures with nonzero salary get paid from the gold pool. Failure to pay drops happiness by 15 per missed payday — creatures leave relatively quickly if unpaid.
- **Spawn timer is 15 seconds**: When a room is placed that attracts a creature type, a 15-second timer starts. On expiry, one creature spawns at the nearest walkable tile to the map's top-center. Max creatures limited by lair tile count.
- **Combat uses damage formula `attack * (1 - defense/(defense+50))`**: This is a diminishing-returns formula — defense reduces damage but never eliminates it. Random +-2 adds variance without making fights unpredictable.
- **Guard room creatures have 2x engagement range**: They detect heroes at 4 tiles instead of 2. Non-guard creatures only fight heroes at distance <= 1 (adjacent).
- **Room placement stays in placement mode after placing**: Allows quick multi-placement of the same room type. ESC or right-click exits.
- **Sell refund is 50%**: Standard strategy game convention. Prevents exploit cycling.
- **Waves scale at 15% per wave beyond defined waves**: Late game generates infinite waves with incrementing hero count and stat multiplier. Every 5th wave's last hero is a LORD with 3x stats.
- **Heroes dig earth tiles at 3 seconds per tile**: If path to heart is blocked, heroes slowly carve through. They cannot dig reinforced tiles.
- **XP thresholds are exponential**: 0, 100, 250, 500, 1000, 2000, 3500, 5500, 8000, 11000. Leveling gives +10% HP, +5% attack, +5% defense. Max level 10.
- **Creature sprite tinting by state**: Green for eating, grey for sleeping, red for fighting. Simple visual feedback without needing animation sprites.
- **Toast system for notifications**: Wave warnings, raid results, and game over use a centered toast that auto-dismisses after 3 seconds.
- **Path cache invalidation is full-clear**: On any grid change, the entire path cache is cleared. Simple and correct — partial invalidation would be complex and error-prone for the current grid size.
- **Sound system is data-driven**: EVENT_SOUND_MAP maps game events to audio keys. Adding sounds requires only loading the audio file — no code changes to SoundManager.
- **Save format versioned**: SaveData includes a `version` field. Incompatible versions are rejected on load. Keeps saves forward-compatible as the format evolves.
- **Auto-save to slot 0**: Slot 0 is the auto-save slot, updated every 60 seconds during gameplay. Slots 1-2 are for manual saves.
- **Pause menu uses ESC toggle**: ESC key opens/closes the pause menu. When paused, all system updates are skipped but camera movement still works. If in placement mode, first ESC cancels placement, second opens pause menu.
- **Tests mock Phaser.Events.EventEmitter**: A minimal MockEventEmitter implements on/emit/off, cast as Phaser's type. This avoids importing Phaser in test environment while maintaining type safety.
- **Traps are a separate spatial layer, not tile state**: Traps don't modify TileData.state — they use a parallel `trapGrid[]` array. This keeps the dungeon grid simple and avoids conflicts with room placement. Floor/deployable/special traps go on DUG tiles; wall traps go on REINFORCED tiles.
- **Trap charges: -1 means unlimited**: Lava vents, alarm traps, mimic chests, and soul harvesters have infinite charges. Single-use traps (trapdoor, boulder) are DESTROYED after triggering. Multi-charge traps become DEPLETED and can be recharged for gold.
- **TrapComboSystem is purely event-driven**: No per-frame update. It subscribes to `trap:triggered` events and maintains a ring buffer of recent triggers. Combo detection runs on each new trigger, checking all 8 combo definitions against the buffer.
- **CraftingSystem uses FIFO queue**: Only the first item in the queue is processed each frame. Multiple Workshops increase max queue size (5 per workshop). Tinkerers reduce craft time by 30% each via `1 / (1 + 0.3 × count)`. Without a Workshop, crafting still works at 3× time with a penalty warning.
- **Tinkerer creature flees early**: Tinkerers are engineers, not fighters. They flee at 75% HP (vs normal 25%). Implemented via per-creature `fleeThreshold` field in creatures.json, looked up in `CreatureManager.applyDamage()`.
- **Boulder rolls in a straight line**: On trigger, the boulder checks tiles in its facing direction until hitting a wall (EARTH/REINFORCED). All enemies (and friendlies, since friendlyFire=true) in the path take damage.
- **Soul Harvester tracks recent kills**: Uses a timestamp array of nearby kills. When kills in a time window meet the threshold, it spawns a GHOST creature. Ghost is a proper creature type (30hp/12atk/2def/3spd, salary 0, attractedBy null).
- **Combo bonus effects are applied**: TrapManager subscribes to `combo:triggered` events and applies bonuses: damageMultiplier (retroactive bonus damage), durationExtend (extends active effects), vulnerabilityDebuff (new effect type increasing damage taken), creatureBuff (emits creature:buff for temporary stat boosts), rechargeAll (restores charges on depleted traps), resourceMultiplier (bonus mana for soul harvester), guaranteedSpawn (spawns ghost), immediateErupt (triggers lava vents). Vulnerability check integrated into triggerTrap damage calculation.
- **Hero INTERACT trap seeking**: THIEF and ROGUE heroes are attracted to INTERACT traps (e.g. mimic chest). When detected in range, they pathfind toward the trap instead of the dungeon heart.
- **Workshop cost increased to 800g**: Spec called for this. The Workshop now attracts TINKERER creature type (new) instead of being generic.
- **UIScene tab toggle**: Right panel switches between Rooms and Traps tabs. Tab switch cancels any active placement mode. Trap panel shows traps organized by category (floor/wall/deployable/special) with crafting queue and research queue displays below.
- **Trap button interaction**: Left-click queues crafting (if unlocked), right-click enters placement mode from inventory. Locked traps show unlock requirements; clicking initiates research for research-type unlocks.
- **Direction selector popup**: Wall traps and boulders show a centered popup with N/S/E/W buttons before entering placement mode. The facing direction is passed to TrapManager.placeTrap().
- **Trap visual indicators**: Placed traps render as colored rectangles on the grid at depth 5 (below creatures/heroes at 10). Color by state: green=READY, blue=COOLDOWN, grey=DEPLETED, red=TRIGGERED. Updated each frame in renderTraps().
- **Trap info popup**: Clicking a placed trap on the grid opens a centered info popup showing name, state, charges, damage dealt, triggers, kills. Depleted traps show a recharge button. All traps have a remove button.
- **TrapUnlockManager design**: Default traps (spike_trap, alarm_trap) available from start. Research traps require Library + mana cost + research time. Condition traps unlock on heroesDefeated or waveReached thresholds. Research queue is FIFO, pauses without Library.
- **Hero trap awareness**: Detection range = base (per type) + wave * 0.5. Peasant=0, Knight=1, Wizard=3, Thief=2, Rogue=4, Lord=2. Detection checks happen every movement update. Heroes re-pathfind to avoid detected traps. Only Rogues disarm (3s timer).
- **ROGUE hero type**: New hero added to waves 4+. Stats: 55hp/8atk/5def/3spd. Unique DISARMING state lets them destroy traps. Counter-play: guard rooms, multiple traps, expendable traps as decoys.
- **Save format v2**: Extends SaveData with optional `traps` field containing placedTraps, inventory, craftingQueue, unlocks, and comboStats. Backward-compatible — missing `traps` field is handled gracefully on load. Version bumped from 1 to 2.
- **Trap sound mappings**: 6 new sound event mappings added to SoundManager: trap_trigger, trap_crafted, trap_placed, trap_destroyed, trap_alarm (reuses sfx_alarm), and combo.
