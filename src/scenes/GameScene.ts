import Phaser from 'phaser';
import { DungeonGrid } from '../systems/DungeonGrid';
import { ResourceManager } from '../systems/ResourceManager';
import { RoomManager } from '../systems/RoomManager';
import { CreatureManager } from '../systems/CreatureManager';
import { CombatSystem } from '../systems/CombatSystem';
import { HeroRaidSystem } from '../systems/HeroRaidSystem';
import { SoundManager } from '../systems/SoundManager';
import { SaveManager, SaveData } from '../systems/SaveManager';
import { TrapManager } from '../systems/TrapManager';
import { TrapComboSystem } from '../systems/TrapComboSystem';
import { CraftingSystem } from '../systems/CraftingSystem';
import { TrapUnlockManager } from '../systems/TrapUnlockManager';
import { TileState, RoomType, ResourceType, CreatureType, EVENTS } from '../types';
import { TrapState, FacingDirection } from '../types/traps';
import { TILE_SIZE, pixelToGrid, gridToPixel } from '../utils/gridUtils';

/** Camera scroll speed in pixels per second */
const CAMERA_SCROLL_SPEED = 300;

/** Camera zoom bounds */
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.1;

/** Room tile colors (matching data file, as hex for Phaser tinting) */
const ROOM_COLORS: Record<string, number> = {
  LAIR: 0x664422,
  HATCHERY: 0x88aa22,
  TREASURY: 0xccaa00,
  LIBRARY: 0x6644aa,
  TRAINING_ROOM: 0xaa4444,
  GUARD_ROOM: 0xcc6600,
  WORKSHOP: 0x886644,
  TRAP_ROOM: 0x884444,
};

/**
 * GameScene — primary gameplay scene. Owns all system instances,
 * handles input, renders the dungeon grid.
 */
export class GameScene extends Phaser.Scene {
  private dungeonGrid!: DungeonGrid;
  private resourceManager!: ResourceManager;
  private roomManager!: RoomManager;
  private creatureManager!: CreatureManager;
  private combatSystem!: CombatSystem;
  private heroRaidSystem!: HeroRaidSystem;
  private soundManager!: SoundManager;
  private saveManager!: SaveManager;
  private trapManager!: TrapManager;
  private trapComboSystem!: TrapComboSystem;
  private craftingSystem!: CraftingSystem;
  private trapUnlockManager!: TrapUnlockManager;
  private paused: boolean = false;

  /** Pre-allocated tile sprite pool for rendering */
  private tileSprites: Phaser.GameObjects.Image[] = [];

  /** Creature sprite pool */
  private creatureSprites: Map<string, Phaser.GameObjects.Image> = new Map();

  /** Hero sprite pool */
  private heroSprites: Map<string, Phaser.GameObjects.Image> = new Map();

  /** Keyboard cursors */
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private escKey!: Phaser.Input.Keyboard.Key;

  /** Room placement mode */
  private placementMode: RoomType | null = null;
  private placementHighlights: Phaser.GameObjects.Rectangle[] = [];

  /** Trap placement mode */
  private trapPlacementMode: { trapId: string; facing: FacingDirection } | null = null;
  private trapPlacementHighlight: Phaser.GameObjects.Rectangle | null = null;
  private trapRangeHighlights: Phaser.GameObjects.Rectangle[] = [];

  /** Placed trap visual indicators */
  private trapSprites: Map<string, Phaser.GameObjects.Rectangle> = new Map();

  /** Shared event bus */
  private eventBus!: Phaser.Events.EventEmitter;

  constructor() {
    super({ key: 'GameScene' });
  }

