/** Grid coordinate — always use col/row, never bare x/y to avoid confusion with pixels */
export interface GridCoord {
  col: number;
  row: number;
}

/** Pixel coordinate for rendering */
export interface PixelCoord {
  x: number;
  y: number;
}

/** Tile states in the dungeon grid */
export enum TileState {
  EARTH = 'EARTH',
  DUG = 'DUG',
  ROOM = 'ROOM',
  REINFORCED = 'REINFORCED',
  DUNGEON_HEART = 'DUNGEON_HEART',
}

/** Room type identifiers */
export enum RoomType {
  TREASURY = 'TREASURY',
  LAIR = 'LAIR',
  HATCHERY = 'HATCHERY',
  LIBRARY = 'LIBRARY',
  TRAINING_ROOM = 'TRAINING_ROOM',
  WORKSHOP = 'WORKSHOP',
}

/** Creature AI states */
export enum CreatureState {
  IDLE = 'IDLE',
  WORKING = 'WORKING',
  EATING = 'EATING',
  SLEEPING = 'SLEEPING',
  FIGHTING = 'FIGHTING',
  MOVING = 'MOVING',
}

/** Creature type identifiers */
export enum CreatureType {
  IMP = 'IMP',
  GOBLIN = 'GOBLIN',
  TROLL = 'TROLL',
  WARLOCK = 'WARLOCK',
  DARK_ELF = 'DARK_ELF',
}

/** Hero type identifiers */
export enum HeroType {
  PEASANT = 'PEASANT',
  KNIGHT = 'KNIGHT',
  WIZARD = 'WIZARD',
  THIEF = 'THIEF',
  LORD = 'LORD',
}

/** Trap type identifiers */
export enum TrapType {
  SPIKE = 'SPIKE',
  BOULDER = 'BOULDER',
  LIGHTNING = 'LIGHTNING',
}

/** Stats shared by creatures and heroes */
export interface CombatStats {
  health: number;
  maxHealth: number;
  attack: number;
  defense: number;
  speed: number;
}

/** Creature needs tracked by CreatureManager */
export interface CreatureNeeds {
  hunger: number;
  tiredness: number;
  pay: number;
}

/** Resource types */
export enum ResourceType {
  GOLD = 'GOLD',
  MANA = 'MANA',
}

/** A tile entry in the dungeon grid */
export interface TileData {
  state: TileState;
  roomType: RoomType | null;
  trapType: TrapType | null;
  explored: boolean;
}

/** Room definition from data file */
export interface RoomDefinition {
  type: RoomType;
  name: string;
  cost: number;
  size: { width: number; height: number };
  attractsCreature: CreatureType | null;
  description: string;
}

/** Creature definition from data file */
export interface CreatureDefinition {
  type: CreatureType;
  name: string;
  stats: CombatStats;
  attractedBy: RoomType;
  salary: number;
  description: string;
}

/** Wave definition from data file */
export interface WaveDefinition {
  waveNumber: number;
  heroTypes: HeroType[];
  count: number;
  delaySeconds: number;
  difficultyMultiplier: number;
}

/** Combat result from a fight resolution */
export interface CombatResult {
  attackerId: string;
  defenderId: string;
  damage: number;
  defenderDefeated: boolean;
}

/** Event names used across the game — pattern: 'system:action' */
export const EVENTS = {
  TILE_DUG: 'grid:tileDug',
  ROOM_PLACED: 'grid:roomPlaced',
  RESOURCE_EARNED: 'resource:earned',
  RESOURCE_SPENT: 'resource:spent',
  CREATURE_SPAWNED: 'creature:spawned',
  CREATURE_DIED: 'creature:died',
  HERO_SPAWNED: 'hero:spawned',
  HERO_DEFEATED: 'hero:defeated',
  RAID_STARTED: 'raid:started',
  RAID_ENDED: 'raid:ended',
  COMBAT_RESOLVED: 'combat:resolved',
} as const;
