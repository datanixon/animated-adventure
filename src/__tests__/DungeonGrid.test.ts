import { describe, it, expect, beforeEach } from 'vitest';
import { DungeonGrid } from '../systems/DungeonGrid';
import { TileState, RoomType, TrapType } from '../types';
import { createMockEventEmitter } from './mockPhaser';

describe('DungeonGrid', () => {
  let grid: DungeonGrid;

  beforeEach(() => {
    const emitter = createMockEventEmitter();
    grid = new DungeonGrid(emitter, 50, 50);
  });

  it('initializes a 50x50 grid with mostly earth tiles', () => {
    const tile = grid.getTile({ col: 0, row: 0 });
    expect(tile).not.toBeNull();
    expect(tile!.state).toBe(TileState.EARTH);
  });

  it('places a dungeon heart at center (25,25)', () => {
    const heart = grid.getTile({ col: 25, row: 25 });
    expect(heart).not.toBeNull();
    expect(heart!.state).toBe(TileState.DUNGEON_HEART);
  });

  it('carves a 3x3 starting area around the heart', () => {
    for (let r = 24; r <= 26; r++) {
      for (let c = 24; c <= 26; c++) {
        const tile = grid.getTile({ col: c, row: r });
        expect(tile).not.toBeNull();
        const isWalkable = tile!.state === TileState.DUG || tile!.state === TileState.DUNGEON_HEART;
        expect(isWalkable).toBe(true);
      }
    }
  });

  it('dig() converts EARTH to DUG', () => {
    const coord = { col: 23, row: 25 };
    expect(grid.getTile(coord)!.state).toBe(TileState.EARTH);
    const result = grid.dig(coord);
    expect(result).toBe(true);
    expect(grid.getTile(coord)!.state).toBe(TileState.DUG);
  });

  it('dig() returns false for already dug tiles', () => {
    const coord = { col: 24, row: 25 };
    expect(grid.getTile(coord)!.state).toBe(TileState.DUG);
    const result = grid.dig(coord);
    expect(result).toBe(false);
  });

  it('placeRoom() places a room on a dug tile', () => {
    const coord = { col: 24, row: 24 };
    const result = grid.placeRoom(coord, RoomType.LAIR);
    expect(result).toBe(true);
    expect(grid.getTile(coord)!.state).toBe(TileState.ROOM);
    expect(grid.getTile(coord)!.roomType).toBe(RoomType.LAIR);
  });

  it('placeRoom() returns false for earth tiles', () => {
    const coord = { col: 0, row: 0 };
    const result = grid.placeRoom(coord, RoomType.LAIR);
    expect(result).toBe(false);
  });

  it('returns null for out-of-bounds coordinates', () => {
    expect(grid.getTile({ col: -1, row: 0 })).toBeNull();
    expect(grid.getTile({ col: 50, row: 0 })).toBeNull();
    expect(grid.getTile({ col: 0, row: 50 })).toBeNull();
  });

  it('reinforce() converts EARTH to REINFORCED', () => {
    const coord = { col: 0, row: 0 };
    const result = grid.reinforce(coord);
    expect(result).toBe(true);
    expect(grid.getTile(coord)!.state).toBe(TileState.REINFORCED);
  });

  it('findTilesWithRoom() returns matching room tiles', () => {
    grid.placeRoom({ col: 24, row: 24 }, RoomType.LAIR);
    grid.placeRoom({ col: 26, row: 24 }, RoomType.LAIR);
    const lairs = grid.findTilesWithRoom(RoomType.LAIR);
    expect(lairs.length).toBe(2);
  });

  it('removeRoom() reverts a room tile to DUG', () => {
    const coord = { col: 24, row: 24 };
    grid.placeRoom(coord, RoomType.TREASURY);
    expect(grid.getTile(coord)!.state).toBe(TileState.ROOM);
    const result = grid.removeRoom(coord);
    expect(result).toBe(true);
    expect(grid.getTile(coord)!.state).toBe(TileState.DUG);
    expect(grid.getTile(coord)!.roomType).toBeNull();
  });

  it('placeTrap() sets trap on dug tile', () => {
    const coord = { col: 24, row: 24 };
    const result = grid.placeTrap(coord, TrapType.SPIKE);
    expect(result).toBe(true);
    expect(grid.getTile(coord)!.trapType).toBe(TrapType.SPIKE);
  });
});
