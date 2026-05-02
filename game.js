/**
 * Magamania - Atari Classic Clone
 * 
 * Logic Implementation:
 * - Canvas-based 8-bit rendering
 * - Web Audio API for sound effects
 * - OOP for Entities (Player, Enemy, Projectile)
 */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game constants
const WIDTH = 640;
const HEIGHT = 480;
canvas.width = WIDTH;
canvas.height = HEIGHT;

const PLAYER_SPEED = 5;
const BULLET_SPEED = 12; // Mais rápido para sensação arcade
const INITIAL_ENERGY = 100;
const ENERGY_DEPLETION_RATE = 0.05; // Per frame
const LIVES_START = 3;

// Game State
let shake = 0;
let score = 0;
let highScore = localStorage.getItem('magamania-highscore') || 0;
let lives = LIVES_START;
let energy = INITIAL_ENERGY;
let level = 1;
let levelStartTimer = 0;
let gameOver = false;
let gamePaused = true;
let keys = {};

// Mobile controls state
let touchLeft = false;
let touchRight = false;
let touchShoot = false;

// Entities
let player;
let bullets = [];
let enemies = [];
let particles = [];

// DOM Elements
const scoreEl = document.getElementById('score');
const highScoreEl = document.getElementById('high-score');
const livesEl = document.getElementById('lives');
const energyBar = document.getElementById('energy-bar');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayMsg = document.getElementById('overlay-msg');

// Sound Engine
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type) {
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    if (type === 'laser') {
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(110, audioCtx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.1);
    } else if (type === 'explosion') {
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(100, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.3);
        gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.3);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.3);
    } else if (type === 'beep') {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(440, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.1);
    }
}

// Sprites (Procedural 8-bit) - Refined for better look
const sprites = {
    player: createPixelSprite([
        "   #   ",
        "  ###  ",
        " ##### ",
        "#######",
        "### ###"
    ], ['#00FFFF']),
    hamburger: createPixelSprite([
        "  #####  ",
        " ####### ",
        "#########",
        "#########",
        " ####### "
    ], ['#FFD700', '#8B4513']),
    cookie: createPixelSprite([
        "  ###  ",
        " #.#.# ",
        "#######",
        " #.#.# ",
        "  ###  "
    ], ['#D2B48C', '#4B2600']),
    iron: createPixelSprite([
        "  #### ",
        " ##### ",
        "#######",
        "#######",
        "#######"
    ], ['#C0C0C0']),
    bowtie: createPixelSprite([
        "##   ##",
        "### ###",
        " ##### ",
        "  ###  ",
        " ##### ",
        "### ###",
        "##   ##"
    ], ['#FF00FF']),
    diamond: createPixelSprite([
        "   #   ",
        "  ###  ",
        " ##### ",
        "#######",
        " ##### ",
        "  ###  ",
        "   #   "
    ], ['#FFFFFF'])
};

// Background Stars
let stars = [];
for(let i=0; i<50; i++) {
    stars.push({
        x: Math.random() * WIDTH,
        y: Math.random() * HEIGHT,
        size: Math.random() * 2,
        speed: Math.random() * 0.5 + 0.1
    });
}

function drawStars() {
    ctx.fillStyle = '#FFF';
    stars.forEach(star => {
        ctx.fillRect(star.x, star.y, star.size, star.size);
        star.y += star.speed;
        if (star.y > HEIGHT) star.y = 0;
    });
}

const waveTypes = ['hamburger', 'cookie', 'iron', 'bowtie', 'diamond'];

function createPixelSprite(matrix, colors) {
    const size = 4;
    const canvas = document.createElement('canvas');
    canvas.width = matrix[0].length * size;
    canvas.height = matrix.length * size;
    const ctx = canvas.getContext('2d');
    
    matrix.forEach((row, y) => {
        row.split('').forEach((char, x) => {
            if (char === '#') {
                ctx.fillStyle = colors[0];
                ctx.fillRect(x * size, y * size, size, size);
            } else if (char === '.') {
                ctx.fillStyle = colors[1] || colors[0];
                ctx.fillRect(x * size, y * size, size, size);
            }
        });
    });
    return canvas;
}

