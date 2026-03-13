import Phaser from 'phaser';

/**
 * MainMenuScene — title screen with start button.
 * Thin orchestrator — just UI and input, no game logic.
 */
export class MainMenuScene extends Phaser.Scene {
  constructor() {
    super({ key: 'MainMenuScene' });
  }

  create(): void {
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    // Background
    this.cameras.main.setBackgroundColor(0x1a0a00);

    // Title
    const title = this.add.text(width / 2, height / 3, 'DUNGEON KEEPER', {
      fontSize: '48px',
      color: '#cc0000',
      fontStyle: 'bold',
    });
    title.setOrigin(0.5, 0.5);

    // Subtitle
    const subtitle = this.add.text(width / 2, height / 3 + 60, 'Build. Defend. Conquer.', {
      fontSize: '18px',
      color: '#888888',
    });
    subtitle.setOrigin(0.5, 0.5);

    // Start button
    const startButton = this.add.text(width / 2, height / 2 + 40, '[ START GAME ]', {
      fontSize: '28px',
      color: '#ffcc00',
    });
    startButton.setOrigin(0.5, 0.5);
    startButton.setInteractive({ useHandCursor: true });

    startButton.on('pointerover', () => {
      startButton.setColor('#ffffff');
    });

    startButton.on('pointerout', () => {
      startButton.setColor('#ffcc00');
    });

    startButton.on('pointerdown', () => {
      this.startGame();
    });

    // Instructions
    const instructions = this.add.text(
      width / 2,
      height - 80,
      'Click tiles to dig | Right-click to place rooms | WASD to scroll',
      {
        fontSize: '14px',
        color: '#666666',
      },
    );
    instructions.setOrigin(0.5, 0.5);
  }

  private startGame(): void {
    this.scene.start('GameScene');
    this.scene.launch('UIScene');
  }
}
