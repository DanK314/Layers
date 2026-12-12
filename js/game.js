import { GravityControllers, gravityFrame, collisionGravityDirection, isGravitySupport, teleportToGravitySurface, drawGravityController } from './gravity.js';
import { keyBindings } from "./keybindings.js";
import { audioSettings } from './audio-settings.js';
import { createCollisionWorld } from "./engine.js";
import { bestTimes } from "./best-times.js";
import { drawNeonBlock, drawLightBlock, neonLightCells, createNeonLighting } from "./neon.js";
import { LightBlock } from "./light-block.js";
import { Block } from "./block.js";
import { stageArray } from "./map.js";
import { Player } from "./player.js";
import { IronBoxes, drawIronBox, drawZeroGravityBox, drawMirrorBox, drawDiamagneticBox, drawLaserBox, drawLaserBoxField } from './iron-box.js';
import { applyMagnetForce, drawMagnet, magnetPowered, magnetReach } from './magnet.js';
import { drawDiamagnetic } from './diamagnetic.js';
import { Particle } from "./particle.js";
import { Goal } from "./goal.js";
import { Spike } from "./spike.js";
import { LaserCircuit, laserHitsPlayer, drawLaserPaths, drawOpticalTile } from "./laser.js";
import { PulseBlocks } from "./pulse-block.js";
import { Airflow, applyAirflows } from "./airflow.js";
import { MiniBlackhole } from "./mini-blackhole.js";
import { createStageZeroTrigger } from './stage-zero-trigger.js';

const PLAYER_FLASHLIGHT_SIZE = 600;
const NEON_LIGHT_RADIUS = 160;
const LIGHT_RESOLUTION = 0.5;
const CAMERA_SMOOTHING = 8;
const CAMERA_VIEW_TILES = 12;
const MOBILE_CAMERA_VIEW_TILES = 14;
const VOID_DEATH_MARGIN = 15 * 64;
const IRON_BOX_PUSH_SPEED_RETENTION = 0.35;

const layerChangeSoundVolume = 0.1;

export class Game {

    #opponent = null;
    #online = false;
    #raceFrozen = false;
    #countdownPaused = false;
    #canvas;
    #ctx;
    #lightCanvas;
    #lightCtx;

    #blocks = [];
    #ironBoxes;
    #gravityControllers;
    #cameraRotation = 0;
    #gravityFlashTime = 0;
    #lightBounds = { x: 0, y: 0, w: 1, h: 1 };
    #magnets = [];
    #magneticShields = [];
    #opticalBodies = new WeakSet();
    #collisionWorlds = { R: [], G: [], B: [] };
    #spikes = [];
    #miniBlackholes = [];
    #airflows = [];
    #opticalTiles = [];
    #neonTiles = [];
    #lightBlocks = [];
    #lightStatePaths = {};
    #neonLighting = createNeonLighting();
    #pulseBlocks;
    #laserCircuit;
    #laserPaths = { R: [], G: [], B: [] };
    #particles = [];
    #particleSpawnTime = 0;
    #spawnElapsed = 0;
    #spawnDuration = 0.7;
    #explosionLightTime = 0;
    #explosionLightDuration = 0.5;
    #explosionLightPoint = null;
    #layerFlashTime = 0;
    #layerFlashElapsed = 0;
    #layerFlashDuration = 0.35;
    #layerFlashColor = "#FFFFFF";
    #player;
    #previousPlayerX = 0;
    #previousPlayerY = 0;
    #renderPlayerX = 0;
    #renderPlayerY = 0;
    #goal;
    #layerChangeSound = new Audio("./sfx/click.wav");
    #explosionSound = new Audio("./sfx/explosion.wav");

    #spawnPoint;

    #tileSize = 64;
    #mapWidth = 16;
    #mapHeight = 16;

    #scale = 1;
    #offsetX = 0;
    #offsetY = 0;
    #cameraAnchorY = null;
    #fallingStars = [];

