import { GridCoord, TileData, TileState, RoomType, TrapType, EVENTS } from '../types';
import { coordToIndex, isInBounds, getCardinalNeighbors } from '../utils/gridUtils';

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

  constructor(eventEmitter: Phaser.Events.EventEmitter, width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT) {
    this.width = width;
    this.height = height;
    this.eventEmitter = eventEmitter;
    this.tiles = [];

    this.initializeGrid();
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

    // Place the dungeon heart at center with a small cleared area
    this.carveStartingArea();
  }

  private carveStartingArea(): void {
    // Clear a 3x3 area around the dungeon heart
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
    // Mark the heart tile itself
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
    return true;
  }

  /** Place a room on a dug tile */
  placeRoom(coord: GridCoord, roomType: RoomType): boolean {
    const tile = this.getTile(coord);
    if (!tile || tile.state !== TileState.DUG) return false;

    const index = coordToIndex(coord, this.width);
    this.tiles[index] = { ...tile, state: TileState.ROOM, roomType };
    this.eventEmitter.emit(EVENTS.ROOM_PLACED, coord, roomType);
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

  /** Get valid cardinal neighbors for a coordinate */
  getNeighbors(coord: GridCoord): GridCoord[] {
    return getCardinalNeighbors(coord).filter((c) => isInBounds(c, this.width, this.height));
  }

  /** Get the dungeon heart position */
  getHeartPosition(): GridCoord {
    return { col: HEART_COL, row: HEART_ROW };
  }

  // TODO: Add pathfind() convenience method that delegates to findPath utility
}