  create(): void {
    this.eventBus = new Phaser.Events.EventEmitter();

    // Initialize systems
    this.dungeonGrid = new DungeonGrid(this.eventBus);
    this.resourceManager = new ResourceManager(this.eventBus);
    this.roomManager = new RoomManager(this.dungeonGrid, this.resourceManager, this.eventBus);
    this.creatureManager = new CreatureManager(this.dungeonGrid, this.resourceManager, this.eventBus);
    this.combatSystem = new CombatSystem(this.eventBus);
    this.heroRaidSystem = new HeroRaidSystem(this.dungeonGrid, this.eventBus);

    // Initialize trap system
    this.trapManager = new TrapManager(this.dungeonGrid, this.resourceManager, this.eventBus);

    // Wire combat system to creature/hero systems
    this.combatSystem.setSystems(this.creatureManager, this.heroRaidSystem);

    // Wire trap system to creature/hero systems
    this.trapManager.setSystems(this.heroRaidSystem, this.creatureManager);

    // Wire hero raid system to trap manager for trap awareness
    this.heroRaidSystem.setTrapManager(this.trapManager);

    // Initialize combo detection (event-driven, no per-frame update)
    this.trapComboSystem = new TrapComboSystem(this.eventBus);

    // Initialize crafting system
    this.craftingSystem = new CraftingSystem(this.resourceManager, this.dungeonGrid, this.eventBus);
    this.craftingSystem.setSystems(this.trapManager, this.creatureManager);

    // Initialize unlock system
    this.trapUnlockManager = new TrapUnlockManager(this.dungeonGrid, this.resourceManager, this.eventBus);

    // Initialize sound system
    this.soundManager = new SoundManager(this, this.eventBus);

    // Initialize save system
    this.saveManager = new SaveManager(this.eventBus);

    // Share with UIScene
    this.registry.set('eventBus', this.eventBus);
    this.registry.set('resourceManager', this.resourceManager);
    this.registry.set('dungeonGrid', this.dungeonGrid);
    this.registry.set('roomManager', this.roomManager);
    this.registry.set('creatureManager', this.creatureManager);
    this.registry.set('heroRaidSystem', this.heroRaidSystem);
    this.registry.set('soundManager', this.soundManager);
    this.registry.set('saveManager', this.saveManager);
    this.registry.set('trapManager', this.trapManager);
    this.registry.set('trapComboSystem', this.trapComboSystem);
    this.registry.set('craftingSystem', this.craftingSystem);
    this.registry.set('trapUnlockManager', this.trapUnlockManager);

    // Camera setup
    const worldWidth = this.dungeonGrid.width * TILE_SIZE;
    const worldHeight = this.dungeonGrid.height * TILE_SIZE;
    this.cameras.main.setBounds(0, 0, worldWidth, worldHeight);
    this.cameras.main.setBackgroundColor(0x000000);

    const heart = this.dungeonGrid.getHeartPosition();
    const heartPixel = gridToPixel(heart);
    this.cameras.main.centerOn(heartPixel.x + TILE_SIZE / 2, heartPixel.y + TILE_SIZE / 2);

    // Render grid
    this.createTileSprites();

    // Input
    this.setupInput();

    // Listen for placement mode from UI
    this.eventBus.on(EVENTS.PLACEMENT_MODE, (roomType: RoomType) => {
      this.cancelTrapPlacementMode();
      this.placementMode = roomType;
    });
    this.eventBus.on(EVENTS.PLACEMENT_CANCEL, () => {
      this.cancelPlacementMode();
    });

    // Listen for trap placement mode from UI
    this.eventBus.on(EVENTS.TRAP_PLACEMENT_MODE, (data: { trapId: string; facing: FacingDirection }) => {
      this.cancelPlacementMode();
      this.trapPlacementMode = data;
    });
    this.eventBus.on(EVENTS.TRAP_PLACEMENT_CANCEL, () => {
      this.cancelTrapPlacementMode();
    });

    // Listen for room sold to update tile sprites
    this.eventBus.on(EVENTS.ROOM_SOLD, (coord: { col: number; row: number }) => {
      this.updateTileSpriteAt(coord.col, coord.row);
    });

    // Listen for pause toggle
    this.eventBus.on(EVENTS.PAUSE_TOGGLE, () => {
      this.paused = !this.paused;
    });

    // Track wave progress for unlock conditions
    this.eventBus.on(EVENTS.RAID_STARTED, () => {
      this.trapUnlockManager.setHighestWave(this.heroRaidSystem.getCurrentWave());
    });

    // Listen for save/load requests from UI
    this.eventBus.on('save:request', (slot: number) => {
      const data = this.createSaveData();
      this.saveManager.saveToSlot(slot, data);
    });

    this.eventBus.on('load:request', (slot: number) => {
      const data = this.saveManager.loadFromSlot(slot);
      if (data) this.loadSaveData(data);
    });

    // Spawn starting imp at heart
    this.creatureManager.spawnCreature(CreatureType.IMP, this.dungeonGrid.getHeartPosition());
  }

