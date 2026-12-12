export const LASER_CODES = 'abcdefgh';
export const MIRROR_CODES = 'ijklmnop';
export const DIRECTIONAL_OBJECTS = 'FLMPNVAQDSXHUG';

// Missing directions retain legacy encoded orientations. New tiles have fixed defaults.
export function directionalTile(code, value) {
    let type, fallback;
    if (code === 'F' || /^[0-7]$/.test(code)) { type = 'airflow'; fallback = code === 'F' ? 0 : Number(code); }
    else if (code === 'L' || LASER_CODES.includes(code) && code?.length === 1) { type = 'laser'; fallback = code === 'L' ? 2 : LASER_CODES.indexOf(code); }
    else if (code === 'M' || MIRROR_CODES.includes(code) && code?.length === 1) { type = 'mirror'; fallback = code === 'M' ? 2 : MIRROR_CODES.indexOf(code); }
    else if (code === 'G') { type = 'gravityController'; fallback = 4; }
    else if (code === 'U') { type = 'mirrorBox'; fallback = 2; }
    else if (code === 'H') { type = 'magnet'; fallback = 2; }
    else if (code === 'S') { type = 'prism'; fallback = 2; }
    else if (code === 'D') { type = 'delay'; fallback = 2; }
    else if (code === 'V') { type = 'lever'; fallback = 2; }
    else if (code === 'A') { type = 'and'; fallback = 2; }
    else if (code === 'X') { type = 'xor'; fallback = 2; }
    else if (code === 'Q') { type = 'or'; fallback = 2; }
    else if (code === 'N') { type = 'not'; fallback = 2; }
    else if (code === 'P') { type = 'pulse'; fallback = 2; }
    else return null;
    const direction = value === undefined || value === '.' ? fallback : Number(value);
    if (!Number.isInteger(direction) || direction < 0 || direction > 7) throw new Error('Direction must be 0–7 or ".".');
    if (type === 'gravityController') return { type, direction: direction & 6 }; // Accept legacy rotation bits, but discard them.
    return { type, direction: type === 'airflow' ? String(direction) : direction };
}

export function directionLayer(value, width, height, objects) {
    if (value === undefined) return undefined;
    const rows = typeof value === 'string' ? value.trim().split(/\r?\n/).map(row => row.trim()) : value;
    if (!Array.isArray(rows) || rows.length !== height) throw new Error('Direction layer height must match the map.');
    return rows.map((row, y) => {
        const cells = typeof row === 'string' ? [...row] : row;
        if (!Array.isArray(cells) || cells.length !== width) throw new Error('Direction layer width must match the map.');
        return cells.map((cell, x) => {
            if (cell === '.' || typeof cell === 'string' && /^[0-7]$/.test(cell)) return cell;
            if (Number.isInteger(cell) && cell >= 0 && cell <= 7) return String(cell);
            throw new Error('Direction must be 0–7 or ".".');
        });
    });
}

export function directionalCell(code, value) {
    const tile = directionalTile(code, value);
    if (!tile) return { object: code, direction: '.' };
    return { object: { airflow: 'F', laser: 'L', mirror: 'M', pulse: 'P', not: 'N', lever: 'V', and: 'A', or: 'Q', xor: 'X', delay: 'D', prism: 'S', magnet: 'H', mirrorBox: 'U', gravityController: 'G' }[tile.type], direction: String(tile.direction) };
}

export function normalizeDirectionalMap(map) {
    const directions = directionLayer(map.direction, map.width, map.height, map.object);
    const cells = map.object.map((row, y) => row.map((code, x) => directionalCell(code, directions?.[y][x])));
    return { ...map, color: map.color.map(row => [...row]),
        object: cells.map(row => row.map(cell => cell.object)),
        direction: cells.map(row => row.map(cell => cell.direction)) };
}
