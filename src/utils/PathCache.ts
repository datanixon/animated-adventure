import { GridCoord, TileData, EVENTS } from '../types';
import { findPath } from './pathfinding';

/** Max path requests processed per frame to avoid frame spikes */
const MAX_PATHS_PER_FRAME = 5;

interface PendingPathRequest {
  id: number;
  start: GridCoord;
  end: GridCoord;
  resolve: (path: GridCoord[]) => void;
}

/**
 * PathCache — wraps A* pathfinding with a cache layer and request batching.
 * Cache key: "startCol,startRow-endCol,endRow"
 * Invalidated on any grid change via event subscription.
 */
export class PathCache {
  private cache: Map<string, GridCoord[]>;
  private pendingQueue: PendingPathRequest[];
  private nextRequestId: number;
  private grid: () => readonly TileData[];
  private gridWidth: number;
  private gridHeight: number;

  constructor(
    gridAccessor: () => readonly TileData[],
    gridWidth: number,
    gridHeight: number,
    eventEmitter: { on: (event: string, fn: () => void) => void },
  ) {
    this.cache = new Map();
    this.pendingQueue = [];
    this.nextRequestId = 0;
    this.grid = gridAccessor;
    this.gridWidth = gridWidth;
    this.gridHeight = gridHeight;

    // Subscribe to grid changes and invalidate entire cache
    eventEmitter.on(EVENTS.GRID_CHANGED, () => this.invalidate());
  }

  /** Get a cached key string for a start→end pair */
  private makeKey(start: GridCoord, end: GridCoord): string {
    return `${start.col},${start.row}-${end.col},${end.row}`;
  }

  /**
   * Synchronous path lookup — checks cache first, computes if not cached.
   * This is the primary API. Use this unless you need batching.
   */
  findPath(start: GridCoord, end: GridCoord): GridCoord[] {
    const key = this.makeKey(start, end);
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const result = findPath(
      this.grid() as TileData[],
      this.gridWidth,
      this.gridHeight,
      start,
      end,
    );
    this.cache.set(key, result);
    return result;
  }

  /**
   * Queue a path request for batched processing.
   * Returns a promise that resolves when the path is computed.
   * Creatures waiting for a path stay in their current state.
   */
  requestPath(start: GridCoord, end: GridCoord): Promise<GridCoord[]> {
    // Check cache first — resolve immediately if cached
    const key = this.makeKey(start, end);
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }

    return new Promise((resolve) => {
      this.pendingQueue.push({
        id: this.nextRequestId++,
        start,
        end,
        resolve,
      });
    });
  }

  /**
   * Process up to MAX_PATHS_PER_FRAME pending path requests.
   * Called once per frame by GameScene.update().
   */
  processPendingPaths(): void {
    const toProcess = Math.min(this.pendingQueue.length, MAX_PATHS_PER_FRAME);
    for (let i = 0; i < toProcess; i++) {
      const request = this.pendingQueue.shift();
      if (!request) break;

      const path = this.findPath(request.start, request.end);
      request.resolve(path);
    }
  }

  /** Clear the entire path cache */
  invalidate(): void {
    this.cache.clear();
  }

  /** Get cache stats for debugging */
  getCacheSize(): number {
    return this.cache.size;
  }

  /** Get pending queue length */
  getPendingCount(): number {
    return this.pendingQueue.length;
  }
}
