import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxCollider, createCollisionWorld } from '../js/engine.js';
import { GravityControllers, gravityFrame, toGravityRect, fromGravityRect, fromGravityVector, isGravitySupport, teleportToGravitySurface } from '../js/gravity.js';
import { IronBox, IronBoxes, ZeroGravityBox } from '../js/iron-box.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';
import { normalizeDirectionalMap } from '../js/map-direction.js';
import { PulseBlocks } from '../js/pulse-block.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const rgb={R:true,G:false,B:false};

test('cardinal gravity transforms preserve rectangles, velocity, previous positions and collision faces',()=>{
    const rect={x:13,y:27,w:32,h:64,vx:80,vy:-210,previousX:10,previousY:30,faces:{left:true,right:false,top:true,bottom:false}};
    for(const direction of [0,2,4,6]) assert.deepEqual(fromGravityRect(toGravityRect(rect,direction),direction),rect);
});

test('all four gravity directions land and slide on the matching floor without wall-seam snags',()=>{
    for(const direction of [0,2,4,6]){
        const world=createCollisionWorld([0,1,2,3].map(x=>fromGravityRect({x:x*64,y:192,w:64,h:64},direction)));
        const p=new BoxCollider(0,0,32,32);
        Object.assign(p,fromGravityRect({x:80,y:80,w:32,h:32,vx:0,vy:0,previousX:80,previousY:80},direction));
        p.setGravityDirection(direction);
        let landed=false;
        for(let i=0;i<120;i++){p.update(1/60);const contacts=p.resolveCollisions(world);landed = landed || contacts.includes('top');}
        assert.ok(landed);
        near(toGravityRect(p,direction).y,160);
        assert.ok(world.some(b=>isGravitySupport(p,b)));
        for(let i=0;i<12;i++){
            const v=fromGravityVector(120,0,direction);p.vx=v.x;p.vy=v.y;
            p.update(1/60);p.resolveCollisions(world);
            near(toGravityRect(p,direction).y,160);
        }
    }
});

test('gravity controller changes only touching active objects and remembers direction after leaving',()=>{
    const controls=new GravityControllers([[{...rgb,type:'gravityController',direction:2}]]);
    const box=new IronBox(64,0,rgb);
    box.x=64;box.y=16;
    assert.equal(controls.apply(box,'R'),false,'grazing the tile edge must not activate gravity');
    box.x=52;
    assert.equal(controls.apply(box,'G'),false);assert.equal(box.gravityDirection,4);
    assert.equal(controls.apply(box,'R'),true);assert.equal(box.gravityDirection,2);
    box.x=200;controls.apply(box,'R');assert.equal(box.gravityDirection,2);
    const world=new IronBoxes([[{...rgb,type:'ironBox'}]]);world.boxes[0].setGravityDirection(0);world.reset();assert.equal(world.boxes[0].gravityDirection,4);
    const floating=new ZeroGravityBox(52,0,rgb);controls.apply(floating,'R');floating.update(1/60);near(floating.vx,0);near(floating.vy,0);
});

test('pushing and head lifting work relative to rotated player gravity',()=>{
    for(const direction of [0,2,6]){
        const world=new IronBoxes([[{...rgb,type:'ironBox'}]]),box=world.boxes[0];
        Object.assign(box,fromGravityRect({x:64,y:80,w:57.6,h:57.6,vx:0,vy:0,previousX:64,previousY:80},direction));
        const p={...fromGravityRect({x:40,y:88,w:32,h:32,vx:120,vy:0},direction),gravityDirection:direction};
        const previous=fromGravityRect({x:32,y:88,w:32,h:32},direction);
        assert.equal(world.push(p,previous.x,'R',[],previous.y),true);
        near(toGravityRect(box,direction).x,72);
        Object.assign(box,fromGravityRect({x:64,y:80,w:57.6,h:57.6,vx:0,vy:0},direction));
        Object.assign(p,fromGravityRect({x:70,y:130,w:32,h:32,vx:0,vy:-780},direction));
        const before=fromGravityRect({x:70,y:137.6,w:32,h:32},direction);
        assert.equal(world.lift(p,before.y,'R',[],1/60,before.x).size,1);
        assert.ok(toGravityRect(box,direction).y<80);
    }
});

