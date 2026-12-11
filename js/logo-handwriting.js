// One shared clock for the paint, hand, footsteps and spray sound.
export function playLogoHandwriting(scene, { reduced = false, onStroke = () => {} } = {}) {
    const strokes = [...scene.querySelectorAll('[data-paint-stroke]')];
    const person = scene.querySelector('.repair-person');
    const body = scene.querySelector('.repair-body');
    const upper = scene.querySelector('.repair-upper-arm');
    const forearm = scene.querySelector('.repair-forearm');
    const wrist = scene.querySelector('.repair-wrist');
    const legA = scene.querySelector('.repair-leg-a');
    const legB = scene.querySelector('.repair-leg-b');
    const mist = scene.querySelector('.handwriting-spray');
    const drips = scene.querySelector('.paint-drips');
    let time = 3300, previousLetter, previousX = 20;
    const schedule = strokes.map(path => {
        const length = path.getTotalLength();
        const letter = path.dataset.letter;
        const x = Number(path.dataset.stand);
        const moving = letter !== previousLetter;
        const travel = moving ? 300 : 100;
        const start = time + travel;
        const duration = Math.max(140, Math.min(650, length * 4.5));
        path.style.strokeDashoffset = '1';
        const stroke = { path, length, x, fromX: previousX, travelStart: time, start, end: start + duration, duration };
        time = stroke.end + 70;
        previousLetter = letter;
        previousX = x;
        return stroke;
    });
    const paintEnd = time;
    const duration = paintEnd + 3200;
    const startTime = performance.now();
    let frame, done, lastStroke = -1;
    const finished = new Promise(resolve => { done = resolve; });
    const clamp = n => Math.max(0, Math.min(1, n));
    const ease = n => n * n * (3 - 2 * n);
    const degrees = radians => radians * 180 / Math.PI;
    const rotate = (node, angle) => { node.style.transform = `rotate(${angle}deg)`; };

    function draw(now) {
        const elapsed = now - startTime;
        let current = -1, x = 20, walking = false, point;
        if (elapsed < 2200) {
            x = -110 + 130 * clamp(elapsed / 2200);
            walking = true;
        } else if (elapsed < paintEnd) {
            current = schedule.findIndex(stroke => elapsed <= stroke.end + 70);
            if (current >= 0) {
                const stroke = schedule[current];
                const travel = clamp((elapsed - stroke.travelStart) / (stroke.start - stroke.travelStart));
                x = stroke.fromX + (stroke.x - stroke.fromX) * ease(travel);
                walking = travel < 1 && Math.abs(stroke.x - stroke.fromX) > 5;
                const fraction = clamp((elapsed - stroke.start) / stroke.duration);
                point = stroke.path.getPointAtLength(stroke.length * fraction);
                if (elapsed >= stroke.start && elapsed <= stroke.end && lastStroke !== current) {
                    lastStroke = current;
                    onStroke(stroke.duration / 1000);
                }
            }
        } else {
            const exit = clamp((elapsed - paintEnd - 800) / 2400);
            x = previousX + (720 - previousX) * exit;
            walking = exit > 0;
        }
        person.style.opacity = String(Math.min(clamp(elapsed / 250), clamp((duration - elapsed) / 350)));
        person.style.transform = `translateX(${x}px)`;
        const bob = walking && !reduced ? Math.sin(elapsed / 75) * 2 : 0;
        body.style.transform = `translateY(${bob}px)`;
        const step = walking ? Math.sin(elapsed / 110) * 15 : 0;
        rotate(legA, step); rotate(legB, -step);
        mist.style.opacity = '0';

        if (point && elapsed >= schedule[0].travelStart) {
            // Two-link arm aims the can at the current point on the actual SVG stroke.
            const dx = point.x - x, dy = point.y - 153 - bob;
            const aim = Math.atan2(dy, dx), distance = Math.hypot(dx, dy);
            const reach = Math.max(14, Math.min(27, distance * 0.55));
            const a = Math.hypot(18, 10), b = Math.hypot(9, 1);
            const shoulder = aim - Math.acos((a * a + reach * reach - b * b) / (2 * a * reach));
            const elbow = Math.acos((reach * reach - a * a - b * b) / (2 * a * b));
            const upperAngle = degrees(shoulder) + degrees(Math.atan2(10, 18));
            const elbowAngle = degrees(elbow) - degrees(Math.atan2(1, 9) + Math.atan2(10, 18));
            rotate(upper, upperAngle);
            rotate(forearm, elbowAngle);
            rotate(wrist, degrees(aim) + degrees(Math.atan2(16, 8)) - upperAngle - elbowAngle);
            const handX = x + Math.cos(aim) * reach, handY = 153 + bob + Math.sin(aim) * reach;
            const nozzleX = handX + Math.cos(aim) * Math.hypot(8, 16);
            const nozzleY = handY + Math.sin(aim) * Math.hypot(8, 16);
            const stroke = schedule[current];
            if (elapsed >= stroke.start && elapsed <= stroke.end) {
                const spreadX = -Math.sin(aim) * 5, spreadY = Math.cos(aim) * 5;
                mist.setAttribute('d', `M${nozzleX},${nozzleY} L${point.x + spreadX},${point.y + spreadY} L${point.x - spreadX},${point.y - spreadY}Z`);
                mist.style.opacity = '.35';
            }
        } else {
            rotate(upper, 75 + step * 0.5); rotate(forearm, 12); rotate(wrist, -10);
        }
        for (const stroke of schedule) {
            stroke.path.style.strokeDashoffset = String(1 - clamp((elapsed - stroke.start) / stroke.duration));
        }
        drips.style.opacity = String(clamp((elapsed - paintEnd) / 700));
        if (elapsed < duration) frame = window.requestAnimationFrame(draw);
        else {
            person.style.opacity = '0';
            done();
        }
    }
    frame = window.requestAnimationFrame(draw);
    return { finished, cancel() { window.cancelAnimationFrame(frame); done(); } };
}
