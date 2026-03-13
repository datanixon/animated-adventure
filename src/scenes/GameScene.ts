import Phaser from 'phaser';
import { DungeonGrid } from '../systems/DungeonGrid';
import { ResourceManager } from '../systems/ResourceManager';
import { RoomManager } from '../systems/RoomManager';
import { CreatureManager } from '../systems/CreatureManager';
import { CombatSystem } from '../systems/CombatSystem';
import { HeroRaidSystem } from '../systems/HeroRaidSystem';
import { TileState, CreatureType } from '../types';
import { TILE_SIZE, pixelToGrid, gridToPixel } from '../utils/gridUtils';

/** Camera scroll speed in pixels per second */
const CAMERA_SCROLL_SPEED = 300;

/** Camera zoom bounds */
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.1;

/**
 * GameScene — primary gameplay scene. Owns all system instances,
 * handles input, renders the dungeon grid.
 * Thin orchestrator: wires up systems and handles input, doesn't contain game logic.
 */
export class GameScene extends Phaser.Scene {
  private dungeonGrid!: DungeonGrid;
  private resourceManager!: ResourceManager;
  private roomManager!: RoomManager;
  private creatureManager!: CreatureManager;
  private combatSystem!: CombatSystem;
  private heroRaidSystem!: HeroRaidSystem;

  /** Pre-allocated tile sprite pool for rendering */
  private tileSprites: Phaser.GameObjects.Image[] = [];

  /** Keyboard cursors */
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: { W: Phaser.Input.Keyboard.Key; A: Phaser.Input.Keyboard.Key; S: Phaser.Input.Keyboard.Key; D: Phaser.Input.Keyboard.Key };

  constructor() {
    super({ key: 'GameScene' });
  }

  create(): void {
    // Create the shared event bus
    const eventBus = new Phaser.Events.EventEmitter();

    // Initialize systems
    this.dungeonGrid = new DungeonGrid(eventBus);
    this.resourceManager = new ResourceManager(eventBus);
    this.roomManager = new RoomManager(this.dungeonGrid, this.resourceManager, eventBus);
    this.creatureManager = new CreatureManager(this.dungeonGrid, eventBus);
    this.combatSystem = new CombatSystem(eventBus);
    this.heroRaidSystem = new HeroRaidSystem(this.dungeonGrid, eventBus);

    // Share event bus with UIScene
    this.registry.set('eventBus', eventBus);
    this.registry.set('resourceManager', this.resourceManager);
    this.registry.set('dungeonGrid', this.dungeonGrid);

    // Set up camera
    const worldWidth = this.dungeonGrid.width * TILE_SIZE;
    const worldHeight = this.dungeonGrid.height * TILE_SIZE;
    this.cameras.main.setBounds(0, 0, worldWidth, worldHeight);
    this.cameras.main.setBackgroundColor(0x000000);

    // Center camera on dungeon heart
    const heart = this.dungeonGrid.getHeartPosition();
    const heartPixel = gridToPixel(heart);
    this.cameras.main.centerOn(heartPixel.x + TILE_SIZE / 2, heartPixel.y + TILE_SIZE / 2);

    // Create tile sprites (pre-allocated pool)
    this.createTileSprites();

    // Set up input
    this.setupInput();

    // Spawn a starting imp
    this.creatureManager.spawnCreature(CreatureType.IMP, this.dungeonGrid.getHeartPosition());
  }

  private createTileSprites(): void {
    const tiles = this.dungeonGrid.getTiles();
    for (let i = 0; i < tiles.length; i++) {
      const col = i % this.dungeonGrid.width;
      const row = Math.floor(i / this.dungeonGrid.width);
      const pixel = gridToPixel({ col, row });

      const textureKey = this.getTextureForTileState(tiles[i].state);
      const sprite = this.add.image(pixel.x + TILE_SIZE / 2, pixel.y + TILE_SIZE / 2, textureKey);
      this.tileSprites.push(sprite);
    }
  }

  private getTextureForTileState(state: TileState): string {
    switch (state) {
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

  private setupInput(): void {
    // Keyboard for camera scrolling
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    }

    // Left click to dig
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.leftButtonDown()) {
        this.handleDigClick(pointer);
      }
    });

    // Mouse wheel to zoom
    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _gameObjects: Phaser.GameObjects.GameObject[], _deltaX: number, deltaY: number) => {
      const camera = this.cameras.main;
      if (deltaY > 0) {
        camera.zoom = Math.max(MIN_ZOOM, camera.zoom - ZOOM_STEP);
      } else {
        camera.zoom = Math.min(MAX_ZOOM, camera.zoom + ZOOM_STEP);
      }
    });
  }

  private handleDigClick(pointer: Phaser.Input.Pointer): void {
    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const gridCoord = pixelToGrid({ x: worldPoint.x, y: worldPoint.y });

    const didDig = this.dungeonGrid.dig(gridCoord);
    if (didDig) {
      // Update the tile sprite
      const index = gridCoord.col + gridCoord.row * this.dungeonGrid.width;
      if (index >= 0 && index < this.tileSprites.length) {
        this.tileSprites[index].setTexture('tile-dug');
      }

      // Earn gold from mining
      this.resourceManager.earn('GOLD' as never, 10, 'mining');
    }
  }

  update(time: number, delta: number): void {
    // Update camera position from input
    this.updateCamera(delta);

    // Update all game systems
    this.roomManager.update(time, delta);
    this.creatureManager.update(time, delta);
    this.combatSystem.update(time, delta);
    this.heroRaidSystem.update(time, delta);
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
