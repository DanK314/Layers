import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { opticalTile } from '../js/laser.js';
import { directionalCell } from '../js/map-direction.js';

test('editor offers four gravity targets and paints the selected Direction',()=>{
    const source=readFileSync(new URL('../js/editor.js',import.meta.url),'utf8');
    const button=dataset=>({dataset,attrs:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(_,fn){this.click=fn;}});
    const directions=[...'abcdefgh'].map(laserDirection=>button({laserDirection}));
    const context=vm.createContext({opticalTile,directionalCell,
        opticalPicker:{querySelector:()=>({}),scrollIntoView(){}},
        opticalTitle:{},laserDirections:{classList:{toggle(){}},setAttribute(){}},mirrorAngles:{},
        laserDirectionButtons:directions,mirrorAngleButtons:[],airflowDirection:()=>null,airflowPicker:{},airflowButtons:[],objectButtons:[],OBJECTS:{},
        objectMap:[['.']],directionMap:[['.']],colorMap:[['.']],draw(){},mapChanged(){}
    });
    const selection=source.slice(source.indexOf('function selectObject('),source.indexOf('\nairflowButtons.forEach',source.indexOf('function selectObject(')));
    const handlers=source.slice(source.indexOf("laserDirectionButtons.forEach(button => button.addEventListener"),source.indexOf("mirrorAngleButtons.forEach(button => button.addEventListener"));
    const paintStart=source.indexOf('function paintCell(');
    const paint=source.slice(paintStart,source.indexOf('canvas.addEventListener(',paintStart));
    vm.runInContext(`let selectedObject,selectedPulseDirection='2',selectedNotDirection='2',selectedAirflowDirection='0',selectedLaserDirection='c',selectedMirrorDirection='k',selectedColor='W'; const selectedDeviceDirections={G:'4'};\n${selection}\n${handlers}\n${paint}\nselectObject('G');`,context);
    for(const [index,code] of [[0,'0'],[2,'2'],[4,'4'],[6,'6']]) {
        directions[index].click();
        vm.runInContext('paintCell(0,0);',context);
        assert.equal(context.objectMap[0][0],'G');
        assert.equal(context.directionMap[0][0],code);
        assert.equal(directions[index].attrs['aria-pressed'],'true');
    }
    for(const index of [1,3,5,7]) assert.equal(directions[index].hidden,true);
});
