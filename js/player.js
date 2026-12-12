import { bodyGravityFrame } from './gravity.js';
import { keyBindings } from "./keybindings.js";
import { audioSettings } from './audio-settings.js';

import { GameObject } from "./object.js";
import { drawColorTexture } from "./texture.js";

const jumpSoundVolume = 0.1;
const COYOTE_TIME = 0.04;

export class Player extends GameObject {

    inputEnabled = true;

    #xStretch = 0.18;
    #yStretch = 0.18;

    #keys = {
        left: false,
        right: false
    };

    // 이동
    #acceleration = 18000;
    #airAcceleration = 9000;
    #maxSpeed = 7500;

    // 바닥 판정
    #isGrounded = false;
    #coyoteRemaining = 0;

    // 스폰
    #spawnX;
    #spawnY;

    // 사운드
    #jumpSound = new Audio("./sfx/Jump.wav");

    // 렌더링
    #ctx;
    #onJump;

    // 젤리 시각 효과
    #stretch = 0;
    #squash = 0;
    #lastVx = 0;
    #keyDownHandler = (event) => this.#keyDown(event);
    #keyUpHandler = (event) => this.#keyUp(event);
    #blurHandler = () => { this.#keys.left = false; this.#keys.right = false; };

    constructor(ctx, x, y, onJump = null) {

        super(
            ctx,
            x,
            y,

            32,
            32,

            "#FFFFFF",

            {
                glow: true,
                glowColor: "#FFFFFF"
            }
        );

        this.#ctx = ctx;
        this.#onJump = onJump;
        window.addEventListener("blur", this.#blurHandler);

        this.#spawnX = x;
        this.#spawnY = y;

        window.addEventListener(
            "keydown",
            this.#keyDownHandler
        );

        window.addEventListener(
            "keyup",
            this.#keyUpHandler
        );
    }

    dispose() {

        window.removeEventListener("blur", this.#blurHandler);
        window.removeEventListener("keydown", this.#keyDownHandler);
        window.removeEventListener("keyup", this.#keyUpHandler);
        this.#jumpSound.pause();
        this.#jumpSound.currentTime = 0;
    }

    #keyDown(event) {
        if (!this.inputEnabled) return;
        const action = keyBindings.action(event);
        if (action === 'left' || action === 'right') {
            this.#keys[action] = true;
            event.preventDefault();
        } else if (action === 'jump') {
            if (!event.repeat) this.#jump();
            event.preventDefault();
        }
    }

    #keyUp(event) {
        const bindings = keyBindings.get();
        for (const action of ['left', 'right']) if (bindings[action] === event.code) this.#keys[action] = false;
    }

    setHorizontalInput(direction, active) {
        if (direction === "left") {
            this.#keys.left = Boolean(active);
            return;
        }

        if (direction === "right") {
            this.#keys.right = Boolean(active);
        }
    }

    jump() {
        this.#jump();
    }

    #jump() {
        if (!this.inputEnabled) return;

        if (!this.#isGrounded && this.#coyoteRemaining <= 0) {
            return;
        }

        const frame = bodyGravityFrame(this);
        const vertical = this.vx * frame.gx + this.vy * frame.gy;
        this.vx += frame.gx * (-820 - vertical);
        this.vy += frame.gy * (-820 - vertical);
        this.#isGrounded = false;
        this.#coyoteRemaining = 0;
        this.#onJump?.();

        this.#jumpSound.volume = jumpSoundVolume * audioSettings.volume;
        this.#jumpSound.currentTime = 0;
        this.#jumpSound.play().catch(() => {});
    }

    setGravityDirection(direction) {
        if (!super.setGravityDirection(direction)) return false;
        this.#isGrounded = false;
        this.#coyoteRemaining = 0;
        return true;
    }

    respawn() {
        this.resetGravity();

        this.x = this.#spawnX;
        this.y = this.#spawnY;

        this.vx = 0;
        this.vy = 0;

        this.#isGrounded = false;
        this.#coyoteRemaining = 0;

        // 시각 효과 초기화
        this.#stretch = 0;
        this.#squash = 0;
        this.#lastVx = 0;
    }

    setGrounded(value) {

        this.#isGrounded = value;
        if (value) this.#coyoteRemaining = COYOTE_TIME;
    }

    get isGrounded() {

        return this.#isGrounded;
    }

    update(deltaTime) {
        this.#coyoteRemaining = Math.max(0, this.#coyoteRemaining - deltaTime);

        const acceleration =
            this.#isGrounded
                ? this.#acceleration
                : this.#airAcceleration;

        const frame = bodyGravityFrame(this);
        const input = Number(this.#keys.right) - Number(this.#keys.left);
        const tangent = this.vx * frame.rx + this.vy * frame.ry;
        const next = Math.max(-this.#maxSpeed, Math.min(this.#maxSpeed, tangent + input * acceleration * deltaTime));
        this.vx += frame.rx * (next - tangent);
        this.vy += frame.ry * (next - tangent);

        super.update(deltaTime);
    }

    draw(screenX, screenY, scale = 1) {

        const ctx = this.#ctx;

        /*
         * 현재 이동 속도
         */

        const frame = bodyGravityFrame(this);
        const tangent = this.vx * frame.rx + this.vy * frame.ry;
        const horizontalSpeed = Math.abs(tangent);

        /*
         * 수평 속도가 빠를수록
         * 살짝만 늘어나도록 둔다.
         */

        const speedRatio =
            Math.min(
                horizontalSpeed / 700,
                1
            );

        const targetStretch =
            speedRatio * 0.3;

        /*
         * 갑작스러운 가속이나 감속에
         * 살짝 눌리는 효과
         */

        const accelerationChange =
            tangent - this.#lastVx;

        const targetSquash =
            Math.min(
                Math.abs(accelerationChange) / 420,
                1
            ) * 0.08;

        /*
         * 부드러운 젤리 보간
         */

        this.#stretch +=
            (
                targetStretch -
                this.#stretch
            ) * 0.08;

        this.#squash +=
            (
                targetSquash -
                this.#squash
            ) * 0.12;

        this.#lastVx = tangent;

        /*
         * 이동 방향
         *
         * 속도가 너무 느리면
         * 현재 방향을 유지한다.
         */

        /*
         * 기본 크기
         */

        const width =
            this.w * scale;

        const height =
            this.h * scale;

        /*
         * 이동 방향으로 늘어난다.
         *
         * X축은 늘어나고
         * Y축은 살짝 압축된다.
         */

        const stretchX =
            1 + this.#stretch * this.#xStretch;

        const stretchY =
            1 - this.#stretch * this.#yStretch;

        /*
         * 순간적인 눌림
         */

        const squashX =
            1 - this.#squash * 0.75;

        const squashY =
            1 + this.#squash * 0.65;

        const finalScaleX =
            stretchX * squashX;

        const finalScaleY =
            stretchY * squashY;

        /*
         * 플레이어 중심
         */

        const centerX =
            screenX +
            width / 2 +
            this.vx * 0.005;

        const centerY =
            screenY +
            height / 2 +
            this.vy * 0.005;

        ctx.save();

        /*
         * 중심을 기준으로 변형
         */

        ctx.translate(
            centerX,
            centerY
        );

        /*
         * 젤리 형태로 스케일
         */

        ctx.rotate(-frame.angle);
        ctx.scale(
            finalScaleX,
            finalScaleY
        );

        /*
         * 플레이어 색상
         */

        ctx.fillStyle = this.onlineColor || "#FFFFFF";

        /*
         * 네온 글로우
         */

        ctx.shadowColor = this.onlineColor || "#FFFFFF";
        ctx.shadowBlur = 22;

        /*
         * 일반 사각형
         */

        ctx.fillRect(
            -width / 2,
            -height / 2,
            width,
            height
        );

        drawColorTexture(
            ctx,
            "#FFFFFF",
            -width / 2,
            -height / 2,
            width,
            height,
            "rect"
        );

        ctx.restore();
    }
}
