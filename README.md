# Dungeon Keeper (Phaser 3)

A browser-based dungeon management sim inspired by Dungeon Keeper, built with Phaser 3, TypeScript, and Vite.

![Screenshot placeholder — replace with actual screenshot](public/assets/ui/.gitkeep)

## Quick Start

```bash
# Install dependencies
npm install

# Start development server (opens at http://localhost:3000)
npm run dev

# Production build
npm run build
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server with hot reload |
| `npm run build` | Type-check and build for production |
| `npm run typecheck` | Run TypeScript compiler checks |
| `npm run lint` | Run ESLint on source files |
| `npm run format` | Format code with Prettier |

## Project Structure

```
src/
  main.ts              # Entry point, Phaser game config
  scenes/              # Phaser scenes (boot, menu, gameplay, UI overlay)
  systems/             # Core game systems (dungeon grid, creatures, rooms, combat)
  entities/            # Game entity data classes (creature, hero, trap, room)
  data/                # Static game data as JSON (room defs, creature stats, waves)
  ui/                  # UI components (HUD, menus, tooltips)
  utils/               # Helpers (A* pathfinding, grid math)
  types/               # Shared TypeScript interfaces and enums
public/
  assets/              # Sprites, tilesets, audio, UI art
```

## How to Play

1. **Dig** — Click on brown earth tiles to carve out your dungeon
2. **Build** — Place rooms to attract creatures and generate resources
3. **Defend** — Position traps and manage creatures to fend off hero raids
4. **Expand** — Earn gold from mining, spend it on bigger and better rooms

Use **WASD** or **arrow keys** to scroll the camera. **Mouse wheel** to zoom.

## Extending the Game

### Adding a new room type

1. Add an entry to `src/data/rooms.json` with the room's type, name, cost, size, and attracted creature
2. Add the room type to the `RoomType` enum in `src/types/index.ts`
3. The RoomManager will pick it up automatically from the JSON data

### Adding a new creature type

1. Add an entry to `src/data/creatures.json` with stats, attracted-by room, and salary
2. Add the creature type to the `CreatureType` enum in `src/types/index.ts`
3. Add a placeholder texture in `BootScene.ts` or supply a real sprite

### Adding a new hero raid wave

1. Add an entry to `src/data/waves.json` with hero types, count, delay, and difficulty multiplier

## Tech Stack

- **[Phaser 3](https://phaser.io/)** — 2D game framework with WebGL/Canvas rendering
- **[TypeScript](https://www.typescriptlang.org/)** — Strict mode for type safety
- **[Vite](https://vitejs.dev/)** — Fast dev server and bundler
- **[ESLint](https://eslint.org/)** + **[Prettier](https://prettier.io/)** — Code quality and formatting

## License

MIT
