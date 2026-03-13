import { RoomType, GridCoord, CreatureType, RoomDefinition } from '../types';

/**
 * Room entity — data bag representing a placed room instance.
 * RoomManager operates on rooms.
 */
export class Room {
  readonly id: string;
  readonly type: RoomType;
  readonly tiles: GridCoord[];
  readonly definition: RoomDefinition;
  level: number;
  efficiency: number;

  constructor(id: string, definition: RoomDefinition, tiles: GridCoord[]) {
    this.id = id;
    this.type = definition.type;
    this.tiles = [...tiles];
    this.definition = definition;
    this.level = 1;
    this.efficiency = 1.0;
  }

  /** Get the creature type this room attracts, if any */
  getAttractedCreature(): CreatureType | null {
    return this.definition.attractsCreature as CreatureType | null;
  }

  /** Get the room's tile count (effective size) */
  getSize(): number {
    return this.tiles.length;
  }

  /** Check if a grid coordinate is part of this room */
  containsTile(coord: GridCoord): boolean {
    return this.tiles.some((t) => t.col === coord.col && t.row === coord.row);
  }

  // TODO: Add room upgrade system
  // TODO: Add room destruction
}
