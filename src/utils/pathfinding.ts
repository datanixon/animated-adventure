import { GridCoord, TileData, TileState } from '../types';
import { coordToIndex, getCardinalNeighbors, isInBounds, manhattanDistance } from './gridUtils';

interface PathNode {
  coord: GridCoord;
  g: number;
  h: number;
  f: number;
  parent: PathNode | null;
}

/**
 * A* pathfinding on the dungeon grid.
 * Returns array of GridCoords from start to end (inclusive), or empty array if no path found.
 * Only traverses DUG, ROOM, and DUNGEON_HEART tiles.
 */
export function findPath(
  grid: TileData[],
  gridWidth: number,
  gridHeight: number,
  start: GridCoord,
  end: GridCoord,
): GridCoord[] {
  const openSet: PathNode[] = [];
  const closedSet = new Set<number>();

  const startNode: PathNode = {
    coord: start,
    g: 0,
    h: manhattanDistance(start, end),
    f: manhattanDistance(start, end),
    parent: null,
  };

  openSet.push(startNode);

  while (openSet.length > 0) {
    // Find node with lowest f score
    let currentIndex = 0;
    for (let i = 1; i < openSet.length; i++) {
      if (openSet[i].f < openSet[currentIndex].f) {
        currentIndex = i;
      }
    }

    const current = openSet[currentIndex];

    // Reached the goal
    if (current.coord.col === end.col && current.coord.row === end.row) {
      return reconstructPath(current);
    }

    // Move current from open to closed
    openSet.splice(currentIndex, 1);
    const currentKey = coordToIndex(current.coord, gridWidth);
    closedSet.add(currentKey);

    // Check neighbors
    const neighbors = getCardinalNeighbors(current.coord);
    for (const neighborCoord of neighbors) {
      if (!isInBounds(neighborCoord, gridWidth, gridHeight)) continue;

      const neighborKey = coordToIndex(neighborCoord, gridWidth);
      if (closedSet.has(neighborKey)) continue;

      const tile = grid[neighborKey];
      if (!isWalkable(tile)) continue;

      const g = current.g + 1;
      const h = manhattanDistance(neighborCoord, end);
      const f = g + h;

      // Check if already in open set with a better score
      const existingIndex = openSet.findIndex(
        (n) => n.coord.col === neighborCoord.col && n.coord.row === neighborCoord.row,
      );

      if (existingIndex !== -1) {
        if (g < openSet[existingIndex].g) {
          openSet[existingIndex].g = g;
          openSet[existingIndex].f = f;
          openSet[existingIndex].parent = current;
        }
      } else {
        openSet.push({ coord: neighborCoord, g, h, f, parent: current });
      }
    }
  }

  // No path found
  return [];
}

function isWalkable(tile: TileData): boolean {
  return (
    tile.state === TileState.DUG ||
    tile.state === TileState.ROOM ||
    tile.state === TileState.DUNGEON_HEART
  );
}

function reconstructPath(node: PathNode): GridCoord[] {
  const path: GridCoord[] = [];
  let current: PathNode | null = node;
  while (current !== null) {
    path.unshift(current.coord);
    current = current.parent;
  }
  return path;
}

// TODO: Implement path caching — invalidate on dig/build events
