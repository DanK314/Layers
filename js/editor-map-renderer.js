import { drawNeonBlock, drawLightBlock } from './neon.js';
import { drawIronBox, drawZeroGravityBox, drawMirrorBox, drawDiamagneticBox, drawLaserBox } from './iron-box.js';
import { drawColorTexture } from './texture.js';
import { opticalTile, drawOpticalTile } from './laser.js';
import { directionalTile } from './map-direction.js';
import { drawAirflow } from './airflow.js';
import { drawMagnet } from './magnet.js';
import { drawGravityController } from './gravity.js';
import { drawDiamagnetic } from './diamagnetic.js';

export const EDITOR_COLORS = {
    R: '#FF0000', G: '#00FF00', B: '#0000FF', Y: '#FFFF00',
    M: '#FF00FF', C: '#00FFFF', W: '#FFFFFF'
};

// The editor and map selection preview share symbols, textures and grid styling.
export function drawEditorMapCell(ctx, { x: px, y: py, size: cellSize, color, object, direction, lit = false, alpha = 1 }) {
    /*
     * 배경
     */

    ctx.fillStyle = "#000000";

    ctx.fillRect(
        px,
        py,
        cellSize,
        cellSize
    );


    /*
     * 오브젝트가 공기가 아니면
     * 선택된 색상으로 표시
     */

    if (
        object !== "." &&
        color !== "."
    ) {

        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.fillStyle =
            EDITOR_COLORS[color];

        ctx.shadowColor =
            EDITOR_COLORS[color];

        ctx.shadowBlur = 8;


        /*
         * BLOCK
         */

        if (object === "#") {

            const blockX = px + cellSize * 0.08;
            const blockY = py + cellSize * 0.08;
            const blockSize = cellSize * 0.84;

            ctx.fillRect(
                blockX,
                blockY,
                blockSize,
                blockSize
            );

            drawColorTexture(
                ctx,
                EDITOR_COLORS[color],
                blockX,
                blockY,
                blockSize,
                blockSize,
                "rect"
            );
        }


        /*
         * SPIKE
         */

        else if (object === 'G') {
            const tile = directionalTile(object, direction);
            drawGravityController(ctx, px, py, cellSize, EDITOR_COLORS[color], tile.direction);
        }
        else if (object === 'K') {
            drawDiamagnetic(ctx, px, py, cellSize, EDITOR_COLORS[color]);
        }
        else if (object === 'H') {
            drawMagnet(ctx, px, py, cellSize, EDITOR_COLORS[color], directionalTile(object, direction).direction, lit);
        }
        else if (object === 'U' || object === 'J' || object === 'B') {
            const draw = object === 'U' ? drawMirrorBox : object === 'J' ? drawDiamagneticBox : drawLaserBox;
            draw(ctx, px, py, cellSize, EDITOR_COLORS[color], directionalTile(object, direction)?.direction);
        }
        else if (object === 'Z') {
            drawZeroGravityBox(ctx, px, py, cellSize, EDITOR_COLORS[color]);
        }
        else if (object === 'I') {
            drawIronBox(ctx, px + cellSize * .05, py + cellSize * .05, cellSize * .9, EDITOR_COLORS[color]);
        }
        else if (object === 'E' || object === 'T') {
            const draw = object === 'T' ? drawLightBlock : drawNeonBlock;
            draw(ctx, px, py, cellSize, EDITOR_COLORS[color], lit);
        }

        else if (object === "^") {

            const cx = px + cellSize * 0.5;
            const cy = py + cellSize * 0.5;
            const half = cellSize * 0.36;

            ctx.beginPath();
            ctx.moveTo(cx, py + 2);
            ctx.lineTo(px + cellSize - 2, cy);
            ctx.lineTo(cx, py + cellSize - 2);
            ctx.lineTo(px + 2, cy);
            ctx.closePath();
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(cx, py + half);
            ctx.lineTo(px + cellSize - half, cy);
            ctx.lineTo(cx, py + cellSize - half);
            ctx.lineTo(px + half, cy);
            ctx.closePath();
            ctx.fill();

            drawColorTexture(
                ctx,
                EDITOR_COLORS[color],
                px,
                py,
                cellSize,
                cellSize,
                "diamond"
            );
        }

        /*
         * MINI BLACKHOLE
         */

        else if (opticalTile(object)) {
            const tile = opticalTile(object, direction);
            drawOpticalTile(ctx, px, py, cellSize, EDITOR_COLORS[color], tile.type, tile.direction);
        }

        else if (directionalTile(object)?.type === "airflow") {
            drawAirflow(ctx, px, py, cellSize, EDITOR_COLORS[color], directionalTile(object, direction).direction);
        }

        else if (object === "O") {

            const cx = px + cellSize * 0.5;
            const cy = py + cellSize * 0.5;

            for (let particle = 0; particle < 8; particle++) {
                const angle = particle / 8 * Math.PI * 2;
                const orbit = cellSize * (0.12 + particle * 0.018);

                ctx.beginPath();
                ctx.arc(
                    cx + Math.cos(angle) * orbit,
                    cy + Math.sin(angle) * orbit * 0.75,
                    Math.max(1, cellSize * 0.035),
                    0,
                    Math.PI * 2
                );
                ctx.fill();
            }

            const coreRadius = cellSize * 0.12;
            const coreX = cx - coreRadius;
            const coreY = cy - coreRadius;
            const coreSize = coreRadius * 2;

            ctx.beginPath();
            ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
            ctx.fill();

            drawColorTexture(
                ctx,
                EDITOR_COLORS[color],
                coreX,
                coreY,
                coreSize,
                coreSize,
                "circle"
            );
        }


        /*
         * PLAYER
         */

        else if (object === "@") {

            ctx.beginPath();

            ctx.arc(
                px + cellSize * 0.5,
                py + cellSize * 0.5,
                cellSize * 0.30,
                0,
                Math.PI * 2
            );

            ctx.fill();
        }


        /*
         * GOAL
         */

        else if (object === "$") {

            ctx.strokeStyle =
                EDITOR_COLORS[color];

            ctx.lineWidth =
                Math.max(2, cellSize * 0.08);

            ctx.strokeRect(
                px + cellSize * 0.2,
                py + cellSize * 0.2,
                cellSize * 0.6,
                cellSize * 0.6
            );
        }

        ctx.shadowBlur = 0;
        ctx.restore();
    }


    /*
     * 맵 격자
     */

    ctx.strokeStyle = "#5e5e5e";

    ctx.lineWidth = 1;

    ctx.strokeRect(
        px + 0.5,
        py + 0.5,
        cellSize - 1,
        cellSize - 1
    );
}

