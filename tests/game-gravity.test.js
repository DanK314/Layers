import test from 'node:test';
import assert from 'node:assert/strict';
let rotations=[];
let deaths=0;
globalThis.Audio=class{constructor(src=''){this.src=src;}play(){if(this.src.includes('explosion'))deaths++;return Promise.resolve();}pause(){}};
globalThis.localStorage={getItem:()=>null};
globalThis.window={innerWidth:960,innerHeight:720,addEventListener(){},removeEventListener(){}};
const context=new Proxy({rotate:a=>rotations.push(a),globalAlpha:1,createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})}, {get:(o,k)=>o[k]??(()=>{})});
const canvas=()=>({getContext:()=>context});
globalThis.document={documentElement:{dataset:{}},createElement:canvas};
const {Game}=await import('../js/game.js');
const {MapParser}=await import('../js/map.js');
const step=(g,n=180)=>{for(let i=0;i<n;i++)g.update(1/60);};
function room(direction,color='W'){
    const object=Array.from({length:8},(_,y)=>Array.from({length:8},(_,x)=>x===0||x===7||y===0||y===7?'#':'.'));
    object[4][3]='@';object[5][3]='G';object[1][5]='$';
    const colors=object.map(row=>row.map(c=>c==='.'?'.':'W'));
    colors[5][3]=color;
    const dirs=object.map(row=>row.map(()=>'.'));dirs[5][3]=String(direction);
    return MapParser.parse({width:8,height:8,object:object.map(r=>r.join('')).join('\n'),color:colors.map(r=>r.join('')).join('\n'),direction:dirs});
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);

test('contact sends the player to each gravity-facing floor and jumping moves away from that floor',()=>{
    for(const direction of [0,2,4,6]){
        const g=new Game(canvas(),room(direction));
        try{
            step(g,420);
            const before=g.getOnlineState();
            if(direction===0)near(before.y,64);
            if(direction===2)near(before.x,416);
            if(direction===4)near(before.y,416);
            if(direction===6)near(before.x,64);
            g.jump();step(g,2);
            const after=g.getOnlineState();
            assert.ok(direction===0?after.y>before.y:direction===2?after.x<before.x:direction===4?after.y<before.y:after.x>before.x);
        }finally{g.stop();}
    }
});

test('right/left movement stays relative to the rotated view and gravity survives layer changes',()=>{
    for(const direction of [0,2,6]){
        const g=new Game(canvas(),room(direction));
        try{
            step(g,420);g.cycleLayer();step(g,60);
            const before=g.getOnlineState();
            const input=direction===6?'left':'right';
            g.setInput(input,true);step(g,12);g.setInput(input,false);
            const after=g.getOnlineState();
            assert.ok(direction===0?after.x<before.x:after.y<before.y, JSON.stringify({direction,before,after}));
            g.retry();
            near(g.getOnlineState().x,208);near(g.getOnlineState().y,272);
        }finally{g.stop();}
    }
});

test('camera snaps without interpolation and flashes briefly when player gravity changes',()=>{
    const g=new Game(canvas(),room(2));
    let flashes=0;
    context.fillRect=(x,y,w,h)=>{if(x===0&&y===0&&w===960&&h===720&&context.fillStyle==='#ffffff'&&context.globalAlpha===.3)flashes++;};
    try{
        let angle=0;
        for(let i=0;i<180&&angle===0;i++){g.update(1/60);rotations=[];g.draw(1/60,0);angle=rotations[0];}
        near(angle,Math.PI/2);
        assert.ok(flashes>0,'gravity change emits a fullscreen flash');
        for(let i=0;i<8;i++)g.update(1/60);
        flashes=0;rotations=[];g.draw(1/60,.5);
        near(rotations[0],Math.PI/2);
        assert.equal(flashes,0,'flash ends without fading or lingering');
        g.retry();rotations=[];g.draw(1/60,0);near(rotations[0],0);
    }finally{g.stop();context.fillRect=()=>{};}
});


test('gravity control teleports to the nearest wall in the triggering update',()=>{
    const g=new Game(canvas(),room(2));
    try{
        let last=g.getOnlineState();
        let teleported=false;
        for(let i=0;i<120;i++){
            g.update(1/60);
            const now=g.getOnlineState();
            if(now.x>last.x+100){near(now.x,416);teleported=true;break;}
            last=now;
        }
        assert.ok(teleported,'must snap to the wall instead of falling sideways over several frames');
    }finally{g.stop();}
});

test('gravity control with no surface ahead kills and respawns the player',()=>{
    deaths=0;
    const stage=room(2);
    stage.map[4][7]={};stage.map[5][7]={};
    const g=new Game(canvas(),stage);
    try{
        step(g,180);
        assert.ok(deaths>0,'an open direction must trigger the normal death/respawn path');
    }finally{g.stop();}
});
