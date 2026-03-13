import Phaser from 'phaser';

/**
 * BootScene — loads all assets, shows a loading bar, then transitions to MainMenu.
 * All asset loading happens here, nowhere else.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    // Show loading progress
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    const progressBar = this.add.graphics();
    const progressBox = this.add.graphics();
    progressBox.fillStyle(0x222222, 0.8);
    progressBox.fillRect(width / 2 - 160, height / 2 - 25, 320, 50);

    const loadingText = this.add.text(width / 2, height / 2 - 50, 'Loading...', {
      fontSize: '20px',
      color: '#ffffff',
    });
    loadingText.setOrigin(0.5, 0.5);

    this.load.on('progress', (value: number) => {
      progressBar.clear();
      progressBar.fillStyle(0xaa0000, 1);
      progressBar.fillRect(width / 2 - 150, height / 2 - 15, 300 * value, 30);
    });

    this.load.on('complete', () => {
      progressBar.destroy();
      progressBox.destroy();
      loadingText.destroy();
    });

    // TODO: Load real assets here when they exist
    // For now, we generate placeholder textures in create()
  }

  create(): void {
    // Generate placeholder textures for tiles
    this.generatePlaceholderTextures();

    this.scene.start('MainMenuScene');
  }

  private generatePlaceholderTextures(): void {
    const tileSize = 32;

    // Earth tile — dark brown
    this.createColoredTexture('tile-earth', tileSize, 0x443322);

    // Dug tile — dark grey floor
    this.createColoredTexture('tile-dug', tileSize, 0x555555);

    // Room tile — darker blue-grey
    this.createColoredTexture('tile-room', tileSize, 0x445566);

    // Reinforced wall — light grey
    this.createColoredTexture('tile-reinforced', tileSize, 0x888888);

    // Dungeon heart — red
    this.createColoredTexture('tile-heart', tileSize, 0xcc0000);

    // Creature placeholder — green circle
    this.createCircleTexture('creature-placeholder', tileSize, 0x00cc44);

    // Hero placeholder — blue circle
    this.createCircleTexture('hero-placeholder', tileSize, 0x4444ff);
  }

  private createColoredTexture(key: string, size: number, color: number): void {
    const graphics = this.add.graphics();
    graphics.fillStyle(color, 1);
    graphics.fillRect(0, 0, size, size);
    // Add a subtle border
    graphics.lineStyle(1, 0x000000, 0.3);
    graphics.strokeRect(0, 0, size, size);
    graphics.generateTexture(key, size, size);
    graphics.destroy();
  }

  private createCircleTexture(key: string, size: number, color: number): void {
    const graphics = this.add.graphics();
    graphics.fillStyle(color, 1);
    graphics.fillCircle(size / 2, size / 2, size / 3);
    graphics.generateTexture(key, size, size);
    graphics.destroy();
  }
}