test('pulse blocks can be landed on in sideways and inverted gravity',()=>{
    for(const direction of [0,2,6]){
        const map=Array.from({length:6},()=>Array.from({length:6},()=>({})));
        map[2][2]={...rgb,type:'pulse',direction:2};
        const controls=new PulseBlocks(map);
        const local=toGravityRect({x:128,y:128,w:64,h:64},direction);
        const player={...fromGravityRect({x:local.x+16,y:local.y-32,w:32,h:32},direction),gravityDirection:direction,isGrounded:true};
        const previous=fromGravityRect({x:local.x+16,y:local.y-40,w:32,h:32},direction);
        controls.update(player,'R',0,previous);assert.equal(controls.isEnabled(2,2),true);
    }
});

test('gravity controller directions normalize legacy rotation bits to four cardinal targets',()=>{
    for(let encoded=0;encoded<8;encoded++){
        const map={width:1,height:1,color:[['R']],object:[['G']],direction:[[String(encoded)]]};
        const tile=MapParser.parse({...map,color:'R',object:'G'}).map[0][0];
        assert.equal(tile.direction,encoded&6);
        assert.equal(tile.rotation,undefined);
        const normalized=normalizeDirectionalMap(map);
        validateDraft({...normalized,version:1});
        assert.equal(normalized.direction[0][0],String(encoded&6));
    }
    assert.throws(()=>MapParser.parse({width:1,height:1,color:'R',object:'G',direction:'8'}));
});


test('gravity snaps instantly without changing velocity or gravity acceleration strength',()=>{
    const body=new BoxCollider(0,0,32,32);
    body.setting.friction=false;
    body.vx=120;body.vy=-90;
    body.setGravityDirection(2);
    near(body.gravityAngle,Math.PI/2);
    near(body.vx,120);near(body.vy,-90);
    body.update(1/60);
    near(body.vx,160);near(body.vy,-90);
    body.setGravityDirection(0);
    near(body.vx,160);near(body.vy,-90);
    body.update(1/60);
    near(body.vx,160);near(body.vy,-130);
    body.resetGravity();near(body.gravityAngle,0);assert.equal(body.gravityDirection,4);
});

test('all four cardinal targets snap immediately and retain momentum',()=>{
    for(const from of [0,2,4,6])for(const to of [0,2,4,6]){
        const body=new BoxCollider(0,0,32,32);
        body.setGravityDirection(from);
        body.vx=317;body.vy=-123;
        body.setGravityDirection(to);
        near(body.gravityAngle,gravityFrame(to).angle);
        near(body.vx,317);near(body.vy,-123);
    }
});

test('legacy counterclockwise controller data still applies the same target direction',()=>{
    const map=MapParser.parse({width:1,height:1,color:'R',object:'G',direction:'3'}).map;
    const controls=new GravityControllers(map),box=new IronBox(64,0,rgb);box.x=52;box.vx=70;box.vy=40;
    assert.equal(controls.apply(box,'R'),true);
    near(box.gravityAngle,Math.PI/2);
    near(box.vx,70);near(box.vy,40);
});


test('gravity teleport chooses the nearest intersecting surface in all four directions and preserves velocity',()=>{
    for(const direction of [0,2,4,6]){
        const body=new BoxCollider(0,0,32,32);
        Object.assign(body,fromGravityRect({x:80,y:80,w:32,h:32,vx:317,vy:-123},direction));
        body.setGravityDirection(direction);
        const before=[body.vx,body.vy];
        const walls=[{x:64,y:320,w:64,h:64},{x:64,y:192,w:64,h:64},{x:200,y:128,w:64,h:64}]
            .map(wall=>fromGravityRect(wall,direction));
        const hit=teleportToGravitySurface(body,walls);
        near(hit.distance,80);near(toGravityRect(body,direction).y,160);
        assert.deepEqual([body.vx,body.vy],before);
    }
});

test('gravity teleport reports an open direction without moving the body',()=>{
    const body=new BoxCollider(80,80,32,32);body.setGravityDirection(2);
    assert.equal(teleportToGravitySurface(body,[{x:128,y:200,w:64,h:64}]),null);
    near(body.x,80);near(body.y,80);
});
