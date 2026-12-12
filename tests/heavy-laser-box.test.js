import test from 'node:test';
import assert from 'node:assert/strict';
import { IronBox, IronBoxes, MirrorBox, LaserBox, laserBoxHitsPlayer } from '../js/iron-box.js';
import { applyMagnetForce } from '../js/magnet.js';
import { MapParser } from '../js/map.js';
import { opticsMap, traceLasers } from '../js/laser.js';
import { validateDraft } from '../js/editor-autosave.js';
const rgb = { R: true, G: false, B: false };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);

test('heavy mirror and shield boxes fill one tile and move half as far when pushed', () => {
    for (const type of ['ironBox', 'mirrorBox', 'diamagneticBox']) {
        const world = new IronBoxes([[{...rgb, type}]]), box = world.boxes[0];
        const start = box.x;
        if (type !== 'ironBox') assert.deepEqual([box.x, box.y, box.w, box.h], [0, 0, 64, 64]);
        const player = { x: start - 24, y: 16, w: 32, h: 32 };
        assert.equal(world.push(player, start - 32, 'R', []), true);
        near(box.x - start, type === 'ironBox' ? 8 : 4);
    }
});

test('heavy mirror and laser boxes have half iron-box magnetic acceleration and speed cap', () => {
    for (const Box of [MirrorBox, LaserBox]) for (const powered of [false, true]) {
        const box = new Box(192, 0, rgb), iron = new IronBox(192, 0, rgb);
        const magnet = {...rgb, x: 0, y: 0, direction: 2};
        applyMagnetForce(magnet, box, 'R', 1/60, powered);
        applyMagnetForce(magnet, iron, 'R', 1/60, powered);
        near(Math.abs(box.vx), 100); near(Math.abs(iron.vx), 200);
        for (let i=0; i<60; i++) applyMagnetForce(magnet, box, 'R', 1/60, powered);
        near(Math.abs(box.vx), 450);
    }
});

test('laser skin kills on every face, overlap and swept contact, but ignores a near miss', () => {
    const box = new LaserBox(64, 64, rgb);
    for (const [x,y] of [[32,80],[128,80],[80,32],[80,128],[80,80],[32,32]]) {
        assert.equal(laserBoxHitsPlayer(box, {x,y,w:32,h:32}), true, `${x}/${y}`);
    }
    assert.equal(laserBoxHitsPlayer(box, {x:31.9,y:80,w:32,h:32}), false);
    assert.equal(laserBoxHitsPlayer(box, {x:160,y:80,w:32,h:32}, {x:0,y:80}), true);
    assert.equal(laserBoxHitsPlayer(box, {x:160,y:0,w:32,h:32}, {x:0,y:0}), false);
    box.previousX=0; box.x=192;
    assert.equal(laserBoxHitsPlayer(box, {x:96,y:80,w:32,h:32}, {x:96,y:80}), true, 'a moving box cannot tunnel through a stationary player');
});

test('laser boxes are lethal only while alive and active; touching cannot push or lift them', () => {
    const world = new IronBoxes([[{...rgb,type:'laserBox'}]]), box = world.boxes[0];
    const player = {x:-32,y:16,w:32,h:32,vy:-780};
    assert.equal(world.touchesLaserBox(player,'R'),true);
    assert.equal(world.touchesLaserBox(player,'G'),false);
    player.x=-24;
    assert.equal(world.push(player,-32,'R',[]),false);
    Object.assign(player,{x:16,y:56});
    assert.equal(world.lift(player,64,'R',[],1/60).size,0);
    box.alive=false;
    assert.equal(world.touchesLaserBox(player,'R'),false);
    world.reset(); assert.equal(box.alive,true);
});

test('laser box symbol survives parsing and drafts and blocks laser paths at full tile edges', () => {
    const map={version:1,width:4,height:1,color:[['W','.','R','.']],object:[['L','.','B','.']]};
    validateDraft(map);
    const parsed=MapParser.parse({...map,color:'W.R.',object:'L.B.'});
    assert.equal(parsed.map[0][2].type,'laserBox');
    for (const tiles of [parsed.map,opticsMap(map)]) {
        near(traceLasers(tiles,'R')[0].segments.at(-1).x2,2);
        near(traceLasers(tiles,'G')[0].segments.at(-1).x2,4);
    }
});
