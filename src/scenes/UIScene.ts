import Phaser from 'phaser';
import { ResourceType, RoomType, RoomDefinition, EVENTS } from '../types';
import { ResourceManager } from '../systems/ResourceManager';
import { RoomManager } from '../systems/RoomManager';
import { HeroRaidSystem } from '../systems/HeroRaidSystem';
import { CreatureManager } from '../systems/CreatureManager';

/** Room panel width */
const PANEL_WIDTH = 180;
/** Room button height */
const BUTTON_HEIGHT = 40;
/** Toast display duration (ms) */
const TOAST_DURATION = 3000;

/**
 * UIScene — overlay scene for HUD, room panel, tooltips, toasts.
 * Runs in parallel with GameScene via scene.launch().
 * Camera is fixed. UI reads state and emits input events — no game logic.
 */
export class UIScene extends Phaser.Scene {
  private goldText!: Phaser.GameObjects.Text;
  private manaText!: Phaser.GameObjects.Text;
  private heartText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private creatureText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  private resourceManager!: ResourceManager;
  private roomManager!: RoomManager;
  private heroRaidSystem!: HeroRaidSystem;
  private creatureManager!: CreatureManager;
  private eventBus!: Phaser.Events.EventEmitter;

  /** Room buttons */
  private roomButtons: {
    bg: Phaser.GameObjects.Rectangle;
    text: Phaser.GameObjects.Text;
    costText: Phaser.GameObjects.Text;
    def: RoomDefinition;
  }[] = [];

  /** Active placement indicator */
  private placementIndicator!: Phaser.GameObjects.Text;

  /** Toast container */
  private toastText!: Phaser.GameObjects.Text;
  private toastBg!: Phaser.GameObjects.Rectangle;
  private toastTimer: number = 0;

  constructor() {
    super({ key: 'UIScene' });
  }

  create(): void {
    this.eventBus = this.registry.get('eventBus') as Phaser.Events.EventEmitter;
    this.resourceManager = this.registry.get('resourceManager') as ResourceManager;
    this.roomManager = this.registry.get('roomManager') as RoomManager;
    this.heroRaidSystem = this.registry.get('heroRaidSystem') as HeroRaidSystem;
    this.creatureManager = this.registry.get('creatureManager') as CreatureManager;

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    // === Top-left HUD panel ===
    const hudPanel = this.add.graphics();
    hudPanel.fillStyle(0x000000, 0.75);
    hudPanel.fillRect(0, 0, 260, 130);

    this.goldText = this.add.text(16, 12, '', { fontSize: '16px', color: '#ffcc00' });
    this.manaText = this.add.text(16, 34, '', { fontSize: '16px', color: '#4488ff' });
    this.heartText = this.add.text(16, 56, '', { fontSize: '16px', color: '#ff4444' });
    this.waveText = this.add.text(16, 78, '', { fontSize: '16px', color: '#cccccc' });
    this.creatureText = this.add.text(16, 100, '', { fontSize: '16px', color: '#44cc44' });

    // === Right-side room panel ===
    const panelX = width - PANEL_WIDTH;
    const panelBg = this.add.graphics();
    panelBg.fillStyle(0x000000, 0.75);
    panelBg.fillRect(panelX, 0, PANEL_WIDTH, height);

    const panelTitle = this.add.text(panelX + 10, 10, 'BUILD ROOMS', {
      fontSize: '14px',
      color: '#ffffff',
      fontStyle: 'bold',
    });
    panelTitle.setDepth(1);

    // Create room buttons
    const roomDefs = this.roomManager.getAllRoomDefinitions();
    let buttonY = 40;
    for (const def of roomDefs) {
      const btn = this.createRoomButton(panelX + 5, buttonY, def);
      this.roomButtons.push(btn);
      buttonY += BUTTON_HEIGHT + 5;
    }

    // Sell instructions
    this.add.text(panelX + 10, buttonY + 10, 'Right-click\nroom to sell', {
      fontSize: '11px',
      color: '#888888',
    });

    // === Placement indicator ===
    this.placementIndicator = this.add.text(width / 2, height - 60, '', {
      fontSize: '16px',
      color: '#ffcc00',
      backgroundColor: '#000000aa',
      padding: { x: 10, y: 5 },
    });
    this.placementIndicator.setOrigin(0.5, 0.5);
    this.placementIndicator.setVisible(false);

    // === Info text ===
    this.infoText = this.add.text(
      10,
      height - 25,
      'Click to dig | WASD scroll | Wheel zoom | ESC cancel placement',
      { fontSize: '11px', color: '#666666' },
    );

    // === Toast ===
    this.toastBg = this.add.rectangle(width / 2, 160, 400, 40, 0x000000, 0.85);
    this.toastBg.setVisible(false);
    this.toastBg.setDepth(100);
    this.toastText = this.add.text(width / 2, 160, '', {
      fontSize: '18px',
      color: '#ffffff',
      fontStyle: 'bold',
    });
    this.toastText.setOrigin(0.5, 0.5);
    this.toastText.setVisible(false);
    this.toastText.setDepth(101);

    // === Event subscriptions ===
    this.eventBus.on(EVENTS.RESOURCE_EARNED, () => this.updateResourceDisplay());
    this.eventBus.on(EVENTS.RESOURCE_SPENT, () => this.updateResourceDisplay());
    this.eventBus.on(EVENTS.CREATURE_SPAWNED, () => this.updateResourceDisplay());
    this.eventBus.on(EVENTS.CREATURE_DIED, () => this.updateResourceDisplay());
    this.eventBus.on(EVENTS.CREATURE_LEFT, () => this.updateResourceDisplay());
    this.eventBus.on(EVENTS.HEART_DAMAGED, () => this.updateResourceDisplay());
    this.eventBus.on(EVENTS.RAID_WARNING, (wave: number) => {
      this.showToast(`Warning: Wave ${wave} approaching!`);
    });
    this.eventBus.on(EVENTS.TOAST, (message: string) => {
      this.showToast(message);
    });
    this.eventBus.on(EVENTS.GAME_LOST, () => {
      this.showToast('GAME OVER — Your dungeon heart has been destroyed!');
    });

    this.updateResourceDisplay();
  }

