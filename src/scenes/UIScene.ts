import Phaser from 'phaser';
import { ResourceType, RoomType, RoomDefinition, EVENTS } from '../types';
import { TrapDefinition, TrapCategory, TRAP_EVENTS } from '../types/traps';
import { ResourceManager } from '../systems/ResourceManager';
import { RoomManager } from '../systems/RoomManager';
import { HeroRaidSystem } from '../systems/HeroRaidSystem';
import { CreatureManager } from '../systems/CreatureManager';
import { SoundManager } from '../systems/SoundManager';
import { SaveManager, SAVE_SLOT_COUNT } from '../systems/SaveManager';
import { TrapManager } from '../systems/TrapManager';
import { CraftingSystem } from '../systems/CraftingSystem';
import { TrapUnlockManager } from '../systems/TrapUnlockManager';

/** Panel width */
const PANEL_WIDTH = 200;
/** Button height */
const BUTTON_HEIGHT = 36;
/** Toast display duration (ms) */
const TOAST_DURATION = 3000;
/** Combo popup duration (ms) */
const COMBO_POPUP_DURATION = 2500;

/** Trap category display order and labels */
const TRAP_CATEGORIES: { key: TrapCategory; label: string }[] = [
  { key: 'floor', label: 'Floor Traps' },
  { key: 'wall', label: 'Wall Traps' },
  { key: 'deployable', label: 'Deployable' },
  { key: 'special', label: 'Special' },
];

