import Phaser from 'phaser';
import { ResourceType, RoomType, RoomDefinition, EVENTS } from '../types';
import { ResourceManager } from '../systems/ResourceManager';
import { RoomManager } from '../systems/RoomManager';
import { HeroRaidSystem } from '../systems/HeroRaidSystem';
import { CreatureManager } from '../systems/CreatureManager';
import { SoundManager } from '../systems/SoundManager';
import { SaveManager, SAVE_SLOT_COUNT } from '../systems/SaveManager';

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
  private soundManager!: SoundManager;
  private saveManager!: SaveManager;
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

  /** Mute toggle button */
  private muteButton!: Phaser.GameObjects.Text;

  /** Pause menu elements */
  private pauseOverlay!: Phaser.GameObjects.Rectangle;
  private pauseContainer!: Phaser.GameObjects.Container;
  private isPaused: boolean = false;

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
    this.soundManager = this.registry.get('soundManager') as SoundManager;
    this.saveManager = this.registry.get('saveManager') as SaveManager;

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

    // === Mute toggle button (top-right, above room panel) ===
    this.muteButton = this.add.text(panelX - 45, 10, '\u266B ON', {
      fontSize: '14px',
      color: '#44cc44',
      backgroundColor: '#000000cc',
      padding: { x: 6, y: 4 },
    });
    this.muteButton.setInteractive({ useHandCursor: true });
    this.muteButton.on('pointerdown', () => {
      this.soundManager.toggleMute();
      this.updateMuteButton();
    });

    // === Pause menu ===
    this.createPauseMenu(width, height);

    // === Event subscriptions ===
    this.eventBus.on(EVENTS.PAUSE_TOGGLE, () => {
      this.togglePauseMenu();
    });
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

  private createPauseMenu(screenWidth: number, screenHeight: number): void {
    // Dark overlay
    this.pauseOverlay = this.add.rectangle(
      screenWidth / 2, screenHeight / 2,
      screenWidth, screenHeight,
      0x000000, 0.7,
    );
    this.pauseOverlay.setDepth(200);
    this.pauseOverlay.setVisible(false);

    // Container for menu items
    this.pauseContainer = this.add.container(screenWidth / 2, screenHeight / 2);
    this.pauseContainer.setDepth(201);
    this.pauseContainer.setVisible(false);

    // Title
    const title = this.add.text(0, -120, 'PAUSED', {
      fontSize: '32px',
      color: '#ffffff',
      fontStyle: 'bold',
    }).setOrigin(0.5);
    this.pauseContainer.add(title);

    // Menu buttons
    const buttonLabels = ['Resume', 'Save Game', 'Load Game', 'Quit to Menu'];
    const buttonActions = [
      () => this.togglePauseMenu(),
      () => this.showSaveSlots('save'),
      () => this.showSaveSlots('load'),
      () => {
        this.togglePauseMenu();
        this.scene.stop('GameScene');
        this.scene.stop('UIScene');
        this.scene.start('MainMenuScene');
      },
    ];

    for (let i = 0; i < buttonLabels.length; i++) {
      const y = -40 + i * 50;
      const btnBg = this.add.rectangle(0, y, 200, 40, 0x444444, 1);
      btnBg.setInteractive({ useHandCursor: true });
      const btnText = this.add.text(0, y, buttonLabels[i], {
        fontSize: '16px',
        color: '#ffffff',
      }).setOrigin(0.5);

      btnBg.on('pointerover', () => btnBg.setFillStyle(0x666666));
      btnBg.on('pointerout', () => btnBg.setFillStyle(0x444444));
      btnBg.on('pointerdown', buttonActions[i]);

      this.pauseContainer.add([btnBg, btnText]);
    }
  }

  private togglePauseMenu(): void {
    this.isPaused = !this.isPaused;
    this.pauseOverlay.setVisible(this.isPaused);
    this.pauseContainer.setVisible(this.isPaused);

    // Hide any slot sub-menus when closing
    if (!this.isPaused) {
      this.hideSaveSlots();
    }
  }

  /** Slot selection sub-menu — created dynamically */
  private slotContainer: Phaser.GameObjects.Container | null = null;

  private showSaveSlots(mode: 'save' | 'load'): void {
    this.hideSaveSlots();

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;
    this.slotContainer = this.add.container(width / 2, height / 2);
    this.slotContainer.setDepth(202);

    const bg = this.add.rectangle(0, 0, 280, 200, 0x222222, 0.95);
    this.slotContainer.add(bg);

    const title = this.add.text(0, -75, mode === 'save' ? 'SELECT SAVE SLOT' : 'SELECT LOAD SLOT', {
      fontSize: '14px', color: '#ffffff', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.slotContainer.add(title);

    for (let i = 0; i < SAVE_SLOT_COUNT; i++) {
      const y = -30 + i * 45;
      const info = this.saveManager.getSlotInfo(i);
      let label = `Slot ${i + 1}: Empty`;
      if (info) {
        const date = new Date(info.timestamp);
        label = `Slot ${i + 1}: Wave ${info.wave} — ${date.toLocaleString()}`;
      }

      const slotBg = this.add.rectangle(0, y, 250, 35, 0x555555, 1);
      slotBg.setInteractive({ useHandCursor: true });
      const slotText = this.add.text(0, y, label, {
        fontSize: '12px', color: '#cccccc',
      }).setOrigin(0.5);

      const slotIndex = i;
      slotBg.on('pointerover', () => slotBg.setFillStyle(0x777777));
      slotBg.on('pointerout', () => slotBg.setFillStyle(0x555555));
      slotBg.on('pointerdown', () => {
        if (mode === 'save') {
          this.eventBus.emit('save:request', slotIndex);
        } else {
          if (this.saveManager.hasSlotData(slotIndex)) {
            this.eventBus.emit('load:request', slotIndex);
            this.togglePauseMenu();
          } else {
            this.eventBus.emit(EVENTS.TOAST, 'No save data in this slot');
          }
        }
        this.hideSaveSlots();
      });

      this.slotContainer.add([slotBg, slotText]);
    }

    // Back button
    const backBg = this.add.rectangle(0, 75, 100, 30, 0x444444, 1);
    backBg.setInteractive({ useHandCursor: true });
    const backText = this.add.text(0, 75, 'Back', {
      fontSize: '13px', color: '#ffffff',
    }).setOrigin(0.5);
    backBg.on('pointerover', () => backBg.setFillStyle(0x666666));
    backBg.on('pointerout', () => backBg.setFillStyle(0x444444));
    backBg.on('pointerdown', () => this.hideSaveSlots());
    this.slotContainer.add([backBg, backText]);
  }

  private hideSaveSlots(): void {
    if (this.slotContainer) {
      this.slotContainer.destroy(true);
      this.slotContainer = null;
    }
  }

  private updateMuteButton(): void {
    if (this.soundManager.isMuted()) {
      this.muteButton.setText('\u266B OFF');
      this.muteButton.setColor('#aa4444');
    } else {
      this.muteButton.setText('\u266B ON');
      this.muteButton.setColor('#44cc44');
    }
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