// Classes
class Player {
    constructor() {
        this.width = sprites.player.width;
        this.height = sprites.player.height;
        this.x = WIDTH / 2 - this.width / 2;
        this.y = HEIGHT - 60;
        this.vx = 0; // Velocity X
        this.canShoot = true;
        this.accel = 0.8;
        this.friction = 0.85;
    }

    draw() {
        ctx.save();
        // Tilting effect
        const tilt = this.vx * 0.05;
        ctx.translate(this.x + this.width/2, this.y + this.height/2);
        ctx.rotate(tilt);
        ctx.drawImage(sprites.player, -this.width/2, -this.height/2);
        
        // Thruster effect
        if (Math.abs(this.vx) > 0.1 || Math.random() > 0.5) {
            ctx.fillStyle = Math.random() > 0.5 ? '#FF4500' : '#FFFF00';
            const ty = this.height/2;
            ctx.fillRect(-this.width/2 + 4, ty, 4, 4 + Math.random() * 8);
            ctx.fillRect(this.width/2 - 8, ty, 4, 4 + Math.random() * 8);
        }
        ctx.restore();
    }

    update() {
        if (keys['ArrowLeft'] || touchLeft) this.vx -= this.accel;
        if (keys['ArrowRight'] || touchRight) this.vx += this.accel;
        
        this.vx *= this.friction;
        this.x += this.vx;

        // Boundaries
        if (this.x < 0) { this.x = 0; this.vx = 0; }
        if (this.x > WIDTH - this.width) { this.x = WIDTH - this.width; this.vx = 0; }
        
        if ((keys['Space'] || touchShoot) && this.canShoot) {
            this.shoot();
            this.canShoot = false;
            setTimeout(() => this.canShoot = true, 150);
        }
    }

    shoot() {
        bullets.push(new Bullet(this.x + this.width / 2 - 2, this.y));
        playSound('laser');
    }
}

class Bullet {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.width = 4;
        this.height = 12;
    }

    draw() {
        ctx.fillStyle = '#FFF';
        ctx.fillRect(this.x, this.y, this.width, this.height);
    }

    update() {
        this.y -= BULLET_SPEED;
    }
}

class Enemy {
    constructor(x, y, type, pattern) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.sprite = sprites[type];
        this.width = this.sprite.width;
        this.height = this.sprite.height;
        this.dx = 2 + (level * 0.3);
        this.dy = 0.4 + (level * 0.1);
        this.originalX = x;
        this.angle = 0;
        this.state = 0; // Para comportamentos complexos
    }

    draw() {
        ctx.drawImage(this.sprite, this.x, this.y);
    }

    update() {
        this.angle += 0.05;
        
        switch(this.type) {
            case 'hamburger': // Zigue-zague largo
                this.x = this.originalX + Math.sin(this.angle * 0.5) * 80;
                this.y += this.dy;
                break;
            case 'cookie': // Zigue-zague rápido e estreito
                this.x = this.originalX + Math.sin(this.angle * 1.5) * 40;
                this.y += this.dy * 1.2;
                break;
            case 'iron': // Movimento de borda a borda (Atari style)
                this.x += this.dx;
                if (this.x <= 10 || this.x >= WIDTH - this.width - 10) {
                    this.dx *= -1;
                    this.y += 20; // Desce um degrau
                }
                break;
            case 'bowtie': // Movimento em "S"
                this.x = this.originalX + Math.cos(this.angle) * 60;
                this.y += this.dy;
                break;
            case 'diamond': // Desce rápido e para
                if (this.y < 100 + (level * 10)) {
                    this.y += this.dy * 3;
                } else {
                    this.x += this.dx * 1.5;
                    if (this.x <= 20 || this.x >= WIDTH - this.width - 20) this.dx *= -1;
                }
                break;
        }
    }
}