  private createTileSprites(): void {
    const tiles = this.dungeonGrid.getTiles();
    for (let i = 0; i < tiles.length; i++) {
      const col = i % this.dungeonGrid.width;
      const row = Math.floor(i / this.dungeonGrid.width);
      const pixel = gridToPixel({ col, row });

      const textureKey = this.getTextureForTile(tiles[i]);
      const sprite = this.add.image(pixel.x + TILE_SIZE / 2, pixel.y + TILE_SIZE / 2, textureKey);

      // Tint room tiles
      if (tiles[i].state === TileState.ROOM && tiles[i].roomType) {
        const color = ROOM_COLORS[tiles[i].roomType as string];
        if (color) sprite.setTint(color);
      }

      this.tileSprites.push(sprite);
    }
  }

  private getTextureForTile(tile: { state: TileState; roomType: RoomType | null }): string {
    switch (tile.state) {
      case TileState.EARTH:
        return 'tile-earth';
      case TileState.DUG:
        return 'tile-dug';
      case TileState.ROOM:
        return 'tile-room';
      case TileState.REINFORCED:
        return 'tile-reinforced';
      case TileState.DUNGEON_HEART:
        return 'tile-heart';
    }
  }

  private updateTileSpriteAt(col: number, row: number): void {
    const index = col + row * this.dungeonGrid.width;
    if (index < 0 || index >= this.tileSprites.length) return;
    const tile = this.dungeonGrid.getTiles()[index];
    const textureKey = this.getTextureForTile(tile);
    this.tileSprites[index].setTexture(textureKey);

    if (tile.state === TileState.ROOM && tile.roomType) {
      const color = ROOM_COLORS[tile.roomType as string];
      if (color) this.tileSprites[index].setTint(color);
    } else {
      this.tileSprites[index].clearTint();
    }
  }

