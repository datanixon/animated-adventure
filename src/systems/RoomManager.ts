import { GridCoord, TileState, RoomType, ResourceType, RoomDefinition, EVENTS } from '../types';
import { DungeonGrid } from './DungeonGrid';
import { ResourceManager } from './ResourceManager';
import roomData from '../data/rooms.json';

/** Sell-back ratio */
const SELL_RATIO = 0.5;

/**
 * RoomManager — validates room placement, tracks active rooms,
 * and calculates room effects (creature attraction, production rates).
 */
export class RoomManager {
  private dungeonGrid: DungeonGrid;
  private resourceManager: ResourceManager;
  private eventEmitter: Phaser.Events.EventEmitter;
  private roomDefinitions: RoomDefinition[];
  private activeRooms: Map<string, { type: RoomType; tiles: GridCoord[] }>;

  constructor(
    dungeonGrid: DungeonGrid,
    resourceManager: ResourceManager,
    eventEmitter: Phaser.Events.EventEmitter,
  ) {
    this.dungeonGrid = dungeonGrid;
    this.resourceManager = resourceManager;
    this.eventEmitter = eventEmitter;
    this.roomDefinitions = roomData as RoomDefinition[];
    this.activeRooms = new Map();
  }

  /** Get the definition for a room type */
  getRoomDefinition(type: RoomType): RoomDefinition | undefined {
    return this.roomDefinitions.find((r) => r.type === type);
  }

  /**
   * Check if a room can be placed at the given origin coord.
   * Verifies all tiles in the room's minSize footprint are DUG.
   */
  canPlaceRoom(origin: GridCoord, roomType: RoomType): boolean {
    const definition = this.getRoomDefinition(roomType);
    if (!definition) return false;

    if (!this.resourceManager.canAfford(ResourceType.GOLD, definition.cost)) {
      return false;
    }

    const { width, height } = definition.minSize;
    for (let row = origin.row; row < origin.row + height; row++) {
      for (let col = origin.col; col < origin.col + width; col++) {
        const tile = this.dungeonGrid.getTile({ col, row });
        if (!tile || tile.state !== TileState.DUG) {
          return false;
        }
      }
    }
    return true;
  }

  /** Place a room occupying all tiles in the minSize footprint from origin */
  placeRoom(origin: GridCoord, roomType: RoomType): boolean {
    if (!this.canPlaceRoom(origin, roomType)) return false;

    const definition = this.getRoomDefinition(roomType);
    if (!definition) return false;

    this.resourceManager.spend(ResourceType.GOLD, definition.cost, `room:${roomType}`);

    const tiles: GridCoord[] = [];
    const { width, height } = definition.minSize;
    for (let row = origin.row; row < origin.row + height; row++) {
      for (let col = origin.col; col < origin.col + width; col++) {
        const coord = { col, row };
        this.dungeonGrid.placeRoom(coord, roomType);
        tiles.push(coord);
      }
    }

    const roomId = `${roomType}-${origin.col}-${origin.row}`;
    this.activeRooms.set(roomId, { type: roomType, tiles });

    return true;
  }

  /** Sell a room that contains the given tile, returning 50% gold */
  sellRoom(coord: GridCoord): boolean {
    // Find the room containing this tile
    for (const [roomId, room] of this.activeRooms) {
      const containsTile = room.tiles.some((t) => t.col === coord.col && t.row === coord.row);
      if (!containsTile) continue;

      const definition = this.getRoomDefinition(room.type);
      if (!definition) continue;

      // Remove all tiles
      for (const tile of room.tiles) {
        this.dungeonGrid.removeRoom(tile);
      }

      // Refund
      const refund = Math.floor(definition.cost * SELL_RATIO);
      this.resourceManager.earn(ResourceType.GOLD, refund, `sell:${room.type}`);

      this.activeRooms.delete(roomId);
      this.eventEmitter.emit(EVENTS.ROOM_SOLD, coord, room.type);
      return true;
    }
    return false;
  }

  /** Get count of active rooms of a given type */
  getRoomCount(type: RoomType): number {
    let count = 0;
    for (const room of this.activeRooms.values()) {
      if (room.type === type) count++;
    }
    return count;
  }

  /** Get total tile count for a room type */
  getRoomTileCount(type: RoomType): number {
    let count = 0;
    for (const room of this.activeRooms.values()) {
      if (room.type === type) count += room.tiles.length;
    }
    return count;
  }

  /** Get all room definitions */
  getAllRoomDefinitions(): RoomDefinition[] {
    return this.roomDefinitions;
  }

  /** Get the room type at a given coord, or null */
  getRoomAt(coord: GridCoord): RoomType | null {
    const tile = this.dungeonGrid.getTile(coord);
    if (!tile) return null;
    return tile.roomType;
  }

  /** Update — called each frame */
  update(_time: number, _delta: number): void {
    // Room production is handled by creature working states
  }
}
