import { GridCoord, PixelCoord } from '../types';

/** Size of each tile in pixels */
export const TILE_SIZE = 32;

/** Convert grid coordinates to pixel coordinates (top-left corner of tile) */
export function gridToPixel(coord: GridCoord): PixelCoord {
  return {
    x: coord.col * TILE_SIZE,
    y: coord.row * TILE_SIZE,
  };
}

/** Convert grid coordinates to pixel coordinates (center of tile) */
export function gridToPixelCenter(coord: GridCoord): PixelCoord {
  return {
    x: coord.col * TILE_SIZE + TILE_SIZE / 2,
    y: coord.row * TILE_SIZE + TILE_SIZE / 2,
  };
}

/** Convert pixel coordinates to grid coordinates */
export function pixelToGrid(pixel: PixelCoord): GridCoord {
  return {
    col: Math.floor(pixel.x / TILE_SIZE),
    row: Math.floor(pixel.y / TILE_SIZE),
  };
}

/** Check if a grid coordinate is within bounds */
export function isInBounds(coord: GridCoord, width: number, height: number): boolean {
  return coord.col >= 0 && coord.col < width && coord.row >= 0 && coord.row < height;
}

/** Convert col/row to flat array index */
export function coordToIndex(coord: GridCoord, width: number): number {
  return coord.col + coord.row * width;
}

/** Convert flat array index to col/row */
export function indexToCoord(index: number, width: number): GridCoord {
  return {
    col: index % width,
    row: Math.floor(index / width),
  };
}

/** Get the 4 cardinal neighbors of a grid coordinate */
export function getCardinalNeighbors(coord: GridCoord): GridCoord[] {
  return [
    { col: coord.col, row: coord.row - 1 },
    { col: coord.col + 1, row: coord.row },
    { col: coord.col, row: coord.row + 1 },
    { col: coord.col - 1, row: coord.row },
  ];
}

/** Manhattan distance between two grid coordinates */
export function manhattanDistance(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}
