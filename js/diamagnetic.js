export function drawDiamagnetic(ctx, x, y, size, color) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#171c24';
    ctx.fillRect(x + size * .04, y + size * .04, size * .92, size * .92);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, size * .04);
    ctx.strokeRect(x + size * .08, y + size * .08, size * .84, size * .84);
    ctx.beginPath();
    for (const offset of [.34, .66]) {
        ctx.moveTo(x + size * offset, y + size * .2);
        ctx.lineTo(x + size * offset, y + size * .8);
    }
    ctx.moveTo(x + size * .2, y + size * .5);
    ctx.lineTo(x + size * .8, y + size * .5);
    ctx.stroke();
    ctx.restore();
}
