# CLAUDE.md — Dungeon Keeper (Phaser 3)

## Project Overview

Browser-based dungeon management sim inspired by Dungeon Keeper, built with Phaser 3 + TypeScript + Vite. Genre: strategy/simulation — the player is a dungeon overlord who digs rooms, attracts creatures, builds traps, and defends against hero raids. Target: modern browsers, no backend required (local state only for now).

## Architecture

- **Scene-based flow**: Boot → MainMenu → GameScene (primary) + UIScene (overlay)
- **Systems are decoupled from scenes** — GameScene owns system instances but systems don't import Phaser directly where possible (makes them testable). The one exception is that systems currently take `Phaser.Events.EventEmitter` for the event bus.
- **DungeonGrid is the source of truth** for map state — all room/trap placement goes through it
- **Game loop**: systems update each frame via `GameScene.update(time, delta)`
- **Data-driven design**: room types, creature stats, wave configs live in `/src/data/` as JSON — don't hardcode game balance values

## Core Game Loop

1. Player digs tiles to carve out dungeon space (click/drag on grid)
2. Player places rooms (treasury, lair, hatchery, library, etc.)
3. Creatures are attracted based on available rooms
4. Creatures have needs (food, sleep, pay) managed by CreatureManager
5. Periodic hero raids test the dungeon's defenses
6. Gold is earned from mining and spent on rooms/traps
7. Win/lose conditions per level (or sandbox mode)

## Commands

- `npm run dev` — start Vite dev server with hot reload (port 3000)
- `npm run build` — production build to /dist
- `npm run lint` — run ESLint
- `npm run format` — run Prettier
- `npm run typecheck` — run tsc --noEmit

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
- Tilemaps: use Phaser's built-in Tilemap system for the dungeon grid — don't roll a custom renderer. Currently using image sprites as a placeholder until tilesets are created.
- Input: centralize input handling in GameScene, dispatch events to systems — don't scatter input listeners across systems
- Camera: GameScene has a scrollable/zoomable camera for the dungeon, UIScene camera is fixed

## Game Systems Reference

- **DungeonGrid** (`src/systems/DungeonGrid.ts`): 2D array of tile states (EARTH, DUG, ROOM, REINFORCED, DUNGEON_HEART). Source of truth for all spatial queries. Stored as flat array indexed by `col + row * width` for O(1) lookup. Provides: `getTile(coord)`, `dig(coord)`, `placeRoom(coord, roomType)`, `getNeighbors(coord)`, `reinforce(coord)`, `placeTrap(coord, trapType)`.
- **RoomManager** (`src/systems/RoomManager.ts`): Validates room placement against cost and tile state, tracks active rooms, loads room definitions from JSON.
- **CreatureManager** (`src/systems/CreatureManager.ts`): Spawns creatures based on room availability, runs simple AI state machine (IDLE → WORKING → EATING → SLEEPING → FIGHTING), tracks needs (hunger, tiredness, pay).
- **ResourceManager** (`src/systems/ResourceManager.ts`): Tracks gold and mana. Provides `earn(type, amount, source)` and `spend(type, amount, purpose)` with event emission for UI updates.
- **CombatSystem** (`src/systems/CombatSystem.ts`): Resolves creature vs hero fights using stat comparison + randomness (0.8-1.2 multiplier). Emits results for UI/sound.
- **HeroRaidSystem** (`src/systems/HeroRaidSystem.ts`): Spawns hero waves on a timer based on wave definitions in JSON. Heroes pathfind to dungeon heart. Escalating difficulty via `difficultyMultiplier`.

## Pathfinding

- A* implementation in `/src/utils/pathfinding.ts` — pure function: `findPath(grid, gridWidth, gridHeight, start, end) → GridCoord[]`
- Only traverses DUG, ROOM, and DUNGEON_HEART tiles
- Grid utilities in `/src/utils/gridUtils.ts`: coordinate conversion, bounds checking, neighbor calculation
- TODO: Cache paths when grid hasn't changed — invalidate cache on dig/build events

## State Management

- No external state library — game state lives in system classes
- Systems communicate via a shared `Phaser.Events.EventEmitter` (event bus)
- Events follow pattern: `'system:action'` (e.g., `'resource:earned'`, `'creature:spawned'`, `'raid:started'`)
- Event constants defined in `src/types/index.ts` as `EVENTS` object
- UI subscribes to events from systems — never polls
- Event bus is shared via `scene.registry` between GameScene and UIScene

## Performance Rules

- No object allocation in update loops — pre-allocate and reuse
- Use object pools for creatures, heroes, projectiles (Phaser.GameObjects.Group)
- Grid operations are O(1) lookup — the grid is a flat array indexed by `col + row * width`
- Profile before optimizing — don't prematurely optimize

## Asset Pipeline

- Placeholder art: using colored rectangles and circles generated in `BootScene.create()` until real art exists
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
- The `ResourceManager.earn()` call in `GameScene.handleDigClick()` currently uses a type assertion for the resource type string — this should be refactored to use the `ResourceType` enum properly

## Assumptions

- **Grid size**: Default dungeon is 50x50 tiles. This provides enough space for a full dungeon without performance issues from the tile sprite pool (~2500 sprites).
- **Dungeon heart position**: Placed at the center of the grid (25, 25) with a 3x3 cleared area around it.
- **Starting resources**: 500 gold, 100 mana. These are initial balance values subject to tuning.
- **Mining reward**: Digging a tile earns 10 gold. Subject to balance tuning.
- **Room placement**: Currently places rooms on single tiles. Multi-tile room placement (using the `size` field from room definitions) is a TODO.
- **No save/load**: Game state is ephemeral — refreshing loses all progress. Save/load is a future feature.
- **No sound**: Audio keys are defined but no audio files are loaded or played yet.
- **No Vitest config**: Test runner is listed in the strategy but not yet set up in package.json. Will need `vitest` as a dev dependency and a test script.
- **Phaser physics**: Arcade physics is enabled in config but not currently used. It's there for future creature/hero movement if needed.
- **Single-player only**: No multiplayer or networking considerations.
