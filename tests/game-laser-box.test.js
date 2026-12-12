import test from 'node:test';
import assert from 'node:assert/strict';
let explosions=0;
globalThis.Audio=class { constructor(src){this.src=src;} play(){if(this.src.includes('explosion')) explosions++;return Promise.resolve();} pause(){} };
globalThis.localStorage={getItem:()=>null};
globalThis.window={innerWidth:960,innerHeight:720,addEventListener(){},removeEventListener(){}};
const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>{})});
const canvas=()=>({getContext:()=>ctx});
globalThis.document={documentElement:{dataset:{}},createElement:canvas};
const {Game}=await import('../js/game.js');
const {MapParser}=await import('../js/map.js');
const step=(game,n=120)=>{for(let i=0;i<n;i++)game.update(1/60);};
const make=(color,object)=>new Game(canvas(),MapParser.parse({width:8,height:4,color,object}));

test('touching either side of a laser box kills in actual gameplay; inactive boxes are passable',()=>{
    for(const inactive of [false,true]) for(const direction of ['left','right']) {
        explosions=0;
        const row=direction==='right'?'.@.B....':'...B.@..';
        const game=make('........\n........\n...R....\nWWWWWWWW',`........\n........\n${row}\n########`);
        try {
            step(game);
            if(inactive)game.cycleLayer();
            game.setInput(direction,true);step(game,90);
            if(inactive){assert.equal(explosions,0);assert.ok(direction==='right'?game.getOnlineState().x>256:game.getOnlineState().x<160);}
            else assert.ok(explosions>0,'solid collision must not make the laser skin harmless');
        }finally{game.stop();}
    }
});

test('landing on a laser box kills instead of granting a safe floor',()=>{
    explosions=0;
    const game=make('........\n........\n...R....\nWWWWWWWW','...@....\n........\n...B....\n########');
    try{step(game,180);assert.ok(explosions>0);}finally{game.stop();}
});

test('a magnetically driven laser box kills a stationary player when it reaches them',()=>{
    explosions=0;
    const game=make('........\n........\nR.R.....\nWWWWWWWW','........\n........\nH.B..@..\n########');
    try{step(game,240);assert.ok(explosions>0);}finally{game.stop();}
});
