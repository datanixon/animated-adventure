import { GridCoord, TileData, TileState, RoomType, TrapType, EVENTS } from '../types';
import { coordToIndex, isInBounds, getCardinalNeighbors } from '../utils/gridUtils';
import { PathCache } from '../utils/PathCache';

/** Default dungeon dimensions */
const DEFAULT_WIDTH = 50;
const DEFAULT_HEIGHT = 50;

/** Dungeon heart position (center of map) */
const HEART_COL = 25;
const HEART_ROW = 25;

/**
 * DungeonGrid — source of truth for all map state.
 * 2D grid stored as a flat array indexed by col + row * width for O(1) lookup.
 */
export class DungeonGrid {
  readonly width: number;
  readonly height: number;
  private tiles: TileData[];
  private eventEmitter: Phaser.Events.EventEmitter;
  private pathCache: PathCache;

  constructor(eventEmitter: Phaser.Events.EventEmitter, width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT) {
    this.width = width;
    this.height = height;
    this.eventEmitter = eventEmitter;
    this.tiles = [];

    this.initializeGrid();

    this.pathCache = new PathCache(
      () => this.tiles,
      this.width,
      this.height,
      this.eventEmitter,
    );
  }

  private initializeGrid(): void {
    this.tiles = new Array(this.width * this.height);
    for (let row = 0; row < this.height; row++) {
      for (let col = 0; col < this.width; col++) {
        const index = coordToIndex({ col, row }, this.width);
        this.tiles[index] = {
          state: TileState.EARTH,
          roomType: null,
          trapType: null,
          explored: false,
        };
      }
    }

    this.carveStartingArea();
  }

  private carveStartingArea(): void {
    for (let row = HEART_ROW - 1; row <= HEART_ROW + 1; row++) {
      for (let col = HEART_COL - 1; col <= HEART_COL + 1; col++) {
        const index = coordToIndex({ col, row }, this.width);
        this.tiles[index] = {
          state: TileState.DUG,
          roomType: null,
          trapType: null,
          explored: true,
        };
      }
    }
    const heartIndex = coordToIndex({ col: HEART_COL, row: HEART_ROW }, this.width);
    this.tiles[heartIndex].state = TileState.DUNGEON_HEART;
  }

  /** Get tile data at a grid coordinate. Returns null if out of bounds. */
  getTile(coord: GridCoord): TileData | null {
    if (!isInBounds(coord, this.width, this.height)) return null;
    return this.tiles[coordToIndex(coord, this.width)];
  }

  /** Get the raw tile array (for pathfinding and rendering) */
  getTiles(): readonly TileData[] {
    return this.tiles;
  }

  /** Dig a tile, converting EARTH to DUG */
  dig(coord: GridCoord): boolean {
    const tile = this.getTile(coord);
    if (!tile || tile.state !== TileState.EARTH) return false;

    const index = coordToIndex(coord, this.width);
    this.tiles[index] = { ...tile, state: TileState.DUG, explored: true };
    this.eventEmitter.emit(EVENTS.TILE_DUG, coord);
    this.eventEmitter.emit(EVENTS.GRID_CHANGED);
    return true;
  }

  /** Place a room on a dug tile */
  placeRoom(coord: GridCoord, roomType: RoomType): boolean {
    const tile = this.getTile(coord);
    if (!tile || tile.state !== TileState.DUG) return false;

    const index = coordToIndex(coord, this.width);
    this.tiles[index] = { ...tile, state: TileState.ROOM, roomType };
    this.eventEmitter.emit(EVENTS.ROOM_PLACED, coord, roomType);
    this.eventEmitter.emit(EVENTS.GRID_CHANGED);
    return true;
  }

  /** Remove a room from a tile, reverting to DUG */
  removeRoom(coord: GridCoord): boolean {
    const tile = this.getTile(coord);
    if (!tile || tile.state !== TileState.ROOM) return false;

    const oldRoomType = tile.roomType;
    const index = coordToIndex(coord, this.width);
    this.tiles[index] = { ...tile, state: TileState.DUG, roomType: null };
    this.eventEmitter.emit(EVENTS.ROOM_SOLD, coord, oldRoomType);
    this.eventEmitter.emit(EVENTS.GRID_CHANGED);
    return true;
  }

  /** Reinforce a wall tile */
  reinforce(coord: GridCoord): boolean {
    const tile = this.getTile(coord);
    if (!tile || tile.state !== TileState.EARTH) return false;

    const index = coordToIndex(coord, this.width);
    this.tiles[index] = { ...tile, state: TileState.REINFORCED };
    return true;
  }

  /** Place a trap on a dug tile */
  placeTrap(coord: GridCoord, trapType: TrapType): boolean {
    const tile = this.getTile(coord);
    if (!tile || tile.state !== TileState.DUG) return false;

    const index = coordToIndex(coord, this.width);
    this.tiles[index] = { ...tile, trapType };
    return true;
  }

  /** Load tiles from save data (replaces current grid) */
  loadTiles(tiles: TileData[]): void {
    this.tiles = tiles.map((t) => ({ ...t }));
  }

  /** Get valid cardinal neighbors for a coordinate */
  getNeighbors(coord: GridCoord): GridCoord[] {
    return getCardinalNeighbors(coord).filter((c) => isInBounds(c, this.width, this.height));
  }

  /** Get the dungeon heart position */
  getHeartPosition(): GridCoord {
    return { col: HEART_COL, row: HEART_ROW };
  }

  /** Find all tiles matching a given room type */
  findTilesWithRoom(roomType: RoomType): GridCoord[] {
    const result: GridCoord[] = [];
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i].roomType === roomType) {
        result.push({ col: i % this.width, row: Math.floor(i / this.width) });
      }
    }
    return result;
  }

  /** Find all walkable tiles (DUG, ROOM, DUNGEON_HEART) */
  findWalkableTiles(): GridCoord[] {
    const result: GridCoord[] = [];
    for (let i = 0; i < this.tiles.length; i++) {
      const s = this.tiles[i].state;
      if (s === TileState.DUG || s === TileState.ROOM || s === TileState.DUNGEON_HEART) {
        result.push({ col: i % this.width, row: Math.floor(i / this.width) });
      }
    }
    return result;
  }

  /** Convenience pathfinding method — uses cache */
  pathfind(start: GridCoord, end: GridCoord): GridCoord[] {
    return this.pathCache.findPath(start, end);
  }

  /** Process batched path requests — call once per frame from GameScene */
  processPendingPaths(): void {
    this.pathCache.processPendingPaths();
  }

  /** Get path cache reference for direct batched requests */
  getPathCache(): PathCache {
    return this.pathCache;
  }
}