  private createRoomButton(
    x: number,
    y: number,
    def: RoomDefinition,
  ): {
    bg: Phaser.GameObjects.Rectangle;
    text: Phaser.GameObjects.Text;
    costText: Phaser.GameObjects.Text;
    def: RoomDefinition;
  } {
    const bg = this.add.rectangle(x + (PANEL_WIDTH - 10) / 2, y + BUTTON_HEIGHT / 2, PANEL_WIDTH - 10, BUTTON_HEIGHT, 0x333333, 1);
    bg.setInteractive({ useHandCursor: true });

    const nameText = this.add.text(x + 8, y + 4, def.name, {
      fontSize: '13px',
      color: '#ffffff',
    });

    const costText = this.add.text(x + 8, y + 22, `${def.cost}g (${def.minSize.width}x${def.minSize.height})`, {
      fontSize: '11px',
      color: '#ccaa00',
    });

    bg.on('pointerover', () => {
      bg.setFillStyle(0x555555);
    });
    bg.on('pointerout', () => {
      bg.setFillStyle(0x333333);
    });
    bg.on('pointerdown', () => {
      this.enterPlacementMode(def.type as RoomType);
    });

    return { bg, text: nameText, costText, def };
  }

  private enterPlacementMode(roomType: RoomType): void {
    this.eventBus.emit(EVENTS.PLACEMENT_MODE, roomType);
    const def = this.roomManager.getRoomDefinition(roomType);
    if (def) {
      this.placementIndicator.setText(`Placing: ${def.name} — Click to place, ESC/Right-click to cancel`);
      this.placementIndicator.setVisible(true);
    }
  }

  private showToast(message: string): void {
    this.toastText.setText(message);
    this.toastBg.width = this.toastText.width + 30;
    this.toastText.setVisible(true);
    this.toastBg.setVisible(true);
    this.toastTimer = TOAST_DURATION;
  }

  update(_time: number, delta: number): void {
    // Update toast
    if (this.toastTimer > 0) {
      this.toastTimer -= delta;
      if (this.toastTimer <= 0) {
        this.toastText.setVisible(false);
        this.toastBg.setVisible(false);
      }
    }

    // Update button states (grayed out if can't afford)
    for (const btn of this.roomButtons) {
      const canAfford = this.resourceManager.canAfford(ResourceType.GOLD, btn.def.cost);
      btn.bg.setAlpha(canAfford ? 1.0 : 0.4);
      btn.text.setAlpha(canAfford ? 1.0 : 0.5);
      btn.costText.setAlpha(canAfford ? 1.0 : 0.5);
    }

    this.updateResourceDisplay();
  }

  private updateResourceDisplay(): void {
    const gold = this.resourceManager.getAmount(ResourceType.GOLD);
    const mana = this.resourceManager.getAmount(ResourceType.MANA);
    this.goldText.setText(`Gold: ${gold}`);
    this.manaText.setText(`Mana: ${mana}`);

    const heartHP = this.heroRaidSystem.getHeartHP();
    const heartMax = this.heroRaidSystem.getHeartMaxHP();
    this.heartText.setText(`Heart: ${heartHP}/${heartMax}`);

    const wave = this.heroRaidSystem.getCurrentWave();
    const raidActive = this.heroRaidSystem.isRaidActive();
    this.waveText.setText(`Wave: ${wave}${raidActive ? ' (ACTIVE)' : ''}`);

    const creatureCount = this.creatureManager.getCreatures().length;
    const maxCreatures = this.creatureManager.getMaxCreatures();
    this.creatureText.setText(`Creatures: ${creatureCount}/${maxCreatures}`);
  }
}
