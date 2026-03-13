import Phaser from 'phaser';
import { ResourceType, EVENTS } from '../types';
import { ResourceManager } from '../systems/ResourceManager';

/**
 * UIScene — overlay scene for HUD, menus, tooltips.
 * Runs in parallel with GameScene via scene.launch().
 * Camera is fixed (no scrolling/zooming).
 * Reads state and emits input events — no game logic here.
 */
export class UIScene extends Phaser.Scene {
  private goldText!: Phaser.GameObjects.Text;
  private manaText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  private resourceManager!: ResourceManager;

  constructor() {
    super({ key: 'UIScene' });
  }

  create(): void {
    // Get shared references from registry
    const eventBus = this.registry.get('eventBus') as Phaser.Events.EventEmitter;
    this.resourceManager = this.registry.get('resourceManager') as ResourceManager;

    // HUD background panel
    const panelWidth = 250;
    const panel = this.add.graphics();
    panel.fillStyle(0x000000, 0.7);
    panel.fillRect(0, 0, panelWidth, 100);

    // Gold display
    this.goldText = this.add.text(16, 16, '', {
      fontSize: '18px',
      color: '#ffcc00',
    });

    // Mana display
    this.manaText = this.add.text(16, 44, '', {
      fontSize: '18px',
      color: '#4488ff',
    });

    // Info text at bottom
    this.infoText = this.add.text(16, this.cameras.main.height - 30, 'Click tiles to dig | Scroll wheel to zoom | WASD to move', {
      fontSize: '12px',
      color: '#888888',
    });

    // Subscribe to resource events
    eventBus.on(EVENTS.RESOURCE_EARNED, () => this.updateResourceDisplay());
    eventBus.on(EVENTS.RESOURCE_SPENT, () => this.updateResourceDisplay());
    eventBus.on(EVENTS.TILE_DUG, () => {
      // TODO: Show dig feedback animation
    });

    // Initial display
    this.updateResourceDisplay();
  }

  private updateResourceDisplay(): void {
    const gold = this.resourceManager.getAmount(ResourceType.GOLD);
    const mana = this.resourceManager.getAmount(ResourceType.MANA);
    this.goldText.setText(`Gold: ${gold}`);
    this.manaText.setText(`Mana: ${mana}`);
  }

  // TODO: Add room placement UI panel
  // TODO: Add creature info panel on click
  // TODO: Add wave warning UI
  // TODO: Add minimap
}
