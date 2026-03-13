import { GridCoord, RoomType, ResourceType, RoomDefinition } from '../types';
import { DungeonGrid } from './DungeonGrid';
import { ResourceManager } from './ResourceManager';
import roomData from '../data/rooms.json';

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

  /** Attempt to place a room at the given coordinate */
  placeRoom(coord: GridCoord, roomType: RoomType): boolean {
    const definition = this.getRoomDefinition(roomType);
    if (!definition) return false;

    // Check cost
    if (!this.resourceManager.canAfford(ResourceType.GOLD, definition.cost)) {
      return false;
    }

    // Check if the tile is dug
    const tile = this.dungeonGrid.getTile(coord);
    if (!tile || tile.state !== 'DUG') return false;

    // Deduct cost and place
    this.resourceManager.spend(ResourceType.GOLD, definition.cost, `room:${roomType}`);
    this.dungeonGrid.placeRoom(coord, roomType);

    const roomId = `${roomType}-${coord.col}-${coord.row}`;
    this.activeRooms.set(roomId, { type: roomType, tiles: [coord] });

    return true;
  }

  /** Get count of active rooms of a given type */
  getRoomCount(type: RoomType): number {
    let count = 0;
    for (const room of this.activeRooms.values()) {
      if (room.type === type) count++;
    }
    return count;
  }

  /** Get all room definitions */
  getAllRoomDefinitions(): RoomDefinition[] {
    return this.roomDefinitions;
  }

  /** Update — called each frame */
  update(_time: number, _delta: number): void {
    // TODO: Calculate production rates from rooms
    // TODO: Check room effects (creature attraction thresholds)
  }
}