    #stageIndex = 0;
    #onStageCleared;
    #onSecretStage;
    #secretJump = createStageZeroTrigger();
    #goalFragment;
    #fragmentCollected = false;
    #onFragmentCollected;
    #reportedClears = new Set();
    #activeLayer = "R";
    #layerColors = {
        R: "#FF0000",
        G: "#00FF00",
        B: "#0000FF"
    };
    #fps = 0;
    #frameTime = 0;
    #maxFrameTime = 0;
    #elapsedTime = 0;
    #stageTime = 0;
    #stageFinished = false;
    #bestTime = null;
    #recordKey = null;
    #transitionTime = 0;
    #transitionDuration = 2;
    #transitioning = false;
    #transitionLoaded = false;
    #customStage;
    #onStageEnded;
    #startFromSky;
    #animationFrameId = null;
    #running = false;
    #resizeHandler = () => this.#resize();
    #keyDownHandler = (event) => this.#keyDown(event);

    constructor(
        canvas,
        customStage = null,
        onStageEnded = null,
        startFromSky = false,
        online = false,
        campaign = {}
    ) {

        this.#online = online;
        this.#recordKey = campaign.recordKey || null;
        this.#goalFragment = customStage && !online ? campaign.goalFragment : null;
        this.#onFragmentCollected = this.#goalFragment ? campaign.onFragmentCollected : null;
        if (!customStage && !online) {
            const index = campaign.stageIndex;
            this.#stageIndex = Number.isInteger(index) && index >= 0 && index < stageArray.length ? index : 0;
            this.#onStageCleared = campaign.onStageCleared;
            this.#onSecretStage = campaign.onSecretStage;
        }
        this.#canvas = canvas;
        this.#customStage = customStage;
        this.#onStageEnded = onStageEnded;
        this.#startFromSky = startFromSky;
        this.#ctx = canvas.getContext("2d");
        this.#lightCanvas = document.createElement("canvas");
        this.#lightCtx = this.#lightCanvas.getContext("2d");

        this.#resize();

        this.#loadStage(this.#stageIndex);

        window.addEventListener(
            "resize",
            this.#resizeHandler
        );

        window.addEventListener(
            "keydown",
            this.#keyDownHandler
        );
    }

    #resize() {

        this.#canvas.width = window.innerWidth;
        this.#canvas.height = window.innerHeight;
        const side = this.#gravityControllers?.tiles.length ? Math.ceil(Math.hypot(this.#canvas.width, this.#canvas.height)) : 0;
        const w = side || this.#canvas.width, h = side || this.#canvas.height;
        this.#lightBounds = { x: (this.#canvas.width - w) / 2, y: (this.#canvas.height - h) / 2, w, h };
        this.#lightCanvas.width = Math.max(1, Math.ceil(w * LIGHT_RESOLUTION));
        this.#lightCanvas.height = Math.max(1, Math.ceil(h * LIGHT_RESOLUTION));
        const sx = this.#lightCanvas.width / w, sy = this.#lightCanvas.height / h;
        this.#lightCtx.setTransform(sx, 0, 0, sy, -this.#lightBounds.x * sx, -this.#lightBounds.y * sy);
        this.#createFallingStars();

        // Match the touch controls: fit two extra tiles on mobile screens.
        const viewTiles = window.matchMedia?.('(any-pointer: coarse)').matches
            ? MOBILE_CAMERA_VIEW_TILES
            : CAMERA_VIEW_TILES;
        const visibleColumns = Math.min(this.#mapWidth, viewTiles);
        const visibleRows = Math.min(this.#mapHeight, viewTiles);
        const worldWidth =
            this.#mapWidth * this.#tileSize;
        const worldHeight =
            this.#mapHeight * this.#tileSize;
        const cameraViewWidth =
            visibleColumns * this.#tileSize;
        const cameraViewHeight =
            visibleRows * this.#tileSize;

        this.#scale = Math.min(
            this.#canvas.width / cameraViewWidth,
            this.#canvas.height / cameraViewHeight
        );

        this.#offsetX =
            (this.#canvas.width - worldWidth * this.#scale) / 2;

        this.#offsetY =
            (this.#canvas.height - worldHeight * this.#scale) / 2;

        if (this.#player) {
            this.#updateCamera(0, true);
        }
    }

    #updateCamera(deltaTime = 1 / 60, snap = false) {
        if (this.#player.gravityDirection !== 4 || Math.abs(this.#cameraRotation) > .001) {
            const follow = snap ? 1 : 1 - Math.exp(-CAMERA_SMOOTHING * Math.min(deltaTime, .1));
            this.#offsetX += (this.#canvas.width / 2 - (this.#renderPlayerX + this.#player.w / 2) * this.#scale - this.#offsetX) * follow;
            this.#offsetY += (this.#canvas.height / 2 - (this.#renderPlayerY + this.#player.h / 2) * this.#scale - this.#offsetY) * follow;
            return;
        }
        const playerCenterX =
            (this.#renderPlayerX + this.#player.w / 2) * this.#scale;
        const playerCenterY =
            (this.#renderPlayerY + this.#player.h / 2) * this.#scale;

        const targetOffsetX =
            this.#canvas.width / 2 - playerCenterX;
        const worldHeight =
            this.#mapHeight * this.#tileSize * this.#scale;
        const lowestOffsetY = worldHeight > this.#canvas.height
            ? this.#canvas.height - worldHeight
            : (this.#canvas.height - worldHeight) / 2;
        const holdingForSkyDrop =
            this.#cameraAnchorY !== null &&
            this.#renderPlayerY <
                this.#cameraAnchorY - this.#player.h - this.#tileSize * 2;

        if (this.#cameraAnchorY !== null && !holdingForSkyDrop) {
            this.#cameraAnchorY = null;
        }

        const targetOffsetY = holdingForSkyDrop
            ? this.#canvas.height / 2 - this.#cameraAnchorY * this.#scale
            : Math.max(
                lowestOffsetY,
                this.#canvas.height / 2 - playerCenterY
            );

        const followProgress = snap
            ? 1
            : 1 - Math.exp(-CAMERA_SMOOTHING * Math.min(deltaTime, 0.1));

        this.#offsetX +=
            (targetOffsetX - this.#offsetX) * followProgress;
        this.#offsetY +=
            (targetOffsetY - this.#offsetY) * followProgress;
        this.#offsetY = Math.max(lowestOffsetY, this.#offsetY);
    }

    #isVisible(x, y, width, height) {
        const screenX = this.#offsetX + x * this.#scale;
        const screenY = this.#offsetY + y * this.#scale;
        const screenRight = screenX + width * this.#scale;
        const screenBottom = screenY + height * this.#scale;

        const c = Math.abs(Math.cos(this.#cameraRotation)), s = Math.abs(Math.sin(this.#cameraRotation));
        const w = c * this.#canvas.width + s * this.#canvas.height;
        const h = s * this.#canvas.width + c * this.#canvas.height;
        const left = (this.#canvas.width - w) / 2, top = (this.#canvas.height - h) / 2;
        return screenRight >= left && screenBottom >= top && screenX <= left + w && screenY <= top + h;
    }

    #createFallingStars() {
        const starCount = Math.min(
            100,
            Math.max(45, Math.floor(
                this.#canvas.width * this.#canvas.height / 22000
            ))
        );

        this.#fallingStars = Array.from(
            { length: starCount },
            () => ({
                x: Math.random() * this.#canvas.width,
                y: Math.random() * this.#canvas.height,
                speed: 24 + Math.random() * 72,
                size: 0.7 + Math.random() * 1.1,
                trail: 3 + Math.random() * 9,
                phase: Math.random() * Math.PI * 2
            })
        );
    }

    #drawFallingStars(deltaTime) {
        const ctx = this.#ctx;
        const frameDelta = Math.min(deltaTime, 0.1);

        ctx.save();
        ctx.lineCap = "round";

        for (const star of this.#fallingStars) {
            star.x += star.speed * 0.16 * frameDelta;
            star.y += star.speed * frameDelta;

            if (star.y - star.trail > this.#canvas.height) {
                star.x = Math.random() * this.#canvas.width;
                star.y = -star.trail;
            }

            const twinkle =
                0.32 + (Math.sin(this.#elapsedTime * 2 + star.phase) + 1) * 0.08;

            ctx.strokeStyle = `rgba(255, 255, 255, ${twinkle})`;
            ctx.lineWidth = star.size;
            ctx.beginPath();
            ctx.moveTo(star.x, star.y);
            ctx.lineTo(star.x - star.trail * 0.16, star.y - star.trail);
            ctx.stroke();
        }

        ctx.restore();
    }

    #loadStage(index) {

        this.#secretJump.reset();
        const stage = this.#customStage ?? stageArray[index];
        this.#stageTime = 0;
        this.#stageFinished = false;
        if (!this.#customStage && !this.#online) this.#recordKey = `stage:${index + 1}`;
        this.#bestTime = this.#recordKey ? bestTimes.get(this.#recordKey) : null;

        this.#mapWidth = stage.width ?? 16;
        this.#mapHeight = stage.height ?? 16;

        this.#blocks = [];
        this.#spikes = [];
        this.#miniBlackholes = [];
        this.#airflows = [];
        this.#opticalTiles = [];
        this.#magnets = [];
        this.#magneticShields = [];
        this.#neonTiles = [];
        this.#lightBlocks = [];
        this.#lightStatePaths = {};
        this.#particles = [];
        this.#particleSpawnTime = 0;
        this.#spawnElapsed = 0;
        this.#explosionLightTime = 0;
        this.#explosionLightPoint = null;
        this.#layerFlashTime = 0;
        this.#goal = null;
        this.#gravityControllers = new GravityControllers(stage.map, this.#tileSize);
        this.#cameraRotation = 0;
        this.#gravityFlashTime = 0;

        this.#resize();
        this.#createBlocks(stage.map);
        this.#ironBoxes = new IronBoxes(stage.map, this.#tileSize);
        this.#pulseBlocks = new PulseBlocks(stage.map, this.#tileSize);
        this.#collisionWorlds = Object.fromEntries(['R', 'G', 'B'].map(layer => [layer,
            createCollisionWorld(this.#blocks.filter(block => block.isSolid(layer)).map(block => block.getCollisionData()))
        ]));
        this.#laserCircuit = new LaserCircuit(stage.map, this.#activeLayer);
        this.#laserPaths = this.#laserCircuit.paths;
        this.#syncIronBoxLasers();
        this.#syncLightBlocks();

        const playerStart = stage.objects.player[0];

        if (!playerStart) {
            throw new Error(
                `Player start (@) not found in stage ${index}`
            );
        }

        this.#player?.dispose();
        this.#player = new Player(
            this.#ctx,
            playerStart.x * this.#tileSize + (this.#tileSize - 32) / 2,
            playerStart.y * this.#tileSize + (this.#tileSize - 32) / 2,
            () => {
                this.#createJumpParticles();
                if (this.#stageIndex === 0 && this.#onSecretStage) this.#secretJump.jump(this.#player, this.#spawnPoint);
            }
        );

        if (this.#startFromSky && index === 0) {
            this.#cameraAnchorY =
                playerStart.y * this.#tileSize + this.#tileSize / 2;
            this.#player.y -= this.#tileSize * 18;
            this.#spawnElapsed = this.#spawnDuration;
            this.#startFromSky = false;
        }

        this.#syncPlayerRendering();
        this.#updateCamera(0, true);

        this.#spawnPoint = {
            x: playerStart.x * this.#tileSize + this.#tileSize / 2,
            y: playerStart.y * this.#tileSize + this.#tileSize / 2
        };

        /*
         * Goal 생성
         */

        const goal = stage.objects.goal[0];

        if (goal) {

            this.#goal = new Goal(
                this.#ctx,

                goal.x * this.#tileSize,
                goal.y * this.#tileSize
            );
        }
    }
    #createParticle(point) {

        if (!point || this.#particles.length >= 60) {
            return;
        }

        const particle = new Particle(
            point.x,
            point.y
        );

        this.#particles.push(particle);
    }

    #createJumpParticles() {
        const particleCount = 6;
        const particlePoint = {
            x: this.#player.x + this.#player.w / 2,
            y: this.#player.y + this.#player.h
        };

        for (
            let index = 0;
            index < particleCount && this.#particles.length < 60;
            index++
        ) {
            const particle = new Particle(
                particlePoint.x + (Math.random() - 0.5) * this.#player.w,
                particlePoint.y
            );

            particle.vx = (Math.random() - 0.5) * 140;
            particle.vy = -30 - Math.random() * 100;
            particle.maxLife = 0.25 + Math.random() * 0.2;
            particle.life = particle.maxLife;
            particle.size = 1.5 + Math.random() * 2;
            this.#particles.push(particle);
        }
    }

    #explodePlayer() {

        this.#secretJump.reset();
        this.#explosionSound.volume = audioSettings.volume;
        this.#explosionSound.currentTime = 0;
        this.#explosionSound.play().catch(() => {});

        const explosionPoint = {
            x: this.#player.x + this.#player.w / 2,
            y: this.#player.y + this.#player.h / 2
        };

        for (let index = 0; index < 28; index++) {

            if (this.#particles.length >= 60) {
                break;
            }

            this.#particles.push(
                new Particle(
                    explosionPoint.x,
                    explosionPoint.y,
                    true
                )
            );
        }

        this.#explosionLightPoint = explosionPoint;
        this.#explosionLightTime = this.#explosionLightDuration;
        this.#ironBoxes.reset();
        this.#gravityControllers.reset();
        this.#pulseBlocks?.reset();
        this.#laserCircuit?.reset();
        this.#syncIronBoxLasers();
        this.#syncLightBlocks();
        this.#player.respawn();
        this.#stageTime = 0;
        this.#syncPlayerRendering();
        this.#spawnElapsed = 0;
        this.#particleSpawnTime = 0;
    }

    #createBlocks(map) {

        for (let y = 0; y < map.length; y++) {

            for (let x = 0; x < map[y].length; x++) {

                const tile = map[y][x];

                /*
                 * 게임 오브젝트로 동작하는 타일만 생성한다.
                 */

                if (
                    tile.type !== "block" &&
                    tile.type !== "magnet" &&
                    tile.type !== "diamagnetic" &&
                    tile.type !== "spike" &&
                    tile.type !== "blackhole" &&
                    tile.type !== "airflow" &&
                    tile.type !== "laser" &&
                    tile.type !== "mirror" &&
                    tile.type !== "pulse" &&
                    tile.type !== "not" &&
                    tile.type !== "and" &&
                    tile.type !== "or" &&
                    tile.type !== "xor" &&
                    tile.type !== "lever" &&
                    tile.type !== "delay" &&
                    tile.type !== "prism" &&
                    tile.type !== "neon" &&
                    tile.type !== "lightBlock"
                ) {
                    continue;
                }

                /*
                 * RGB 조합에 따라 블록 색상을 결정한다.
                 */

                let color;

                if (tile.R && tile.G && tile.B) {

                    // White
                    color = "#FFFFFF";

                } else if (tile.R && tile.G) {

                    // Yellow
                    color = "#FFFF00";

                } else if (tile.R && tile.B) {

                    // Magenta
                    color = "#FF00FF";

                } else if (tile.G && tile.B) {

                    // Cyan
                    color = "#00FFFF";

                } else if (tile.R) {

                    // Red
                    color = "#FF0000";

                } else if (tile.G) {

                    // Green
                    color = "#00FF00";

                } else {

                    // Blue
                    color = "#0000FF";
                }


                /*
                 * 공통 생성 인자
                 */

                const rgb = {
                    R: tile.R,
                    G: tile.G,
                    B: tile.B
                };

                if (tile.type === 'magnet') this.#magnets.push({ ...tile,
                    x: x * this.#tileSize, y: y * this.#tileSize, color });
                if (tile.type === 'diamagnetic') this.#magneticShields.push({ ...tile,
                    x: x * this.#tileSize, y: y * this.#tileSize, w: this.#tileSize, h: this.#tileSize, color });

                const options = {
                    glow: false,
                    glowColor: color,
                    grass:
                        tile.type === "block" &&
                        (y === 0 || map[y - 1][x]?.type !== "block")
                };


                /*
                 * 타입에 따라 객체를 생성한다.
                 */

                if (tile.type === 'neon' || tile.type === 'lightBlock') this.#neonTiles.push({ ...tile, x: x * this.#tileSize, y: y * this.#tileSize, color });

                if (tile.type === 'laser' || tile.type === 'mirror' || tile.type === 'pulse' || ['not', 'and', 'or', 'xor', 'lever', 'delay', 'prism'].includes(tile.type)) {
                    this.#opticalTiles.push({ ...tile, x: x * this.#tileSize, y: y * this.#tileSize, color });
                    if (tile.type === 'mirror' || tile.type === 'prism') continue;
                }

                if (tile.type === "airflow") {
                    this.#airflows.push(new Airflow(this.#ctx, x * this.#tileSize,
                        y * this.#tileSize, color, rgb, tile.direction));
                    continue;
                }

                if (tile.type === "spike") {

                    this.#spikes.push(
                        new Spike(
                            this.#ctx,
                            x * this.#tileSize,
                            y * this.#tileSize,
                            color,
                            rgb,
                            options
                        )
                    );

                    continue;
                }

                if (tile.type === "blackhole") {

                    this.#miniBlackholes.push(
                        new MiniBlackhole(
                            this.#ctx,
                            x * this.#tileSize,
                            y * this.#tileSize,
                            color,
                            rgb
                        )
                    );

                    continue;
                }


                /*
                 * 기본 타입은 Block이다.
                 */

                const BlockType = tile.type === 'lightBlock' ? LightBlock : Block;
                const block = new BlockType(
                    this.#ctx,
                    x * this.#tileSize,
                    y * this.#tileSize,
                    color,
                    rgb,
                    options
                );
                // Optical tiles need solid collision bodies, but draw their own housing.
                if (tile.type === 'lightBlock') this.#lightBlocks.push(block);
                if (tile.type === 'diamagnetic' || tile.type === 'magnet' || tile.type === 'lightBlock' || tile.type === 'neon' || tile.type === 'laser' || tile.type === 'pulse' || ['not', 'and', 'or', 'xor', 'lever', 'delay'].includes(tile.type)) this.#opticalBodies.add(block);
                this.#blocks.push(block);
            }
        }
    }

    #syncIronBoxLasers(deltaTime = 0) {
        const blockers = this.#ironBoxes.laserBlockers(this.#tileSize);
        this.#pulseBlocks.setBlockers(blockers);
        this.#laserCircuit.setBlockers(blockers);
        const sources = Object.fromEntries(['R', 'G', 'B'].map(layer =>
            [layer, this.#pulseBlocks.paths(layer)]));
        this.#laserCircuit.setActiveLayer(this.#activeLayer, sources);
        this.#laserCircuit.update(sources, deltaTime);
    }

    #syncLightBlocks() {
        if (!this.#lightBlocks.length) return false;
        let activeChanged = false;
        for (const layer of ['R', 'G', 'B']) {
            const paths = this.#laserPaths[layer];
            if (this.#lightStatePaths[layer] === paths) continue;
            this.#lightStatePaths[layer] = paths;
            const lit = neonLightCells(paths);
            let changed = false;
            for (const block of this.#lightBlocks) {
                const powered = lit.has(`${block.x / this.#tileSize},${block.y / this.#tileSize}`);
                if (block.setPowered(layer, powered)) changed = true;
            }
            if (changed) {
                this.#collisionWorlds[layer] = createCollisionWorld(this.#blocks.filter(block => block.isSolid(layer)).map(block => block.getCollisionData()));
                if (layer === this.#activeLayer) activeChanged = true;
            }
        }
        return activeChanged;
    }

    getOnlineState() {
        return { x: this.#player.x, y: this.#player.y, layer: this.#activeLayer };
    }

    setOpponent(state) {
        if (state && Number.isFinite(state.x) && Number.isFinite(state.y) &&
            Math.abs(state.x) < 1000000 && Math.abs(state.y) < 1000000 &&
            ["R", "G", "B"].includes(state.layer)) this.#opponent = state;
    }

    setCountdownPaused(paused) {
        this.#countdownPaused = Boolean(paused);
        this.#player.inputEnabled = !paused;
        this.#player.setHorizontalInput("left", false);
        this.#player.setHorizontalInput("right", false);
        // Show the complete character during the map preview, then start immediately.
        if (this.#online) this.#spawnElapsed = this.#spawnDuration;
    }

    freezeRace() {
        this.#raceFrozen = true;
        this.#player?.dispose();
    }

    cycleLayer() {
        if (this.#raceFrozen || this.#countdownPaused) return;
        if (this.#transitioning) {
            return;
        }

        const nextLayer = { R: "G", G: "B", B: "R" }[this.#activeLayer];
        this.#activeLayer = nextLayer;
        this.#breakIronBoxes(this.#ironBoxes.materialize(nextLayer));
        this.#syncIronBoxLasers();
        this.#syncLightBlocks();
        // Drop ground contact immediately; Player preserves the short coyote window.
        if (![...this.#blocks, ...this.#ironBoxes.active(nextLayer)].some(block =>
            block.isSolid(nextLayer) &&
            isGravitySupport(this.#player, block)
        )) this.#player.setGrounded(false);

        this.#layerFlashColor = this.#layerColors[this.#activeLayer];
        this.#layerFlashTime = this.#layerFlashDuration;
        this.#layerFlashElapsed = 0;

        this.#layerChangeSound.volume = layerChangeSoundVolume * audioSettings.volume;
        this.#layerChangeSound.currentTime = 0;
        this.#layerChangeSound.play().catch(() => {});

        if (this.#applyPlayerGravity()) return;
        if (this.#applyBoxGravity()) { this.#syncIronBoxLasers(); this.#syncLightBlocks(); }
        // Check materialization before collision resolution can push the player out.
        if (this.#isPlayerEmbedded() || this.#ironBoxes.touchesLaserBox(this.#player, nextLayer)) this.#explodePlayer();
        else if (this.#stageIndex === 0 && this.#onSecretStage) this.#secretJump.cycle(this.#player);
    }

    #isPlayerEmbedded() {
        const player = this.#player;
        const lethalArea = player.w * player.h / 2;
        let overlapArea = 0;
        // Tiles do not overlap, so add coverage across neighboring blocks as well.
        for (const block of [...this.#blocks, ...this.#ironBoxes.active(this.#activeLayer)]) {
            if (!block.isSolid(this.#activeLayer)) continue;
            const width = Math.max(0, Math.min(player.x + player.w, block.x + block.w) - Math.max(player.x, block.x));
            const height = Math.max(0, Math.min(player.y + player.h, block.y + block.h) - Math.max(player.y, block.y));
            overlapArea += width * height;
            if (overlapArea >= lethalArea) return true;
        }
        return false;
    }

    #keyDown(event) {
        if (keyBindings.action(event) !== 'layer') return;
        event.preventDefault();
        if (!event.repeat) this.cycleLayer();
    }

    setInput(direction, active) {
        if (this.#raceFrozen || this.#countdownPaused) return;
        if (!this.#player) {
            return;
        }

        if (direction === "left" || direction === "right") {
            this.#player.setHorizontalInput(direction, active);
        }
    }

    jump() {
        if (this.#raceFrozen || this.#countdownPaused) return;
        if (!this.#player) {
            return;
        }

        this.#player.jump();
    }

    retry() {
        this.#transitioning = false;
        this.#transitionLoaded = false;
        this.#transitionTime = 0;
        this.#activeLayer = "R";
        this.#loadStage(this.#stageIndex);
        this.#resize();
        this.#onStageEnded?.(false);
    }

    #applyPlayerGravity() {
        if (!this.#gravityControllers.apply(this.#player, this.#activeLayer)) return false;
        const solids = [...this.#collisionWorlds[this.#activeLayer],
            ...this.#ironBoxes.active(this.#activeLayer).map(box => box.getCollisionData())];
        if (!teleportToGravitySurface(this.#player, solids)) {
            this.#explodePlayer();
            return true;
        }
        this.#player.setGrounded(true);
        this.#renderPlayerX = this.#player.x; this.#renderPlayerY = this.#player.y;
        this.#cameraRotation = this.#player.gravityAngle;
        this.#updateCamera(0, true);
        this.#gravityFlashTime = .06;
        return false;
    }

    #applyBoxGravity() {
        let changed = false;
        for (const box of this.#ironBoxes.active(this.#activeLayer)) {
            if (!this.#gravityControllers.apply(box, this.#activeLayer)) continue;
            changed = true;
            const solids = [...this.#collisionWorlds[this.#activeLayer],
                ...this.#ironBoxes.active(this.#activeLayer).filter(other => other !== box).map(other => other.getCollisionData())];
            if (!teleportToGravitySurface(box, solids)) {
                box.alive = false;
                this.#breakIronBoxes([box]);
            }
        }
        return changed;
    }

    #syncPlayerRendering() {
        this.#cameraRotation = this.#player.gravityAngle;
        this.#gravityFlashTime = 0;
        this.#previousPlayerX = this.#renderPlayerX = this.#player.x;
        this.#previousPlayerY = this.#renderPlayerY = this.#player.y;
    }

    #breakIronBoxes(boxes) {
        for (const box of boxes) {
            for (let i = 0; i < 10 && this.#particles.length < 60; i++) {
                this.#particles.push(new Particle(box.x + box.w / 2, box.y + box.h / 2, true));
            }
        }
    }

    update(deltaTime) {
        this.#previousPlayerX = this.#player.x;
        this.#previousPlayerY = this.#player.y;
        if (this.#raceFrozen || this.#countdownPaused) return;

        this.#gravityFlashTime = Math.max(0, this.#gravityFlashTime - deltaTime);
        this.#explosionLightTime = Math.max(
            0,
            this.#explosionLightTime - deltaTime
        );

        this.#layerFlashTime = Math.max(
            0,
            this.#layerFlashTime - deltaTime
        );

        this.#layerFlashElapsed = Math.min(
            this.#layerFlashDuration,
            this.#layerFlashElapsed + deltaTime
        );

        if (this.#transitioning) {
            this.#updateTransition(deltaTime);
            return;
        }

        if (this.#spawnElapsed < this.#spawnDuration) {

            this.#spawnElapsed = Math.min(
                this.#spawnElapsed + deltaTime,
                this.#spawnDuration
            );

            this.#particleSpawnTime -= deltaTime;

            if (this.#particleSpawnTime <= 0) {

                this.#createParticle(this.#spawnPoint);
                this.#particleSpawnTime = 0.03;
            }

            for (const particle of this.#particles) {
                particle.update(deltaTime);
            }

            this.#particles = this.#particles.filter(
                particle => particle.alive
            );

            return;
        }

        if (!this.#stageFinished) this.#stageTime += deltaTime;
        this.#ironBoxes.update(deltaTime, this.#activeLayer,
            this.#collisionWorlds[this.#activeLayer], box => {
            if (!box.zeroGravity) {
                for (const hole of this.#miniBlackholes) if (hole.isSolid(this.#activeLayer)) hole.pull(box, deltaTime);
                applyAirflows(this.#airflows, box, this.#activeLayer, deltaTime);
            }
            for (const magnet of this.#magnets) {
                applyMagnetForce(magnet, box, this.#activeLayer, deltaTime,
                    magnetPowered(this.#laserPaths[this.#activeLayer], magnet.x / this.#tileSize, magnet.y / this.#tileSize),
                    this.#tileSize, [...this.#magneticShields, ...this.#ironBoxes.magneticShields()]);
            }
        }, this.#player);
        this.#applyBoxGravity();
        const destroyedBoxes = this.#ironBoxes.active(this.#activeLayer).filter(box =>
            box.y > this.#mapHeight * this.#tileSize + VOID_DEATH_MARGIN ||
            box.gravityDirection !== 4 && (box.y + box.h < -VOID_DEATH_MARGIN || box.x + box.w < -VOID_DEATH_MARGIN || box.x > this.#mapWidth * this.#tileSize + VOID_DEATH_MARGIN) ||
            this.#spikes.some(spike => spike.isSolid(this.#activeLayer) && box.isCollidingWith(spike.hitbox)));
        for (const box of destroyedBoxes) box.alive = false;
        this.#breakIronBoxes(destroyedBoxes);
        this.#player.setGrounded(false);

        for (const miniBlackhole of this.#miniBlackholes) {
            if (miniBlackhole.isSolid(this.#activeLayer)) {
                miniBlackhole.pull(this.#player, deltaTime);
            }
        }

        applyAirflows(this.#airflows, this.#player, this.#activeLayer, deltaTime);
        this.#player.update(deltaTime);

        /*
         * 맵 아래로 떨어지면 스폰 위치로 복귀한다.
         */

        if (
            this.#player.y >
            this.#mapHeight * this.#tileSize + VOID_DEATH_MARGIN ||
            this.#player.gravityDirection !== 4 && (this.#player.y + this.#player.h < -VOID_DEATH_MARGIN ||
                this.#player.x + this.#player.w < -VOID_DEATH_MARGIN || this.#player.x > this.#mapWidth * this.#tileSize + VOID_DEATH_MARGIN)
        ) {

            this.#pulseBlocks?.reset();
            this.#laserCircuit?.reset();
            this.#ironBoxes.reset();
            this.#gravityControllers.reset();
            this.#syncIronBoxLasers();
            this.#syncLightBlocks();
            this.#player.respawn();
            this.#secretJump.reset();
            this.#stageTime = 0;
            this.#syncPlayerRendering();

            return;
        }

        /*
         * 현재 레이어에서 실체화되는 블록만 충돌시킨다.
         */

        const frame = gravityFrame(collisionGravityDirection(this.#player));
        const pushX = this.#player.x * frame.rx + this.#player.y * frame.ry;
        const pushVelocity = this.#player.vx * frame.rx + this.#player.vy * frame.ry;
        const pushedBox = this.#ironBoxes.push(this.#player, this.#previousPlayerX, this.#activeLayer,
            this.#collisionWorlds[this.#activeLayer], this.#previousPlayerY);
        const lifted = this.#ironBoxes.lift(this.#player, this.#previousPlayerY, this.#activeLayer,
            this.#collisionWorlds[this.#activeLayer], deltaTime, this.#previousPlayerX);
        const solidBlocks = [...this.#collisionWorlds[this.#activeLayer],
            ...this.#ironBoxes.active(this.#activeLayer).map(box => {
                const data = box.getCollisionData();
                if (lifted.has(box)) data.faces[frame.gx > 0 ? 'right' : frame.gx < 0 ? 'left' : frame.gy > 0 ? 'bottom' : 'top'] = false;
                return data;
            })];
        const contacts = this.#player.resolveCollisions(solidBlocks);
        // Keep some momentum on a successful push; blocked pushes still stop at walls.
        if (pushedBox && Math.abs(this.#player.x * frame.rx + this.#player.y * frame.ry - pushX) < 1e-7 &&
            contacts.some(side => side === 'left' || side === 'right')) {
            const tangent = this.#player.vx * frame.rx + this.#player.vy * frame.ry;
            const change = pushVelocity * IRON_BOX_PUSH_SPEED_RETENTION - tangent;
            this.#player.vx += frame.rx * change; this.#player.vy += frame.ry * change;
        }
        this.#player.setGrounded(contacts.includes('top') && Math.abs(this.#player.vx * frame.gx + this.#player.vy * frame.gy) < 1e-8 &&
            solidBlocks.some(block => isGravitySupport(this.#player, block)));
        if (this.#applyPlayerGravity()) return;

        if (this.#isPlayerEmbedded()) {
            this.#explodePlayer();
            return;
        }

        const previousPosition = { x: this.#previousPlayerX, y: this.#previousPlayerY };
        if (this.#ironBoxes.touchesLaserBox(this.#player, this.#activeLayer, previousPosition)) {
            this.#explodePlayer();
            return;
        }
        this.#pulseBlocks.update(this.#player, this.#activeLayer, deltaTime, previousPosition);
        this.#syncIronBoxLasers(deltaTime);
        if (this.#syncLightBlocks()) {
            if (this.#isPlayerEmbedded()) { this.#explodePlayer(); return; }
            const supported = [...this.#collisionWorlds[this.#activeLayer], ...this.#ironBoxes.active(this.#activeLayer)].some(block =>
                isGravitySupport(this.#player, block));
            if (!supported) this.#player.setGrounded(false);
        }
        if (this.#laserPaths[this.#activeLayer].some(path => path.segments.some(segment =>
            laserHitsPlayer(segment, this.#player, previousPosition, this.#tileSize)))) {
            this.#explodePlayer();
            return;
        }

        for (const spike of this.#spikes) {

            if (!spike.isSolid(this.#activeLayer)) {
                continue;
            }

            const spikeBox = spike.hitbox;

            const colliding =
                this.#player.x < spikeBox.x + spikeBox.w &&
                this.#player.x + this.#player.w > spikeBox.x &&
                this.#player.y < spikeBox.y + spikeBox.h &&
                this.#player.y + this.#player.h > spikeBox.y;

            if (colliding) {

                this.#explodePlayer();

                return;
            }
        }

         /*
  * 파티클 업데이트
 */

        for (const particle of this.#particles) {

            particle.update(deltaTime);
        }

        /*
         * 죽은 파티클 제거
         */

        this.#particles =
            this.#particles.filter(
                particle => particle.alive
            );

        /*
         * 스폰 지점과 골인 지점에서
         * 일정 확률로 새로운 파티클 생성
         */

        this.#particleSpawnTime -= deltaTime;

        if (this.#particleSpawnTime <= 0) {

            if (this.#spawnPoint) {
                this.#createParticle(this.#spawnPoint);
            }

            this.#particleSpawnTime = 0.08;
        }
        /*
 * 골인 판정
 */

        if (this.#stageIndex === 0 && this.#onSecretStage && this.#secretJump.update(this.#player)) {
            this.freezeRace();
            this.#onSecretStage();
            return;
        }
        if (this.#goalFragment && this.#fragmentCollected &&
            Math.abs(this.#player.x + this.#player.w / 2 - this.#spawnPoint.x) < 32 &&
            Math.abs(this.#player.y + this.#player.h / 2 - this.#spawnPoint.y) < 48) {
            this.#nextStage();
            return;
        }
        if (
            this.#goal &&
            this.#player.isCollidingWith(this.#goal)
        ) {
            if (this.#goalFragment) {
                if (!this.#fragmentCollected) {
                    this.#fragmentCollected = true;
                    this.#onFragmentCollected?.();
                }
                return;
            }
            this.#nextStage();
            return;
        }
    }

    #nextStage() {
        if (!this.#stageFinished) {
            this.#stageFinished = true;
            if (this.#recordKey) this.#bestTime = bestTimes.record(this.#recordKey, this.#stageTime);
        }
        if (this.#online) {
            this.freezeRace();
            this.#onStageEnded?.(true);
            return;
        }

        if (this.#customStage) {
            this.#transitioning = true;
            this.#transitionTime = 0;
            this.#transitionLoaded = true;
            this.#onStageEnded?.(true);
            return;
        }

        if (!this.#reportedClears.has(this.#stageIndex)) {
            this.#reportedClears.add(this.#stageIndex);
            this.#onStageCleared?.(this.#stageIndex);
        }

        if (this.#stageIndex >= stageArray.length - 1) {
            this.#transitioning = true;
            this.#transitionTime = 0;
            this.#transitionLoaded = true;
            this.#onStageEnded?.(true);
            return;
        }

        this.#transitioning = true;
        this.#transitionTime = 0;
        this.#transitionLoaded = false;
        this.#onStageEnded?.(true);
    }

    #updateTransition(deltaTime) {

        this.#transitionTime += deltaTime;

        if (
            this.#transitionTime < this.#transitionDuration / 2 ||
            this.#transitionLoaded
        ) {
            if (this.#transitionTime >= this.#transitionDuration) {
                this.#transitioning = false;
                this.#onStageEnded?.(false);
            }

            return;
        }

        if (this.#stageIndex >= stageArray.length - 1) {
            this.#transitioning = false;
            return;
        }

        this.#stageIndex++;

        this.#loadStage(
            this.#stageIndex
        );

        this.#resize();
        this.#activeLayer = "R";
        this.#particles = [];
        this.#transitionLoaded = true;
    }

    draw(deltaTime = 1 / 60, interpolation = 1) {
        // Teleports must never be interpolated into a visible trip across the room.
        const positionInterpolation = this.#gravityFlashTime > 0 ? 1 : interpolation;
        this.#renderPlayerX = this.#previousPlayerX +
            (this.#player.x - this.#previousPlayerX) * positionInterpolation;
        this.#renderPlayerY = this.#previousPlayerY +
            (this.#player.y - this.#previousPlayerY) * positionInterpolation;

        const ctx = this.#ctx;

        this.#cameraRotation = this.#player.gravityAngle;
        this.#updateCamera(deltaTime);

        ctx.clearRect(
            0,
            0,
            this.#canvas.width,
            this.#canvas.height
        );

        ctx.save();
        ctx.translate(this.#canvas.width / 2, this.#canvas.height / 2);
        ctx.rotate(this.#cameraRotation);
        ctx.translate(-this.#canvas.width / 2, -this.#canvas.height / 2);
        ctx.globalCompositeOperation = "screen";

        for (const flow of this.#airflows) {
            if (!this.#isVisible(flow.x, flow.y, flow.w, flow.h)) continue;
            ctx.globalAlpha = flow.isActive(this.#activeLayer) ? 1 : 0.3;
            flow.draw(this.#offsetX + flow.x * this.#scale,
                this.#offsetY + flow.y * this.#scale, this.#scale, this.#elapsedTime);
        }

        for (const spike of this.#spikes) {
            if (!this.#isVisible(spike.x, spike.y, spike.w, spike.h)) {
                continue;
            }

            const screenX =
                this.#offsetX +
                spike.x * this.#scale;

            const screenY =
                this.#offsetY +
                spike.y * this.#scale;

            ctx.globalAlpha =
                spike.isSolid(this.#activeLayer)
                    ? 1
                    : 0.3;

            spike.draw(screenX, screenY, this.#scale);
        }

        for (const miniBlackhole of this.#miniBlackholes) {
            if (!this.#isVisible(
                miniBlackhole.x + miniBlackhole.w / 2 - MiniBlackhole.PULL_RADIUS,
                miniBlackhole.y + miniBlackhole.h / 2 - MiniBlackhole.PULL_RADIUS,
                MiniBlackhole.PULL_RADIUS * 2,
                MiniBlackhole.PULL_RADIUS * 2
            )) {
                continue;
            }

            const screenX =
                this.#offsetX + miniBlackhole.x * this.#scale;
            const screenY =
                this.#offsetY + miniBlackhole.y * this.#scale;

            ctx.globalAlpha =
                miniBlackhole.isSolid(this.#activeLayer)
                    ? 1
                    : 0.3;

            miniBlackhole.draw(
                screenX,
                screenY,
                this.#scale,
                this.#elapsedTime
            );
        }

        ctx.globalAlpha = 1;

        /*
         * 스폰 / 골인 파티클
         */

        for (const particle of this.#particles) {
            if (!this.#isVisible(particle.x, particle.y, 1, 1)) {
                continue;
            }

            const screenX =
                this.#offsetX +
                particle.x * this.#scale;

            const screenY =
                this.#offsetY +
                particle.y * this.#scale;

            particle.draw(
                ctx,
                screenX,
                screenY,
                this.#scale
            );
        }

        for (const block of this.#blocks) {
            if (this.#opticalBodies.has(block)) continue;
            if (!this.#isVisible(
                block.x,
                block.y,
                block.w,
                block.h + Block.MAX_VINE_LENGTH
            )) {
                continue;
            }

            const screenX =
                Math.round(
                    this.#offsetX +
                    block.x * this.#scale
                );

            const screenY =
                Math.round(
                    this.#offsetY +
                    block.y * this.#scale
                );

            const screenRight =
                Math.round(
                    this.#offsetX +
                    (block.x + this.#tileSize) * this.#scale
                );

            const screenBottom =
                Math.round(
                    this.#offsetY +
                    (block.y + this.#tileSize) * this.#scale
                );

            const screenWidth =
                screenRight - screenX;

            const screenHeight =
                screenBottom - screenY;

            /*
             * 현재 레이어에 포함되는 블록은 밝게,
             * 포함되지 않는 블록은 반투명하게 표시한다.
             */

            ctx.globalAlpha =
                block.isSolid(this.#activeLayer)
                    ? 1
                    : 0.3;

            block.draw(
                screenX,
                screenY,
                screenWidth / block.w
            );
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";

        const litNeon = this.#neonLighting(this.#laserPaths[this.#activeLayer]);
        for (const box of this.#ironBoxes.boxes) {
            if (!box.alive || !this.#isVisible(box.x, box.y, box.w, box.h)) continue;
            ctx.globalAlpha = box.isSolid(this.#activeLayer) ? 1 : .25;
            (box.lethal ? drawLaserBox : box.mirror ? drawMirrorBox : box.magneticShield ? drawDiamagneticBox : box.zeroGravity ? drawZeroGravityBox : drawIronBox)(ctx, this.#offsetX + box.x * this.#scale, this.#offsetY + box.y * this.#scale,
                box.w * this.#scale, box.color, box.direction);
        }
        ctx.globalAlpha = 1;
        for (const tile of this.#neonTiles) {
            if (!this.#isVisible(tile.x, tile.y, this.#tileSize, this.#tileSize)) continue;
            const active = tile[this.#activeLayer];
            ctx.globalAlpha = active ? 1 : 0.3;
            const draw = tile.type === 'lightBlock' ? drawLightBlock : drawNeonBlock;
            draw(ctx, this.#offsetX + tile.x * this.#scale, this.#offsetY + tile.y * this.#scale,
                this.#tileSize * this.#scale, tile.color,
                active && litNeon.has(`${tile.x / this.#tileSize},${tile.y / this.#tileSize}`));
        }
        ctx.globalAlpha = 1;
        for (const tile of this.#opticalTiles) {
            if (!this.#isVisible(tile.x, tile.y, this.#tileSize, this.#tileSize)) continue;
            ctx.globalAlpha = tile[this.#activeLayer] ? 1 : 0.3;
            drawOpticalTile(ctx, this.#offsetX + tile.x * this.#scale,
                this.#offsetY + tile.y * this.#scale, this.#tileSize * this.#scale,
                tile.color, tile.type, tile.direction,
                ['not', 'and', 'or', 'xor', 'delay'].includes(tile.type) ? this.#laserCircuit.isEnabled(tile.x / this.#tileSize, tile.y / this.#tileSize, this.#activeLayer) :
                (tile.type === 'pulse' || tile.type === 'lever') && this.#pulseBlocks.isEnabled(tile.x / this.#tileSize, tile.y / this.#tileSize),
                tile.type === 'delay' ? this.#laserCircuit.delayProgress(tile.x / this.#tileSize, tile.y / this.#tileSize, this.#activeLayer) : null);
        }
        ctx.globalAlpha = 1;
        for (const tile of this.#gravityControllers.tiles) {
            if (!this.#isVisible(tile.x, tile.y, tile.w, tile.h)) continue;
            ctx.globalAlpha = tile[this.#activeLayer] ? 1 : .3;
            const color = `rgb(${['R', 'G', 'B'].map(c => tile[c] ? 255 : 0).join(',')})`;
            drawGravityController(ctx, this.#offsetX + tile.x * this.#scale, this.#offsetY + tile.y * this.#scale,
                this.#tileSize * this.#scale, color, tile.direction);
        }
        ctx.globalAlpha = 1;
        // World objects share the lighting mask; laser beams remain emissive above it.
        for (const magnet of this.#magnets) {
            ctx.globalAlpha = magnet[this.#activeLayer] ? 1 : .3;
            drawMagnet(ctx, this.#offsetX + magnet.x * this.#scale, this.#offsetY + magnet.y * this.#scale,
                this.#tileSize * this.#scale, magnet.color, magnet.direction,
                magnetPowered(this.#laserPaths[this.#activeLayer], magnet.x / this.#tileSize, magnet.y / this.#tileSize),
                Boolean(magnet[this.#activeLayer]), magnetReach(magnet, this.#activeLayer, [...this.#magneticShields, ...this.#ironBoxes.magneticShields()]) * this.#scale);
        }
        for (const shield of this.#magneticShields) {
            ctx.globalAlpha = shield[this.#activeLayer] ? 1 : .3;
            drawDiamagnetic(ctx, this.#offsetX + shield.x * this.#scale, this.#offsetY + shield.y * this.#scale,
                this.#tileSize * this.#scale, shield.color);
        }
        ctx.globalAlpha = 1;
        this.#drawFlashlight();
        drawLaserPaths(ctx, this.#laserPaths[this.#activeLayer], this.#tileSize * this.#scale, this.#offsetX, this.#offsetY);
        for (const box of this.#ironBoxes.active(this.#activeLayer)) {
            if (!box.lethal || !this.#isVisible(box.x, box.y, box.w, box.h)) continue;
            drawLaserBoxField(ctx, this.#offsetX + box.x * this.#scale, this.#offsetY + box.y * this.#scale,
                box.w * this.#scale, box.color);
        }
        this.#drawFallingStars(deltaTime);

        /*
         * Player 화면 좌표 계산
         */

        const playerScreenX =
            Math.round(
                this.#offsetX +
                this.#renderPlayerX * this.#scale
            );

        const playerScreenY =
            Math.round(
                this.#offsetY +
                this.#renderPlayerY * this.#scale
            );

        const spawnProgress =
            Math.min(
                1,
                this.#spawnElapsed / this.#spawnDuration
            );

        const easedSpawnProgress =
            1 - Math.pow(1 - spawnProgress, 3);

        let portalScale = 1;

        if (this.#transitioning && !this.#transitionLoaded) {

            const transitionProgress =
                Math.min(
                    1,
                    this.#transitionTime / (this.#transitionDuration / 2)
                );

            portalScale =
                Math.pow(1 - transitionProgress, 2);
        }

        const playerDrawScale =
            this.#scale *
            (0.35 + easedSpawnProgress * 0.65) *
            portalScale;

        const playerDrawX =
            playerScreenX +
            (this.#player.w * this.#scale - this.#player.w * playerDrawScale) / 2;

        const playerDrawY =
            playerScreenY +
            (this.#player.h * this.#scale - this.#player.h * playerDrawScale) / 2;

        ctx.save();
        ctx.globalAlpha = easedSpawnProgress;

        this.#player.setGlowColor(
            this.#layerFlashTime > 0
                ? this.#layerFlashColor
                : "#FFFFFF"
        );

        this.#player.onlineColor = null;
        this.#player.draw(
            playerDrawX,
            playerDrawY,
            playerDrawScale
        );

        ctx.restore();

        /*
 * Goal 렌더링
 */

        if (this.#goal && !this.#fragmentCollected) {

            const goalScreenX =
                Math.round(
                    this.#offsetX +
                    this.#goal.x * this.#scale
                );

            const goalScreenY =
                Math.round(
                    this.#offsetY +
                    this.#goal.y * this.#scale
                );

            if (this.#goalFragment) {
                const x = goalScreenX + 32 * this.#scale;
                const y = goalScreenY + (30 + Math.sin(this.#elapsedTime * 2) * 4) * this.#scale;
                const size = 15 * this.#scale;
                ctx.save();
                ctx.fillStyle = ctx.shadowColor = this.#goalFragment;
                ctx.shadowBlur = 18;
                ctx.beginPath();
                ctx.moveTo(x, y - size);
                ctx.lineTo(x + size * 0.7, y - size * 0.2);
                ctx.lineTo(x + size * 0.3, y + size);
                ctx.lineTo(x - size * 0.7, y + size * 0.2);
                ctx.closePath(); ctx.fill(); ctx.restore();
            } else {
                this.#goal.draw(goalScreenX, goalScreenY, this.#scale);
            }
        }

        if (this.#goalFragment && this.#fragmentCollected) {
            const x = this.#offsetX + this.#spawnPoint.x * this.#scale;
            const y = this.#offsetY + this.#spawnPoint.y * this.#scale;
            ctx.save();
            ctx.strokeStyle = ctx.shadowColor = this.#goalFragment;
            ctx.shadowBlur = 16;
            ctx.lineWidth = 3 * this.#scale;
            ctx.beginPath();
            ctx.ellipse(x, y, 22 * this.#scale, 34 * this.#scale, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 0.3 + Math.sin(this.#elapsedTime * 3) * 0.1;
            ctx.lineWidth = 7 * this.#scale;
            ctx.stroke(); ctx.restore();
        }

        if (this.#online && this.#opponent) {
            const other = this.#opponent;
            ctx.save();
            ctx.globalAlpha = 0.5;
            ctx.fillStyle = "#FFFFFF";
            ctx.shadowColor = ctx.fillStyle;
            ctx.shadowBlur = 22;
            ctx.fillRect(this.#offsetX + other.x * this.#scale,
                this.#offsetY + other.y * this.#scale,
                this.#player.w * this.#scale, this.#player.h * this.#scale);
            ctx.restore();
        }

        ctx.restore();
        if (this.#gravityFlashTime > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = .3;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, this.#canvas.width, this.#canvas.height);
            ctx.restore();
        }
        this.#drawLayerIndicator();
        this.#drawTransition();
    }


    #drawFlashlight() {

        const lightCtx = this.#lightCtx;

        lightCtx.globalCompositeOperation = "source-over";
        lightCtx.globalAlpha = 1;
        lightCtx.fillStyle = "#000000";
        lightCtx.fillRect(this.#lightBounds.x, this.#lightBounds.y, this.#lightBounds.w, this.#lightBounds.h);

        const drawLight = (centerX, centerY, radius, strength) => {

            const gradient = lightCtx.createRadialGradient(
                centerX,
                centerY,
                0,
                centerX,
                centerY,
                radius
            );

            gradient.addColorStop(
                0,
                `rgba(0, 0, 0, ${strength})`
            );

            gradient.addColorStop(
                0.35,
                `rgba(0, 0, 0, ${strength * 0.95})`
            );

            gradient.addColorStop(
                0.60,
                `rgba(0, 0, 0, ${strength * 0.65})`
            );

            gradient.addColorStop(
                0.80,
                `rgba(0, 0, 0, ${strength * 0.25})`
            );

            gradient.addColorStop(
                1,
                "rgba(0, 0, 0, 0)"
            );

            lightCtx.globalCompositeOperation = "destination-out";
            lightCtx.fillStyle = gradient;
            lightCtx.fillRect(
                centerX - radius,
                centerY - radius,
                radius * 2,
                radius * 2
            );
        };

        const playerCenterX =
            this.#offsetX +
            (this.#renderPlayerX + this.#player.w / 2) * this.#scale;

        const playerCenterY =
            this.#offsetY +
            (this.#renderPlayerY + this.#player.h / 2) * this.#scale;

        const radius = PLAYER_FLASHLIGHT_SIZE * this.#scale;

        drawLight(
            playerCenterX,
            playerCenterY,
            radius,
            1
        );

        for (const miniBlackhole of this.#miniBlackholes) {
            if (!miniBlackhole.isSolid(this.#activeLayer) || !this.#isVisible(
                miniBlackhole.x + miniBlackhole.w / 2 - 140,
                miniBlackhole.y + miniBlackhole.h / 2 - 140, 280, 280
            )) {
                continue;
            }

            drawLight(
                this.#offsetX + (miniBlackhole.x + miniBlackhole.w / 2) * this.#scale,
                this.#offsetY + (miniBlackhole.y + miniBlackhole.h / 2) * this.#scale,
                140 * this.#scale,
                0.2
            );
        }

        const litNeon = this.#neonLighting(this.#laserPaths[this.#activeLayer]);
        for (const tile of this.#neonTiles) {
            if (tile.type !== 'neon' || !tile[this.#activeLayer] ||
                !litNeon.has(`${tile.x / this.#tileSize},${tile.y / this.#tileSize}`)) continue;
            const centerX = tile.x + this.#tileSize / 2;
            const centerY = tile.y + this.#tileSize / 2;
            if (!this.#isVisible(centerX - NEON_LIGHT_RADIUS, centerY - NEON_LIGHT_RADIUS,
                NEON_LIGHT_RADIUS * 2, NEON_LIGHT_RADIUS * 2)) continue;
            drawLight(this.#offsetX + centerX * this.#scale,
                this.#offsetY + centerY * this.#scale, NEON_LIGHT_RADIUS * this.#scale, 1);
        }

        if (
            this.#explosionLightPoint &&
            this.#explosionLightTime > 0
        ) {

            const progress =
                1 -
                this.#explosionLightTime / this.#explosionLightDuration;

            drawLight(
                this.#offsetX + this.#explosionLightPoint.x * this.#scale,
                this.#offsetY + this.#explosionLightPoint.y * this.#scale,
                radius,
                1 - progress
            );
        }

        const ctx = this.#ctx;

        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(
            this.#lightCanvas,
            this.#lightBounds.x,
            this.#lightBounds.y,
            this.#lightBounds.w,
            this.#lightBounds.h
        );
        ctx.restore();

        if (this.#layerFlashTime > 0) {

            const progress =
                this.#layerFlashElapsed / this.#layerFlashDuration;

            const fadeProgress =
                progress < 0.25
                    ? progress / 0.25
                    : (1 - progress) / 0.75;

            const intensity =
                fadeProgress * fadeProgress * (3 - 2 * fadeProgress);
            const centerAlpha =
                Math.round(intensity * 80).toString(16).padStart(2, "0");
            const edgeAlpha =
                Math.round(intensity * 35).toString(16).padStart(2, "0");

            const color = this.#layerFlashColor;
            const gradient = ctx.createRadialGradient(
                playerCenterX,
                playerCenterY,
                0,
                playerCenterX,
                playerCenterY,
                radius
            );

            gradient.addColorStop(
                0,
                `${color}${centerAlpha}`
            );
            gradient.addColorStop(
                0.5,
                `${color}${edgeAlpha}`
            );
            gradient.addColorStop(
                1,
                `${color}00`
            );

            ctx.save();
            ctx.globalCompositeOperation = "screen";
            ctx.fillStyle = gradient;
            ctx.fillRect(
                0,
                0,
                this.#canvas.width,
                this.#canvas.height
            );
            ctx.restore();
        }

        this.#drawExplosionFlash();
    }

    #drawExplosionFlash() {

        if (
            !this.#explosionLightPoint ||
            this.#explosionLightTime <= 0
        ) {
            return;
        }

        const progress =
            1 -
            this.#explosionLightTime / this.#explosionLightDuration;

        const intensity =
            Math.pow(1 - progress, 2) * 0.9;

        const centerX =
            this.#offsetX +
            this.#explosionLightPoint.x * this.#scale;

        const centerY =
            this.#offsetY +
            this.#explosionLightPoint.y * this.#scale;

        const radius =
            400 * this.#scale;

        const ctx = this.#ctx;

        ctx.save();
        ctx.globalCompositeOperation = "screen";

        const gradient = ctx.createRadialGradient(
            centerX,
            centerY,
            0,
            centerX,
            centerY,
            radius
        );

        gradient.addColorStop(
            0,
            `rgba(255, 255, 255, ${intensity})`
        );

        gradient.addColorStop(
            0.35,
            `rgba(255, 255, 255, ${intensity * 0.4})`
        );

        gradient.addColorStop(
            0.75,
            `rgba(255, 255, 255, ${intensity * 0.08})`
        );

        gradient.addColorStop(
            1,
            "rgba(255, 255, 255, 0)"
        );

        ctx.fillStyle = gradient;
        ctx.fillRect(
            0,
            0,
            this.#canvas.width,
            this.#canvas.height
        );

        ctx.restore();
    }

    #drawTransition() {

        if (!this.#transitioning) {
            return;
        }

        const progress = Math.max(
            0,
            Math.min(
                1,
                this.#transitionTime / this.#transitionDuration
            )
        );

        const blackoutProgress =
            progress < 0.5
                ? progress * 2
                : (1 - progress) * 2;

        const opacity =
            blackoutProgress * blackoutProgress *
            (3 - 2 * blackoutProgress);

        const ctx = this.#ctx;

        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.fillStyle = "#000000";
        ctx.fillRect(
            0,
            0,
            this.#canvas.width,
            this.#canvas.height
        );
        ctx.restore();

        if (progress >= 0.5) {
            return;
        }

        const clearProgress = progress * 2;
        const easedProgress =
            clearProgress * clearProgress * (3 - 2 * clearProgress);
        const centerX =
            this.#offsetX +
            (this.#player.x + this.#player.w / 2) * this.#scale;
        const centerY =
            this.#offsetY +
            (this.#player.y + this.#player.h / 2) * this.#scale;
        const maxRadius = Math.max(
            this.#canvas.width,
            this.#canvas.height
        ) * 0.75;
        const ringRadius =
            100 * this.#scale + maxRadius * (1 - easedProgress);
        const color = "#FFFFFF";

        ctx.save();
        ctx.globalCompositeOperation = "screen";

        const glow = ctx.createRadialGradient(
            centerX,
            centerY,
            0,
            centerX,
            centerY,
            ringRadius
        );

        glow.addColorStop(0, `${color}AA`);
        glow.addColorStop(0.25, `${color}44`);
        glow.addColorStop(1, `${color}00`);

        ctx.fillStyle = glow;
        ctx.fillRect(
            0,
            0,
            this.#canvas.width,
            this.#canvas.height
        );

        ctx.lineWidth = Math.max(2, 5 * this.#scale * (1 - clearProgress));
        ctx.strokeStyle = `${color}${Math.round((1 - clearProgress) * 220)
            .toString(16)
            .padStart(2, "0")}`;
        ctx.beginPath();
        ctx.arc(centerX, centerY, ringRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.translate(centerX, centerY);
        ctx.rotate(clearProgress * Math.PI * 1.5);
        ctx.strokeStyle = `${color}${Math.round((1 - clearProgress) * 100)
            .toString(16)
            .padStart(2, "0")}`;

        for (let ray = 0; ray < 8; ray++) {
            ctx.rotate(Math.PI / 4);
            ctx.beginPath();
            ctx.moveTo(ringRadius * 0.35, 0);
            ctx.lineTo(ringRadius * 1.2, 0);
            ctx.stroke();
        }

        ctx.restore();
    }

    #drawLayerIndicator() {

        const ctx = this.#ctx;

        const padding = 24;

        ctx.save();

        ctx.font = this.#canvas.width < 600 ? "12px Orbitron, sans-serif" : "16px Orbitron, sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "top";

        ctx.fillStyle = "#FFFFFF";

        ctx.fillText(
            this.#activeLayer,
            this.#canvas.width - padding,
            padding
        );

        ctx.textAlign = "left";

        const fpsText = `FPS ${this.#fps.toFixed(0)}  ${this.#frameTime.toFixed(1)} ms`;
        const timerText = `TIME ${this.#stageTime.toFixed(2)} s`;

        ctx.fillText(
            fpsText,
            padding,
            padding
        );

        ctx.fillText(
            `MAX ${this.#maxFrameTime.toFixed(1)} ms`,
            padding,
            this.#canvas.width < 600 ? padding + 64 : padding + 24
        );

        ctx.fillText(
            timerText,
            this.#canvas.width < 600 ? padding : padding + 220,
            this.#canvas.width < 600 ? padding + 24 : padding
        );

        if (this.#recordKey) {
            ctx.fillText(`BEST ${this.#bestTime === null ? '—' : this.#bestTime.toFixed(2) + ' s'}`,
                this.#canvas.width < 600 ? padding : padding + 220,
                this.#canvas.width < 600 ? padding + 44 : padding + 24);
        }
        ctx.restore();
    }

    run() {

        if (this.#running) {
            return;
        }

        this.#running = true;

        let lastTime = performance.now();
        let physicsAccumulator = 0;
        let sampleTime = 0;
        let sampleFrames = 0;
        let sampleMax = 0;
        const physicsStep = 1 / 60;

        const loop = (currentTime) => {

            if (!this.#running) {
                return;
            }

            const frameDeltaTime =
                (currentTime - lastTime) / 1000;

            lastTime = currentTime;

            sampleTime += frameDeltaTime;
            sampleFrames++;
            sampleMax = Math.max(sampleMax, frameDeltaTime * 1000);
            if (sampleTime >= 0.5) {
                this.#fps = sampleFrames / sampleTime;
                this.#frameTime = sampleTime * 1000 / sampleFrames;
                this.#maxFrameTime = sampleMax;
                sampleTime = 0;
                sampleFrames = 0;
                sampleMax = 0;
            }
            if (!this.#countdownPaused && !this.#raceFrozen) this.#elapsedTime += frameDeltaTime;

            /*
             * 실제 경과 시간을 고정 물리 스텝으로 누적한다.
             * 디스플레이 주사율과 물리 속도를 분리한다.
             */

            physicsAccumulator += Math.min(
                frameDeltaTime,
                0.25
            );

            while (physicsAccumulator >= physicsStep) {

                this.update(physicsStep);
                physicsAccumulator -= physicsStep;
            }

            this.draw(frameDeltaTime, physicsAccumulator / physicsStep);

            this.#animationFrameId = requestAnimationFrame(loop);
        };

        this.#animationFrameId = requestAnimationFrame(loop);
    }

    stop() {

        this.#running = false;

        if (this.#animationFrameId !== null) {
            cancelAnimationFrame(this.#animationFrameId);
            this.#animationFrameId = null;
        }

        for (const sound of [this.#layerChangeSound, this.#explosionSound]) {
            sound.pause();
            sound.currentTime = 0;
        }

        window.removeEventListener("resize", this.#resizeHandler);
        window.removeEventListener("keydown", this.#keyDownHandler);
        this.#player?.dispose();
    }
}
