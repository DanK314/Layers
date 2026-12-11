import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../server/map-worker.js';
import dashboardWorker from '../server/layers-map-worker.js';
import { MAP_OBJECT_CODES } from '../js/map-symbols.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';

test('every editor tool has a supported map symbol', () => {
    const html = readFileSync(new URL('../editor.html', import.meta.url), 'utf8');
    const aliases = { airflow: 'F', laser: 'L', mirror: 'M' };
    for (const [, tool] of html.matchAll(/data-object="([^"]+)"/g)) {
        assert.ok(MAP_OBJECT_CODES.includes(aliases[tool] || tool), `Register new editor object ${tool} in map-symbols.js`);
    }
});

for (const [name, api] of [['source', worker], ['dashboard bundle', dashboardWorker]]) {
    test(`${name} uploads and downloads every supported object, including iron boxes`, async t => {
        const db = new DatabaseSync(':memory:');
        t.after(() => db.close());
        db.exec('CREATE TABLE maps (id INTEGER PRIMARY KEY, title TEXT, data TEXT, created_at INTEGER, request_token TEXT); CREATE TABLE upload_limits (ip_hash TEXT PRIMARY KEY, last_upload INTEGER, attempt_token TEXT);');
        const env = { IP_HASH_SECRET: 'test-only-secret', DB: { prepare(sql) { return { bind(...values) {
            const statement = db.prepare(sql);
            return { run: async () => ({ meta: statement.run(...values) }), first: async () => statement.get(...values) ?? null };
        } }; } } };
        let index = 0;
        for (const code of MAP_OBJECT_CODES.replace(/[@$]/g, '')) {
            const mapData = { width: 3, height: 1, color: [['W', code === '.' ? '.' : 'C', 'W']], object: [['@', code, '$']], direction: [['.', '.', '.']] };
            validateDraft({ ...mapData, version: 1 });
            MapParser.parse({ ...mapData, color: mapData.color[0].join(''), object: mapData.object[0].join('') });
            const response = await api.fetch(new Request('https://maps.example/api/maps', {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `192.0.2.${++index}` },
                body: JSON.stringify({ title: `Object ${code}`, mapData })
            }), env);
            assert.equal(response.status, 201, `${code}: ${JSON.stringify(await response.clone().json())}`);
            const { mapId } = await response.json();
            const downloaded = await api.fetch(new Request(`https://maps.example/api/maps/${mapId}`), env);
            assert.equal(downloaded.status, 200);
            assert.deepEqual((await downloaded.json()).mapData, mapData);
        }
        const invalid = await api.fetch(new Request('https://maps.example/api/maps', { method: 'POST', body: JSON.stringify({ title: 'Invalid', mapData: {
            width: 3, height: 1, color: [['W', 'W', 'W']], object: [['@', 'z', '$']]
        } }) }), env);
        assert.equal(invalid.status, 400, 'unsupported symbols must still be rejected');
    });
}