class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.size = Math.random() * 6 + 2;
        this.dx = (Math.random() - 0.5) * 10;
        this.dy = (Math.random() - 0.5) * 10;
        this.life = 1.0;
        this.decay = Math.random() * 0.02 + 0.01;
    }

    draw() {
        ctx.save();
        ctx.globalAlpha = this.life;
        ctx.fillStyle = this.color;
        // Glow effect for particles
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.fillRect(this.x, this.y, this.size, this.size);
        ctx.restore();
    }

    update() {
        this.x += this.dx;
        this.y += this.dy;
        this.dy += 0.1; // Gravity
        this.life -= this.decay;
    }
}

// Game Logic Functions
function spawnWave() {
    enemies = [];
    const type = waveTypes[(level - 1) % waveTypes.length];
    const rows = 3;
    const cols = 8;
    const spacingX = 60;
    const spacingY = 40;
    
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            enemies.push(new Enemy(
                100 + c * spacingX, 
                -200 + r * spacingY, 
                type, 
                level % 2
            ));
        }
    }
}

function resetLevel() {
    bullets = [];
    particles = [];
    energy = INITIAL_ENERGY;
    levelStartTimer = 120; // 2 segundos a 60fps
    spawnWave();
}

function getEnemyColor(type) {
    const colors = {
        hamburger: '#FFD700',
        cookie: '#D2B48C',
        iron: '#C0C0C0',
        bowtie: '#FF00FF',
        diamond: '#FFFFFF'
    };
    return colors[type] || '#FFF';
}

function resetGame() {
    score = 0;
    lives = LIVES_START;
    level = 1;
    gameOver = false;
    gamePaused = false;
    overlay.classList.add('hidden');
    player = new Player();
    highScoreEl.textContent = highScore.toString().padStart(6, '0');
    resetLevel();
}

function handleInput() {
    window.addEventListener('keydown', e => {
        keys[e.code] = true;
        if (e.code === 'Space' && (gameOver || gamePaused)) {
            if (audioCtx.state === 'suspended') audioCtx.resume();
            resetGame();
        }
    });
    window.addEventListener('keyup', e => keys[e.code] = false);

    // Mobile buttons (if elements exist)
    const btnLeft = document.getElementById('btn-left');
    const btnRight = document.getElementById('btn-right');
    const btnShoot = document.getElementById('btn-shoot');

    if (btnLeft) {
        btnLeft.ontouchstart = () => touchLeft = true;
        btnLeft.ontouchend = () => touchLeft = false;
        btnLeft.onmousedown = () => touchLeft = true;
        btnLeft.onmouseup = () => touchLeft = false;
    }
    if (btnRight) {
        btnRight.ontouchstart = () => touchRight = true;
        btnRight.ontouchend = () => touchRight = false;
        btnRight.onmousedown = () => touchRight = true;
        btnRight.onmouseup = () => touchRight = false;
    }
    if (btnShoot) {
        btnShoot.ontouchstart = () => {
            touchShoot = true;
            if (gameOver || gamePaused) resetGame();
        };
        btnShoot.ontouchend = () => touchShoot = false;
        btnShoot.onmousedown = () => {
            touchShoot = true;
            if (gameOver || gamePaused) resetGame();
        };
        btnShoot.onmouseup = () => touchShoot = false;
    }
}

