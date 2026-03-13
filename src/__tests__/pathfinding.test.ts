import { describe, it, expect } from 'vitest';
import { findPath } from '../utils/pathfinding';
import { TileData, TileState } from '../types';

/** Helper to create a small test grid */
function createGrid(width: number, height: number, walkableCoords: { col: number; row: number }[]): TileData[] {
  const grid: TileData[] = new Array(width * height);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = { state: TileState.EARTH, roomType: null, trapType: null, explored: false };
  }
  for (const { col, row } of walkableCoords) {
    grid[col + row * width] = { state: TileState.DUG, roomType: null, trapType: null, explored: true };
  }
  return grid;
}

describe('Pathfinding (A*)', () => {
  it('finds a straight-line path on open tiles', () => {
    // 5x1 corridor
    const walkable = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 3, row: 0 },
      { col: 4, row: 0 },
    ];
    const grid = createGrid(5, 1, walkable);
    const path = findPath(grid, 5, 1, { col: 0, row: 0 }, { col: 4, row: 0 });
    expect(path.length).toBe(5);
    expect(path[0]).toEqual({ col: 0, row: 0 });
    expect(path[4]).toEqual({ col: 4, row: 0 });
  });

  it('returns empty array when no path exists', () => {
    // Two separate walkable areas with a wall between them
    const walkable = [
      { col: 0, row: 0 },
      { col: 4, row: 0 },
    ];
    const grid = createGrid(5, 1, walkable);
    const path = findPath(grid, 5, 1, { col: 0, row: 0 }, { col: 4, row: 0 });
    expect(path.length).toBe(0);
  });

  it('navigates around walls', () => {
    // 3x3 grid, L-shaped path
    const walkable = [
      { col: 0, row: 0 },
      { col: 0, row: 1 },
      { col: 0, row: 2 },
      { col: 1, row: 2 },
      { col: 2, row: 2 },
    ];
    const grid = createGrid(3, 3, walkable);
    const path = findPath(grid, 3, 3, { col: 0, row: 0 }, { col: 2, row: 2 });
    expect(path.length).toBe(5);
    expect(path[path.length - 1]).toEqual({ col: 2, row: 2 });
  });

  it('returns single-element path when start equals end', () => {
    const walkable = [{ col: 0, row: 0 }];
    const grid = createGrid(1, 1, walkable);
    const path = findPath(grid, 1, 1, { col: 0, row: 0 }, { col: 0, row: 0 });
    expect(path.length).toBe(1);
    expect(path[0]).toEqual({ col: 0, row: 0 });
  });

  it('treats ROOM tiles as walkable', () => {
    const grid = createGrid(3, 1, []);
    grid[0] = { state: TileState.DUG, roomType: null, trapType: null, explored: true };
    grid[1] = { state: TileState.ROOM, roomType: null, trapType: null, explored: true };
    grid[2] = { state: TileState.DUG, roomType: null, trapType: null, explored: true };

    const path = findPath(grid, 3, 1, { col: 0, row: 0 }, { col: 2, row: 0 });
    expect(path.length).toBe(3);
  });

  it('treats DUNGEON_HEART tiles as walkable', () => {
    const grid = createGrid(3, 1, []);
    grid[0] = { state: TileState.DUG, roomType: null, trapType: null, explored: true };
    grid[1] = { state: TileState.DUNGEON_HEART, roomType: null, trapType: null, explored: true };
    grid[2] = { state: TileState.DUG, roomType: null, trapType: null, explored: true };

    const path = findPath(grid, 3, 1, { col: 0, row: 0 }, { col: 2, row: 0 });
    expect(path.length).toBe(3);
  });

  it('does not walk through REINFORCED tiles', () => {
    const grid = createGrid(3, 1, []);
    grid[0] = { state: TileState.DUG, roomType: null, trapType: null, explored: true };
    grid[1] = { state: TileState.REINFORCED, roomType: null, trapType: null, explored: true };
    grid[2] = { state: TileState.DUG, roomType: null, trapType: null, explored: true };

    const path = findPath(grid, 3, 1, { col: 0, row: 0 }, { col: 2, row: 0 });
    expect(path.length).toBe(0);
  });
});