/**
 * UIScene — overlay scene for HUD, room/trap panel, tooltips, toasts.
 * Runs in parallel with GameScene via scene.launch().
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
  private trapManager!: TrapManager;
  private craftingSystem!: CraftingSystem;
  private trapUnlockManager!: TrapUnlockManager;
  private eventBus!: Phaser.Events.EventEmitter;

  /** Active tab: 'rooms' or 'traps' */
  private activeTab: 'rooms' | 'traps' = 'rooms';

  /** Room buttons */
  private roomButtons: {
    bg: Phaser.GameObjects.Rectangle;
    text: Phaser.GameObjects.Text;
    costText: Phaser.GameObjects.Text;
    def: RoomDefinition;
  }[] = [];

  /** Room panel container (all room button elements) */
  private roomPanelContainer!: Phaser.GameObjects.Container;

  /** Trap panel container */
  private trapPanelContainer!: Phaser.GameObjects.Container;

  /** Trap buttons for affordability updates */
  private trapButtons: {
    bg: Phaser.GameObjects.Rectangle;
    text: Phaser.GameObjects.Text;
    subText: Phaser.GameObjects.Text;
    def: TrapDefinition;
  }[] = [];

  /** Crafting queue display elements */
  private craftQueueTexts: Phaser.GameObjects.Text[] = [];
  private craftQueueContainer!: Phaser.GameObjects.Container;

  /** Research queue display elements */
  private researchQueueTexts: Phaser.GameObjects.Text[] = [];
  private researchQueueContainer!: Phaser.GameObjects.Container;

  /** Tab buttons */
  private roomTabBg!: Phaser.GameObjects.Rectangle;
  private trapTabBg!: Phaser.GameObjects.Rectangle;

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

  /** Combo popup */
  private comboText!: Phaser.GameObjects.Text;
  private comboBg!: Phaser.GameObjects.Rectangle;
  private comboTimer: number = 0;

  /** Direction selector container */
  private directionContainer: Phaser.GameObjects.Container | null = null;

  /** Trap info popup container */
  private trapInfoContainer: Phaser.GameObjects.Container | null = null;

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
    this.trapManager = this.registry.get('trapManager') as TrapManager;
    this.craftingSystem = this.registry.get('craftingSystem') as CraftingSystem;
    this.trapUnlockManager = this.registry.get('trapUnlockManager') as TrapUnlockManager;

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

    // === Right-side panel ===
    const panelX = width - PANEL_WIDTH;
    const panelBg = this.add.graphics();
    panelBg.fillStyle(0x000000, 0.8);
    panelBg.fillRect(panelX, 0, PANEL_WIDTH, height);

    // === Tab buttons ===
    const tabY = 5;
    const tabW = (PANEL_WIDTH - 15) / 2;
    this.roomTabBg = this.add.rectangle(panelX + 5 + tabW / 2, tabY + 14, tabW, 28, 0x555555, 1);
    this.roomTabBg.setInteractive({ useHandCursor: true });
    const roomTabText = this.add.text(panelX + 5 + tabW / 2, tabY + 14, 'Rooms', {
      fontSize: '13px', color: '#ffffff', fontStyle: 'bold',
    }).setOrigin(0.5);

    this.trapTabBg = this.add.rectangle(panelX + 10 + tabW + tabW / 2, tabY + 14, tabW, 28, 0x333333, 1);
    this.trapTabBg.setInteractive({ useHandCursor: true });
    const trapTabText = this.add.text(panelX + 10 + tabW + tabW / 2, tabY + 14, 'Traps', {
      fontSize: '13px', color: '#aaaaaa', fontStyle: 'bold',
    }).setOrigin(0.5);

    this.roomTabBg.on('pointerdown', () => {
      this.setActiveTab('rooms');
      roomTabText.setColor('#ffffff');
      trapTabText.setColor('#aaaaaa');
    });
    this.trapTabBg.on('pointerdown', () => {
      this.setActiveTab('traps');
      trapTabText.setColor('#ffffff');
      roomTabText.setColor('#aaaaaa');
    });

    // === Room panel (inside container) ===
    this.roomPanelContainer = this.add.container(0, 0);
    this.createRoomPanel(panelX);

    // === Trap panel (inside container) ===
    this.trapPanelContainer = this.add.container(0, 0);
    this.trapPanelContainer.setVisible(false);
    this.createTrapPanel(panelX);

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

    // === Combo popup (below toast) ===
    this.comboBg = this.add.rectangle(width / 2, 210, 350, 35, 0x442200, 0.9);
    this.comboBg.setVisible(false);
    this.comboBg.setDepth(100);
    this.comboText = this.add.text(width / 2, 210, '', {
      fontSize: '16px',
      color: '#ffaa00',
      fontStyle: 'bold',
    });
    this.comboText.setOrigin(0.5, 0.5);
    this.comboText.setVisible(false);
    this.comboText.setDepth(101);

    // === Mute toggle button (top-right, above panel) ===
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

    // Combo popup
    this.eventBus.on(TRAP_EVENTS.COMBO_TRIGGERED, (event: { comboName: string }) => {
      this.showComboPopup(event.comboName);
    });

    this.updateResourceDisplay();
  }

  // ==================== TAB SWITCHING ====================

  private setActiveTab(tab: 'rooms' | 'traps'): void {
    this.activeTab = tab;

    if (tab === 'rooms') {
      this.roomTabBg.setFillStyle(0x555555);
      this.trapTabBg.setFillStyle(0x333333);
      this.roomPanelContainer.setVisible(true);
      this.trapPanelContainer.setVisible(false);
    } else {
      this.roomTabBg.setFillStyle(0x333333);
      this.trapTabBg.setFillStyle(0x555555);
      this.roomPanelContainer.setVisible(false);
      this.trapPanelContainer.setVisible(true);
    }

    // Cancel any active placement
    this.eventBus.emit(EVENTS.PLACEMENT_CANCEL);
    this.eventBus.emit(EVENTS.TRAP_PLACEMENT_CANCEL);
    this.placementIndicator.setVisible(false);
    this.hideDirectionSelector();
  }

  // ==================== ROOM PANEL ====================

  private createRoomPanel(panelX: number): void {
    let buttonY = 40;
    const roomDefs = this.roomManager.getAllRoomDefinitions();
    for (const def of roomDefs) {
      const btn = this.createRoomButton(panelX + 5, buttonY, def);
      this.roomButtons.push(btn);
      this.roomPanelContainer.add([btn.bg, btn.text, btn.costText]);
      buttonY += BUTTON_HEIGHT + 4;
    }

    const sellText = this.add.text(panelX + 10, buttonY + 10, 'Right-click\nroom to sell', {
      fontSize: '11px',
      color: '#888888',
    });
    this.roomPanelContainer.add(sellText);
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

    const nameText = this.add.text(x + 8, y + 3, def.name, {
      fontSize: '12px',
      color: '#ffffff',
    });

    const costText = this.add.text(x + 8, y + 19, `${def.cost}g (${def.minSize.width}x${def.minSize.height})`, {
      fontSize: '10px',
      color: '#ccaa00',
    });

    bg.on('pointerover', () => bg.setFillStyle(0x555555));
    bg.on('pointerout', () => bg.setFillStyle(0x333333));
    bg.on('pointerdown', () => {
      this.enterRoomPlacementMode(def.type as RoomType);
    });

    return { bg, text: nameText, costText, def };
  }

  private enterRoomPlacementMode(roomType: RoomType): void {
    this.eventBus.emit(EVENTS.PLACEMENT_MODE, roomType);
    const def = this.roomManager.getRoomDefinition(roomType);
    if (def) {
      this.placementIndicator.setText(`Placing: ${def.name} — Click to place, ESC/Right-click to cancel`);
      this.placementIndicator.setVisible(true);
    }
  }

  // ==================== TRAP PANEL ====================

  private createTrapPanel(panelX: number): void {
    let y = 40;
    const allDefs = this.trapManager.getAllDefinitions();

    for (const cat of TRAP_CATEGORIES) {
      const categoryDefs = allDefs.filter((d) => d.category === cat.key);
      if (categoryDefs.length === 0) continue;

      // Category header
      const header = this.add.text(panelX + 10, y, cat.label, {
        fontSize: '11px',
        color: '#aaaaaa',
        fontStyle: 'bold',
      });
      this.trapPanelContainer.add(header);
      y += 18;

      for (const def of categoryDefs) {
        const btn = this.createTrapButton(panelX + 5, y, def);
        this.trapButtons.push(btn);
        this.trapPanelContainer.add([btn.bg, btn.text, btn.subText]);
        y += BUTTON_HEIGHT + 3;
      }

      y += 4; // gap between categories
    }

    // === Crafting queue section ===
    const queueLabel = this.add.text(panelX + 10, y + 4, 'Crafting Queue', {
      fontSize: '11px',
      color: '#aaaaaa',
      fontStyle: 'bold',
    });
    this.trapPanelContainer.add(queueLabel);
    y += 22;

    this.craftQueueContainer = this.add.container(0, 0);
    this.trapPanelContainer.add(this.craftQueueContainer);

    // Placeholder for queue items (updated each frame)
    for (let i = 0; i < 5; i++) {
      const qt = this.add.text(panelX + 12, y + i * 16, '', {
        fontSize: '10px',
        color: '#cccccc',
      });
      this.craftQueueTexts.push(qt);
      this.craftQueueContainer.add(qt);
    }
    y += 5 * 16 + 4;

    // === Research queue section ===
    const researchLabel = this.add.text(panelX + 10, y, 'Research Queue', {
      fontSize: '11px',
      color: '#aaaaaa',
      fontStyle: 'bold',
    });
    this.trapPanelContainer.add(researchLabel);
    y += 18;

    this.researchQueueContainer = this.add.container(0, 0);
    this.trapPanelContainer.add(this.researchQueueContainer);

    for (let i = 0; i < 3; i++) {
      const rt = this.add.text(panelX + 12, y + i * 16, '', {
        fontSize: '10px',
        color: '#bb88ff',
      });
      this.researchQueueTexts.push(rt);
      this.researchQueueContainer.add(rt);
    }
  }

  private createTrapButton(
    x: number,
    y: number,
    def: TrapDefinition,
  ): {
    bg: Phaser.GameObjects.Rectangle;
    text: Phaser.GameObjects.Text;
    subText: Phaser.GameObjects.Text;
    def: TrapDefinition;
  } {
    const bg = this.add.rectangle(x + (PANEL_WIDTH - 10) / 2, y + BUTTON_HEIGHT / 2, PANEL_WIDTH - 10, BUTTON_HEIGHT, 0x333333, 1);
    bg.setInteractive({ useHandCursor: true });

    const nameText = this.add.text(x + 8, y + 2, def.name, {
      fontSize: '11px',
      color: '#ffffff',
    });

    const inv = this.trapManager.getInventory().get(def.id) ?? 0;
    const subText = this.add.text(x + 8, y + 17, `${def.cost}g | Inv:${inv}`, {
      fontSize: '9px',
      color: '#ccaa00',
    });

    bg.on('pointerover', () => {
      bg.setFillStyle(0x555555);
      this.showTrapTooltip(def, x, y);
    });
    bg.on('pointerout', () => {
      bg.setFillStyle(0x333333);
      this.hideTrapTooltip();
    });
    bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.trapUnlockManager.isUnlocked(def.id)) {
        // Locked: try to research
        this.tryResearchTrap(def);
        return;
      }
      if (pointer.rightButtonDown()) {
        // Right-click: place from inventory
        this.enterTrapPlacementMode(def);
      } else {
        // Left-click: queue crafting
        this.queueTrapCraft(def);
      }
    });

    return { bg, text: nameText, subText, def };
  }

  private tryResearchTrap(def: TrapDefinition): void {
    const unlockDef = this.trapUnlockManager.getUnlockDef(def.id);
    if (!unlockDef) return;

    if (unlockDef.type === 'research') {
      const success = this.trapUnlockManager.queueResearch(def.id);
      if (success) {
        this.showToast(`Research started: ${def.name}`);
      }
    } else if (unlockDef.type === 'condition') {
      this.showToast(`Locked: ${unlockDef.description}`);
    }
  }

  private queueTrapCraft(def: TrapDefinition): void {
    const success = this.craftingSystem.queueCraft(def.id);
    if (success) {
      this.showToast(`Queued: ${def.name}`);
    }
  }

  private enterTrapPlacementMode(def: TrapDefinition): void {
    const inv = this.trapManager.getInventory().get(def.id) ?? 0;
    if (inv <= 0) {
      this.showToast('No traps in inventory. Craft one first!');
      return;
    }

    // Wall traps and boulder need direction selection
    if (def.category === 'wall' || def.id === 'boulder') {
      this.showDirectionSelector(def);
      return;
    }

    this.eventBus.emit(EVENTS.TRAP_PLACEMENT_MODE, { trapId: def.id, facing: 'north' });
    this.placementIndicator.setText(`Placing: ${def.name} — Click to place, ESC to cancel`);
    this.placementIndicator.setVisible(true);
  }

  // ==================== DIRECTION SELECTOR ====================

  private showDirectionSelector(def: TrapDefinition): void {
    this.hideDirectionSelector();

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;
    this.directionContainer = this.add.container(width / 2, height / 2);
    this.directionContainer.setDepth(150);

    const bg = this.add.rectangle(0, 0, 200, 180, 0x222222, 0.95);
    this.directionContainer.add(bg);

    const title = this.add.text(0, -65, `${def.name}: Facing?`, {
      fontSize: '14px', color: '#ffffff', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.directionContainer.add(title);

    const directions: { label: string; dir: string; dx: number; dy: number }[] = [
      { label: 'North', dir: 'north', dx: 0, dy: -25 },
      { label: 'South', dir: 'south', dx: 0, dy: 25 },
      { label: 'West', dir: 'west', dx: -50, dy: 0 },
      { label: 'East', dir: 'east', dx: 50, dy: 0 },
    ];

    for (const d of directions) {
      const btnBg = this.add.rectangle(d.dx, d.dy, 80, 30, 0x555555, 1);
      btnBg.setInteractive({ useHandCursor: true });
      const btnText = this.add.text(d.dx, d.dy, d.label, {
        fontSize: '12px', color: '#ffffff',
      }).setOrigin(0.5);

      btnBg.on('pointerover', () => btnBg.setFillStyle(0x777777));
      btnBg.on('pointerout', () => btnBg.setFillStyle(0x555555));
      btnBg.on('pointerdown', () => {
        this.hideDirectionSelector();
        this.eventBus.emit(EVENTS.TRAP_PLACEMENT_MODE, { trapId: def.id, facing: d.dir });
        this.placementIndicator.setText(`Placing: ${def.name} (${d.label}) — Click to place, ESC to cancel`);
        this.placementIndicator.setVisible(true);
      });

      this.directionContainer.add([btnBg, btnText]);
    }

    // Cancel button
    const cancelBg = this.add.rectangle(0, 60, 80, 25, 0x444444, 1);
    cancelBg.setInteractive({ useHandCursor: true });
    const cancelText = this.add.text(0, 60, 'Cancel', {
      fontSize: '11px', color: '#cccccc',
    }).setOrigin(0.5);
    cancelBg.on('pointerdown', () => this.hideDirectionSelector());
    this.directionContainer.add([cancelBg, cancelText]);
  }

  private hideDirectionSelector(): void {
    if (this.directionContainer) {
      this.directionContainer.destroy(true);
      this.directionContainer = null;
    }
  }

  // ==================== TRAP TOOLTIP ====================

  private tooltipContainer: Phaser.GameObjects.Container | null = null;

  private showTrapTooltip(def: TrapDefinition, _btnX: number, btnY: number): void {
    this.hideTrapTooltip();

    const panelX = this.cameras.main.width - PANEL_WIDTH;
    const tipX = panelX - 210;
    const tipY = Math.min(btnY, this.cameras.main.height - 150);

    this.tooltipContainer = this.add.container(0, 0);
    this.tooltipContainer.setDepth(120);

    const bg = this.add.rectangle(tipX + 100, tipY + 60, 200, 120, 0x111111, 0.95);
    this.tooltipContainer.add(bg);

    const lines: string[] = [
      def.name,
      def.description,
      `Dmg: ${def.damage} | Range: ${def.triggerRange}`,
      `Charges: ${def.maxCharges === -1 ? 'Unlimited' : def.maxCharges}`,
      `Craft: ${def.craftTime}s | Recharge: ${def.rechargeCost}g`,
    ];

    let ty = tipY + 12;
    for (let i = 0; i < lines.length; i++) {
      const color = i === 0 ? '#ffcc00' : (i === 1 ? '#aaaaaa' : '#cccccc');
      const fontSize = i === 0 ? '12px' : (i === 1 ? '10px' : '10px');
      const t = this.add.text(tipX + 8, ty, lines[i], {
        fontSize, color, wordWrap: { width: 190 },
      });
      this.tooltipContainer.add(t);
      ty += i === 1 ? t.height + 4 : 14;
    }

    // Adjust bg height
    bg.height = ty - tipY + 8;
    bg.y = tipY + bg.height / 2;
  }

  private hideTrapTooltip(): void {
    if (this.tooltipContainer) {
      this.tooltipContainer.destroy(true);
      this.tooltipContainer = null;
    }
  }

  // ==================== TRAP INFO POPUP (placed trap) ====================

  showTrapInfo(trapId: string): void {
    this.hideTrapInfo();

    const trap = this.trapManager.getTraps().find((t) => t.id === trapId);
    if (!trap) return;

    const def = this.trapManager.getDefinition(trap.definitionId);
    if (!def) return;

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;
    this.trapInfoContainer = this.add.container(width / 2, height / 2);
    this.trapInfoContainer.setDepth(160);

    const bg = this.add.rectangle(0, 0, 280, 200, 0x111111, 0.95);
    this.trapInfoContainer.add(bg);

    const chargeStr = def.maxCharges === -1 ? 'Unlimited' : `${trap.currentCharges}/${def.maxCharges}`;
    const lines = [
      def.name,
      `State: ${trap.state}`,
      `Charges: ${chargeStr}`,
      `Damage dealt: ${trap.totalDamageDealt}`,
      `Triggers: ${trap.triggerCount} | Kills: ${trap.killCount}`,
    ];

    let ly = -80;
    for (let i = 0; i < lines.length; i++) {
      const color = i === 0 ? '#ffcc00' : '#cccccc';
      const t = this.add.text(0, ly, lines[i], {
        fontSize: i === 0 ? '16px' : '12px',
        color,
      }).setOrigin(0.5);
      this.trapInfoContainer.add(t);
      ly += 22;
    }

    // Recharge button (if depleted)
    if (trap.state === 'DEPLETED' && def.rechargeCost > 0) {
      const rechBg = this.add.rectangle(0, ly + 10, 140, 30, 0x446644, 1);
      rechBg.setInteractive({ useHandCursor: true });
      const rechText = this.add.text(0, ly + 10, `Recharge (${def.rechargeCost}g)`, {
        fontSize: '12px', color: '#ffffff',
      }).setOrigin(0.5);
      rechBg.on('pointerdown', () => {
        this.trapManager.rechargeTrap(trap.id);
        this.hideTrapInfo();
      });
      this.trapInfoContainer.add([rechBg, rechText]);
      ly += 40;
    }

    // Remove button
    const rmBg = this.add.rectangle(-50, ly + 10, 80, 25, 0x664444, 1);
    rmBg.setInteractive({ useHandCursor: true });
    const rmText = this.add.text(-50, ly + 10, 'Remove', {
      fontSize: '11px', color: '#ffffff',
    }).setOrigin(0.5);
    rmBg.on('pointerdown', () => {
      this.trapManager.removeTrap(trap.id);
      this.hideTrapInfo();
    });

    // Close button
    const closeBg = this.add.rectangle(50, ly + 10, 80, 25, 0x444444, 1);
    closeBg.setInteractive({ useHandCursor: true });
    const closeText = this.add.text(50, ly + 10, 'Close', {
      fontSize: '11px', color: '#ffffff',
    }).setOrigin(0.5);
    closeBg.on('pointerdown', () => this.hideTrapInfo());

    this.trapInfoContainer.add([rmBg, rmText, closeBg, closeText]);
  }

  hideTrapInfo(): void {
    if (this.trapInfoContainer) {
      this.trapInfoContainer.destroy(true);
      this.trapInfoContainer = null;
    }
  }

  // ==================== COMBO POPUP ====================

  private showComboPopup(comboName: string): void {
    this.comboText.setText(`COMBO: ${comboName}!`);
    this.comboBg.width = this.comboText.width + 30;
    this.comboText.setVisible(true);
    this.comboBg.setVisible(true);
    this.comboTimer = COMBO_POPUP_DURATION;
  }

  // ==================== TOAST ====================

  private showToast(message: string): void {
    this.toastText.setText(message);
    this.toastBg.width = this.toastText.width + 30;
    this.toastText.setVisible(true);
    this.toastBg.setVisible(true);
    this.toastTimer = TOAST_DURATION;
  }

  // ==================== UPDATE ====================

  update(_time: number, delta: number): void {
    // Update toast
    if (this.toastTimer > 0) {
      this.toastTimer -= delta;
      if (this.toastTimer <= 0) {
        this.toastText.setVisible(false);
        this.toastBg.setVisible(false);
      }
    }

    // Update combo popup
    if (this.comboTimer > 0) {
      this.comboTimer -= delta;
      if (this.comboTimer <= 0) {
        this.comboText.setVisible(false);
        this.comboBg.setVisible(false);
      }
    }

    // Update button states (grayed out if can't afford)
    for (const btn of this.roomButtons) {
      const canAfford = this.resourceManager.canAfford(ResourceType.GOLD, btn.def.cost);
      btn.bg.setAlpha(canAfford ? 1.0 : 0.4);
      btn.text.setAlpha(canAfford ? 1.0 : 0.5);
      btn.costText.setAlpha(canAfford ? 1.0 : 0.5);
    }

    // Update trap button states
    if (this.activeTab === 'traps') {
      for (const btn of this.trapButtons) {
        const unlocked = this.trapUnlockManager.isUnlocked(btn.def.id);
        if (!unlocked) {
          const unlockDef = this.trapUnlockManager.getUnlockDef(btn.def.id);
          const desc = unlockDef ? unlockDef.description : 'Locked';
          btn.subText.setText(desc);
          btn.text.setColor('#666666');
          btn.bg.setAlpha(0.5);
          btn.text.setAlpha(0.6);
          btn.subText.setAlpha(0.6);
          continue;
        }

        btn.text.setColor('#ffffff');
        const inv = this.trapManager.getInventory().get(btn.def.id) ?? 0;
        const canAfford = this.resourceManager.canAfford(ResourceType.GOLD, btn.def.cost);
        btn.subText.setText(`${btn.def.cost}g | Inv:${inv}`);
        btn.bg.setAlpha(canAfford || inv > 0 ? 1.0 : 0.4);
        btn.text.setAlpha(canAfford || inv > 0 ? 1.0 : 0.5);
        btn.subText.setAlpha(canAfford || inv > 0 ? 1.0 : 0.5);
      }

      // Update crafting queue
      this.updateCraftingQueueDisplay();

      // Update research queue
      this.updateResearchQueueDisplay();
    }

    this.updateResourceDisplay();
  }

  private updateCraftingQueueDisplay(): void {
    const queue = this.craftingSystem.getQueue();
    for (let i = 0; i < this.craftQueueTexts.length; i++) {
      if (i < queue.length) {
        const item = queue[i];
        const def = this.craftingSystem.getDefinition(item.trapId);
        const name = def ? def.name : item.trapId;
        const remaining = Math.ceil(item.remainingTime);
        const prefix = i === 0 ? '>> ' : '   ';
        this.craftQueueTexts[i].setText(`${prefix}${name} (${remaining}s)`);
        this.craftQueueTexts[i].setVisible(true);
      } else {
        this.craftQueueTexts[i].setVisible(false);
      }
    }
  }

  private updateResearchQueueDisplay(): void {
    const queue = this.trapUnlockManager.getResearchQueue();
    for (let i = 0; i < this.researchQueueTexts.length; i++) {
      if (i < queue.length) {
        const item = queue[i];
        const remaining = Math.ceil(item.remainingTime);
        const prefix = i === 0 ? '>> ' : '   ';
        this.researchQueueTexts[i].setText(`${prefix}${item.trapId} (${remaining}s)`);
        this.researchQueueTexts[i].setVisible(true);
      } else {
        this.researchQueueTexts[i].setVisible(false);
      }
    }
  }

  // ==================== PAUSE MENU ====================

  private createPauseMenu(screenWidth: number, screenHeight: number): void {
    this.pauseOverlay = this.add.rectangle(
      screenWidth / 2, screenHeight / 2,
      screenWidth, screenHeight,
      0x000000, 0.7,
    );
    this.pauseOverlay.setDepth(200);
    this.pauseOverlay.setVisible(false);

    this.pauseContainer = this.add.container(screenWidth / 2, screenHeight / 2);
    this.pauseContainer.setDepth(201);
    this.pauseContainer.setVisible(false);

    const title = this.add.text(0, -120, 'PAUSED', {
      fontSize: '32px',
      color: '#ffffff',
      fontStyle: 'bold',
    }).setOrigin(0.5);
    this.pauseContainer.add(title);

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

    if (!this.isPaused) {
      this.hideSaveSlots();
    }
  }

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