  private setupInput(): void {
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
      this.escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    }

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.rightButtonDown()) {
        if (this.placementMode) {
          this.cancelPlacementMode();
        } else if (this.trapPlacementMode) {
          this.cancelTrapPlacementMode();
        } else {
          this.handleSellClick(pointer);
        }
        return;
      }
      if (pointer.leftButtonDown()) {
        if (this.placementMode) {
          this.handlePlacementClick(pointer);
        } else if (this.trapPlacementMode) {
          this.handleTrapPlacementClick(pointer);
        } else {
          this.handleDigOrTrapClick(pointer);
        }
      }
    });

    // Prevent context menu on right-click
    this.input.mouse?.disableContextMenu();

    this.input.on(
      'wheel',
      (
        _pointer: Phaser.Input.Pointer,
        _gameObjects: Phaser.GameObjects.GameObject[],
        _deltaX: number,
        deltaY: number,
      ) => {
        const camera = this.cameras.main;
        if (deltaY > 0) {
          camera.zoom = Math.max(MIN_ZOOM, camera.zoom - ZOOM_STEP);
        } else {
          camera.zoom = Math.min(MAX_ZOOM, camera.zoom + ZOOM_STEP);
        }
      },
    );

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.placementMode) {
        this.updatePlacementHighlight(pointer);
      } else if (this.trapPlacementMode) {
        this.updateTrapPlacementHighlight(pointer);
      }
    });
  }

  private handleDigOrTrapClick(pointer: Phaser.Input.Pointer): void {
    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const gridCoord = pixelToGrid({ x: worldPoint.x, y: worldPoint.y });

    // Check if clicking on a placed trap
    const trap = this.trapManager.getTrapAt(gridCoord);
    if (trap) {
      const uiScene = this.scene.get('UIScene') as import('./UIScene').UIScene;
      uiScene.showTrapInfo(trap.id);
      return;
    }

    const didDig = this.dungeonGrid.dig(gridCoord);
    if (didDig) {
      this.updateTileSpriteAt(gridCoord.col, gridCoord.row);
      this.resourceManager.earn(ResourceType.GOLD, 10, 'mining');
    }
  }

  private handlePlacementClick(pointer: Phaser.Input.Pointer): void {
    if (!this.placementMode) return;

    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const gridCoord = pixelToGrid({ x: worldPoint.x, y: worldPoint.y });

    const placed = this.roomManager.placeRoom(gridCoord, this.placementMode);
    if (placed) {
      const def = this.roomManager.getRoomDefinition(this.placementMode);
      if (def) {
        const { width, height } = def.minSize;
        for (let r = gridCoord.row; r < gridCoord.row + height; r++) {
          for (let c = gridCoord.col; c < gridCoord.col + width; c++) {
            this.updateTileSpriteAt(c, r);
          }
        }
      }
      // Stay in placement mode for quick multi-placement
    }
  }

  private handleSellClick(pointer: Phaser.Input.Pointer): void {
    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const gridCoord = pixelToGrid({ x: worldPoint.x, y: worldPoint.y });

    const tile = this.dungeonGrid.getTile(gridCoord);
    if (!tile || tile.state !== TileState.ROOM) return;

    // Displace creatures working at this tile
    this.creatureManager.displaceFromRoom(gridCoord);

    const sold = this.roomManager.sellRoom(gridCoord);
    if (sold) {
      // Update all tiles in the area (the sellRoom method handles multi-tile rooms)
      // Re-scan a 3x3 area around the click to catch all room tiles
      for (let r = gridCoord.row - 3; r <= gridCoord.row + 3; r++) {
        for (let c = gridCoord.col - 3; c <= gridCoord.col + 3; c++) {
          this.updateTileSpriteAt(c, r);
        }
      }
    }
  }

  private updatePlacementHighlight(pointer: Phaser.Input.Pointer): void {
    // Clear old highlights
    for (const rect of this.placementHighlights) {
      rect.destroy();
    }
    this.placementHighlights = [];

    if (!this.placementMode) return;

    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const gridCoord = pixelToGrid({ x: worldPoint.x, y: worldPoint.y });

    const def = this.roomManager.getRoomDefinition(this.placementMode);
    if (!def) return;

    const canPlace = this.roomManager.canPlaceRoom(gridCoord, this.placementMode);
    const color = canPlace ? 0x00ff00 : 0xff0000;

    const { width, height } = def.minSize;
    for (let r = gridCoord.row; r < gridCoord.row + height; r++) {
      for (let c = gridCoord.col; c < gridCoord.col + width; c++) {
        const px = gridToPixel({ col: c, row: r });
        const rect = this.add.rectangle(
          px.x + TILE_SIZE / 2,
          px.y + TILE_SIZE / 2,
          TILE_SIZE,
          TILE_SIZE,
          color,
          0.3,
        );
        this.placementHighlights.push(rect);
      }
    }
  }

  private cancelPlacementMode(): void {
    this.placementMode = null;
    for (const rect of this.placementHighlights) {
      rect.destroy();
    }
    this.placementHighlights = [];
  }

  // ==================== TRAP PLACEMENT ====================

  private handleTrapPlacementClick(pointer: Phaser.Input.Pointer): void {
    if (!this.trapPlacementMode) return;

    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const gridCoord = pixelToGrid({ x: worldPoint.x, y: worldPoint.y });

    const placed = this.trapManager.placeTrap(
      gridCoord,
      this.trapPlacementMode.trapId,
      this.trapPlacementMode.facing,
    );
    if (placed) {
      // Stay in placement mode for quick multi-placement (if more inventory)
      const inv = this.trapManager.getInventory().get(this.trapPlacementMode.trapId) ?? 0;
      if (inv <= 0) {
        this.cancelTrapPlacementMode();
      }
    }
  }

  private cancelTrapPlacementMode(): void {
    this.trapPlacementMode = null;
    this.clearTrapPlacementHighlights();
  }

  private clearTrapPlacementHighlights(): void {
    if (this.trapPlacementHighlight) {
      this.trapPlacementHighlight.destroy();
      this.trapPlacementHighlight = null;
    }
    for (const rect of this.trapRangeHighlights) {
      rect.destroy();
    }
    this.trapRangeHighlights = [];
  }

  private updateTrapPlacementHighlight(pointer: Phaser.Input.Pointer): void {
    this.clearTrapPlacementHighlights();
    if (!this.trapPlacementMode) return;

    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const gridCoord = pixelToGrid({ x: worldPoint.x, y: worldPoint.y });

    const def = this.trapManager.getDefinition(this.trapPlacementMode.trapId);
    if (!def) return;

    const canPlace = this.trapManager.canPlace(gridCoord, def);
    const color = canPlace ? 0x00ffaa : 0xff4444;
    const px = gridToPixel(gridCoord);

    this.trapPlacementHighlight = this.add.rectangle(
      px.x + TILE_SIZE / 2, px.y + TILE_SIZE / 2,
      TILE_SIZE, TILE_SIZE, color, 0.4,
    );

    // Show range preview for proximity traps
    if (def.triggerRange > 0) {
      for (let dr = -def.triggerRange; dr <= def.triggerRange; dr++) {
        for (let dc = -def.triggerRange; dc <= def.triggerRange; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (Math.abs(dr) + Math.abs(dc) > def.triggerRange) continue;
          const rp = gridToPixel({ col: gridCoord.col + dc, row: gridCoord.row + dr });
          const rangeRect = this.add.rectangle(
            rp.x + TILE_SIZE / 2, rp.y + TILE_SIZE / 2,
            TILE_SIZE, TILE_SIZE, 0x4488ff, 0.15,
          );
          this.trapRangeHighlights.push(rangeRect);
        }
      }
    }
  }

  // ==================== TRAP VISUAL INDICATORS ====================

  private renderTraps(): void {
    const traps = this.trapManager.getTraps();
    const activeIds = new Set<string>();

    for (const trap of traps) {
      activeIds.add(trap.id);
      let sprite = this.trapSprites.get(trap.id);

      if (!sprite) {
        const px = gridToPixel(trap.position);
        sprite = this.add.rectangle(
          px.x + TILE_SIZE / 2, px.y + TILE_SIZE / 2,
          TILE_SIZE * 0.7, TILE_SIZE * 0.7,
          0xcc4400, 0.8,
        );
        sprite.setDepth(5);
        this.trapSprites.set(trap.id, sprite);
      }

      // Color by state
      switch (trap.state) {
        case TrapState.READY:
          sprite.setFillStyle(0x44cc44, 0.6);
          break;
        case TrapState.COOLDOWN:
          sprite.setFillStyle(0x4444cc, 0.5);
          break;
        case TrapState.DEPLETED:
          sprite.setFillStyle(0x888888, 0.4);
          break;
        case TrapState.TRIGGERED:
          sprite.setFillStyle(0xff4444, 0.8);
          break;
        default:
          sprite.setFillStyle(0xcc4400, 0.5);
          break;
      }
    }

    // Remove sprites for destroyed traps
    for (const [id, sprite] of this.trapSprites) {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.trapSprites.delete(id);
      }
    }
  }

  update(time: number, delta: number): void {
    // ESC toggles pause menu (or cancels placement)
    if (Phaser.Input.Keyboard.JustDown(this.escKey)) {
      if (this.placementMode) {
        this.cancelPlacementMode();
      } else if (this.trapPlacementMode) {
        this.cancelTrapPlacementMode();
      } else {
        this.eventBus.emit(EVENTS.PAUSE_TOGGLE);
      }
    }

    this.updateCamera(delta);

    if (this.paused) return;

    // Process batched pathfinding requests
    this.dungeonGrid.processPendingPaths();

    // Update systems
    this.roomManager.update(time, delta);
    this.creatureManager.update(time, delta);
    this.combatSystem.update(time, delta);
    this.heroRaidSystem.update(time, delta);
    this.trapManager.update(time, delta);
    this.craftingSystem.update(time, delta);
    this.trapUnlockManager.update(time, delta);

    // Auto-save
    this.saveManager.updateAutoSave(delta, () => this.createSaveData());

    // Update creature/hero/trap sprite positions
    this.renderCreatures();
    this.renderHeroes();
    this.renderTraps();
  }

  private renderCreatures(): void {
    const creatures = this.creatureManager.getCreatures();
    const activeIds = new Set<string>();

    for (const creature of creatures) {
      activeIds.add(creature.id);
      let sprite = this.creatureSprites.get(creature.id);
      if (!sprite) {
        const pixel = gridToPixel(creature.position);
        sprite = this.add.image(
          pixel.x + TILE_SIZE / 2,
          pixel.y + TILE_SIZE / 2,
          'creature-placeholder',
        );
        sprite.setDepth(10);
        this.creatureSprites.set(creature.id, sprite);
      }

      // Interpolate position
      const basePixel = gridToPixel(creature.position);
      let targetX = basePixel.x + TILE_SIZE / 2;
      let targetY = basePixel.y + TILE_SIZE / 2;

      if (
        creature.path.length > 0 &&
        creature.pathIndex < creature.path.length &&
        creature.moveProgress > 0
      ) {
        const nextTile = creature.path[creature.pathIndex];
        const nextPixel = gridToPixel(nextTile);
        targetX = basePixel.x + TILE_SIZE / 2 + (nextPixel.x - basePixel.x) * creature.moveProgress;
        targetY = basePixel.y + TILE_SIZE / 2 + (nextPixel.y - basePixel.y) * creature.moveProgress;
      }

      sprite.setPosition(targetX, targetY);

      // Visual state indicator: dim when sleeping, red tint when fighting
      sprite.clearTint();
      if (creature.state === 'SLEEPING') {
        sprite.setTint(0x666666);
      } else if (creature.state === 'FIGHTING') {
        sprite.setTint(0xff4444);
      } else if (creature.state === 'EATING') {
        sprite.setTint(0x44ff44);
      }
    }

    // Remove sprites for dead/removed creatures
    for (const [id, sprite] of this.creatureSprites) {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.creatureSprites.delete(id);
      }
    }
  }

  private renderHeroes(): void {
    const heroes = this.heroRaidSystem.getHeroes();
    const activeIds = new Set<string>();

    for (const hero of heroes) {
      if (hero.state === 'DEAD') continue;
      activeIds.add(hero.id);
      let sprite = this.heroSprites.get(hero.id);
      if (!sprite) {
        const pixel = gridToPixel(hero.position);
        sprite = this.add.image(
          pixel.x + TILE_SIZE / 2,
          pixel.y + TILE_SIZE / 2,
          'hero-placeholder',
        );
        sprite.setDepth(10);
        this.heroSprites.set(hero.id, sprite);
      }

      const basePixel = gridToPixel(hero.position);
      let targetX = basePixel.x + TILE_SIZE / 2;
      let targetY = basePixel.y + TILE_SIZE / 2;

      if (hero.path.length > 0 && hero.pathIndex < hero.path.length && hero.moveProgress > 0) {
        const nextTile = hero.path[hero.pathIndex];
        const nextPixel = gridToPixel(nextTile);
        targetX = basePixel.x + TILE_SIZE / 2 + (nextPixel.x - basePixel.x) * hero.moveProgress;
        targetY = basePixel.y + TILE_SIZE / 2 + (nextPixel.y - basePixel.y) * hero.moveProgress;
      }

      sprite.setPosition(targetX, targetY);

      sprite.clearTint();
      if (hero.state === 'FIGHTING') {
        sprite.setTint(0xff4444);
      } else if (hero.state === 'DIGGING') {
        sprite.setTint(0xffaa00);
      } else if (hero.state === 'DISARMING') {
        sprite.setTint(0x44ffff);
      }
    }

    for (const [id, sprite] of this.heroSprites) {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.heroSprites.delete(id);
      }
    }
  }

  /** Create a SaveData snapshot of current game state */
  private createSaveData(): SaveData {
    return this.saveManager.serialize(
      this.dungeonGrid.getTiles(),
      this.dungeonGrid.width,
      this.dungeonGrid.height,
      this.resourceManager.getAmount(ResourceType.GOLD),
      this.resourceManager.getAmount(ResourceType.MANA),
      this.creatureManager.getCreatures(),
      this.heroRaidSystem.getCurrentWave(),
      this.heroRaidSystem.getHeartHP(),
      0, // nextRaidTimer not directly accessible, default
      this.heroRaidSystem.isRaidActive(),
      {
        placedTraps: this.trapManager.getTraps(),
        inventory: this.trapManager.getInventory(),
        craftingQueue: this.craftingSystem.getQueue(),
        unlocks: this.trapUnlockManager.serialize(),
        comboStats: this.trapComboSystem.getComboStats(),
      },
    );
  }

  /** Load a save data snapshot — rebuilds game state */
  private loadSaveData(data: SaveData): void {
    // Rebuild dungeon grid
    this.dungeonGrid = new DungeonGrid(this.eventBus);
    this.dungeonGrid.loadTiles(data.grid.tiles);

    // Rebuild resources
    this.resourceManager.setAmount(ResourceType.GOLD, data.resources.gold);
    this.resourceManager.setAmount(ResourceType.MANA, data.resources.mana);

    // Rebuild creatures
    this.creatureManager.loadCreatures(data.creatures);

    // Rebuild raid state
    this.heroRaidSystem.loadState(data.raid.currentWave, data.raid.heartHP, data.raid.raidActive);

    // Rebuild trap state
    if (data.traps) {
      this.trapManager.loadState({
        placedTraps: data.traps.placedTraps,
        inventory: data.traps.inventory,
      });
      this.craftingSystem.loadQueue(data.traps.craftingQueue);
      this.trapUnlockManager.load(data.traps.unlocks);
    }

    // Rebuild tile sprites
    for (const sprite of this.tileSprites) sprite.destroy();
    this.tileSprites = [];
    this.createTileSprites();

    // Clear creature/hero/trap sprites (will be recreated in render)
    for (const [, sprite] of this.creatureSprites) sprite.destroy();
    this.creatureSprites.clear();
    for (const [, sprite] of this.heroSprites) sprite.destroy();
    this.heroSprites.clear();
    for (const [, sprite] of this.trapSprites) sprite.destroy();
    this.trapSprites.clear();

    // Re-share updated systems
    this.registry.set('dungeonGrid', this.dungeonGrid);

    this.eventBus.emit(EVENTS.TOAST, 'Game loaded!');
  }

  private updateCamera(delta: number): void {
    const scrollAmount = (CAMERA_SCROLL_SPEED * delta) / 1000;
    const camera = this.cameras.main;

    if (this.cursors?.left.isDown || this.wasd?.A.isDown) {
      camera.scrollX -= scrollAmount;
    }
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) {
      camera.scrollX += scrollAmount;
    }
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) {
      camera.scrollY -= scrollAmount;
    }
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) {
      camera.scrollY += scrollAmount;
    }
  }
}