function checkCollisions() {
    // Bullet vs Enemy
    bullets.forEach((bullet, bIndex) => {
        enemies.forEach((enemy, eIndex) => {
            if (bullet.x < enemy.x + enemy.width &&
                bullet.x + bullet.width > enemy.x &&
                bullet.y < enemy.y + enemy.height &&
                bullet.y + bullet.height > enemy.y) {
                
                // Hit!
                playSound('explosion');
                const enemyColor = getEnemyColor(enemy.type);
                createExplosion(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemyColor);
                enemies.splice(eIndex, 1);
                bullets.splice(bIndex, 1);
                score += 100 * level;
                
                // Gain energy on kill (Atari Megamania mechanic)
                energy = Math.min(INITIAL_ENERGY, energy + 2);
                shake = 5;
                
                if (enemies.length === 0) {
                    level++;
                    score += Math.floor(energy * 10); // Bonus energy score
                    resetLevel();
                }
            }
        });
    });

    // Enemy vs Player
    enemies.forEach(enemy => {
        if (enemy.x < player.x + player.width &&
            enemy.x + enemy.width > player.x &&
            enemy.y < player.y + player.height &&
            enemy.y + enemy.height > player.y) {
            
            loseLife();
        }
        
        // Enemy out of bounds (bottom)
        if (enemy.y > HEIGHT) {
            enemy.y = -50; // Wrap around or handle as penalty
        }
    });
}

function createExplosion(x, y, color) {
    for (let i = 0; i < 10; i++) {
        particles.push(new Particle(x, y, color));
    }
}

function loseLife() {
    lives--;
    shake = 15;
    playSound('explosion');
    createExplosion(player.x + player.width / 2, player.y + player.height / 2, '#f00');
    
    if (lives <= 0) {
        endGame();
    } else {
        energy = INITIAL_ENERGY;
        enemies.forEach(e => e.y -= 300); // Push enemies back
    }
}

function endGame() {
    gameOver = true;
    overlay.classList.remove('hidden');
    overlayTitle.textContent = "GAME OVER";
    overlayMsg.textContent = "FINAL SCORE: " + score + "\nPRESS SPACE TO RESTART";
    
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('magamania-highscore', highScore);
    }
}

function updateUI() {
    scoreEl.textContent = score.toString().padStart(6, '0');
    livesEl.textContent = lives;
    energyBar.style.width = energy + '%';
    
    if (energy > 60) energyBar.className = 'energy-high';
    else if (energy > 30) energyBar.className = 'energy-medium';
    else energyBar.className = 'energy-low';
}

function loop() {
    ctx.setTransform(1, 0, 0, 1, 0, 0); // Reset transform
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    
    if (shake > 0) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        shake *= 0.9;
        if (shake < 0.5) shake = 0;
    }
    
    drawStars();

    if (!gameOver && !gamePaused) {
        // Update
        player.update();
        
        bullets.forEach((b, i) => {
            b.update();
            if (b.y < 0) bullets.splice(i, 1);
        });

        enemies.forEach(e => e.update());

        particles.forEach((p, i) => {
            p.update();
            if (p.life <= 0) particles.splice(i, 1);
        });

        checkCollisions();

        // Energy logic
        energy -= ENERGY_DEPLETION_RATE * (1 + level * 0.1);
        if (energy < 20 && Math.floor(Date.now() / 500) % 2 === 0) {
            if (!this.lastBeep || Date.now() - this.lastBeep > 500) {
                playSound('beep');
                this.lastBeep = Date.now();
            }
        }
        
        if (energy <= 0) {
            loseLife();
        }

        updateUI();

        // Draw
        player.draw();
        bullets.forEach(b => b.draw());
        enemies.forEach(e => e.draw());
        particles.forEach(p => p.draw());

        // Level Start Text
        if (levelStartTimer > 0) {
            ctx.fillStyle = '#FFF';
            ctx.font = '24px "Press Start 2P"';
            ctx.textAlign = 'center';
            ctx.fillText('LEVEL ' + level, WIDTH / 2, HEIGHT / 2);
            levelStartTimer--;
        }
    }

    requestAnimationFrame(loop);
}

// Initialization
handleInput();
highScoreEl.textContent = highScore.toString().padStart(6, '0');
overlayTitle.textContent = "MAGAMANIA";
overlayMsg.textContent = "PRESS SPACE TO START";
loop();
