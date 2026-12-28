import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHeadPointer} from '../head-pointer.js';

function setup(t,opts={}) {
  const p=createHeadPointer({
    bounds:{left:10,top:44,width:460,height:252},
    targets:[{id:0,x:240,y:170,radius:26}],adaptiveDamping:true,...opts
  });
  t.after(()=>p.destroy());
  p.sample(0,0,0);
  return p;
}

test('damping is opt-in, settings merge atomically and gain stays a base multiplier',t=>{
  const p=setup(t,{gain:0.6,adaptiveDamping:false});
  assert.equal(p.snapshot().motionState,'fixed');
  assert.equal(p.snapshot().effectiveGain,0.6);
  for (const bad of [null,[],{engageMs:0},{releaseMs:Infinity},{analysisWindowMs:-1},
    {minGain:0.5},{maxGain:0.2},{aimGain:NaN},{unknown:true}]) {
    assert.throws(()=>p.configure({adaptiveDamping:true,damping:bad}));
  }
  assert.throws(()=>p.configure({adaptiveDamping:1}));
  assert.equal(p.snapshot().motionState,'fixed');
  p.configure({adaptiveDamping:true,damping:{minGain:0.2}});
  p.configure({damping:{engageMs:100}});
  for(let i=1;i<=100;i++) p.sample(i*10,0,0);
  assert.equal(p.snapshot().gain,0.6);
  assert.equal(p.snapshot().effectiveGain,0.12);
});

test('stationary frames update even with auto-click disabled and unchanged coordinates',t=>{
  const frames=[];
  const p=setup(t,{onFrame:s=>frames.push(s)});
  for(let i=1;i<=100;i++) p.sample(i*10,0,0);
  assert.ok(frames.some(s=>s.motionState==='aiming'));
  assert.equal(p.snapshot().motionState,'steady');
  assert.equal(frames.at(-1).effectiveGain,0.1);
  assert.ok(frames.every(s=>s.x===240 && s.y===170 && s.progress===0));
});

test('deceleration before contact slows travel without creating a target',t=>{
  const p=setup(t,{targets:[]});
  for(let i=1;i<=30;i++) p.sample(i*10,0,i<=20 ? 0.6 : 0.08);
  assert.equal(p.snapshot().motionState,'slowing');
  assert.ok(p.snapshot().effectiveGain<1);
  assert.equal(p.snapshot().hoverId,null);
});

test('raw fast turns and slow sustained turns both release a steady target',t=>{
  for (const rate of [1.8,0.09]) {
    const p=setup(t);
    for(let i=1;i<=100;i++) p.sample(i*10,0,0);
    for(let i=1;i<=100;i++){
      p.sample(1000+i*10,0.35*Math.cos(i*Math.PI/25),rate);
      if (i===(rate>1?5:36)) assert.ok(p.snapshot().effectiveGain>0.94);
    }
    assert.equal(p.snapshot().hoverId,null);
    assert.ok(p.snapshot().x<214);
  }
});

test('combined mode and damping alone each handle a centered 2 Hz replay across sensor rates',t=>{
  for(const hz of [50,60,100,120]) for(const walkingMode of [false,true]) {
    const clicks=[];
    const p=setup(t,{walkingMode,autoClick:true,onClick:(id,e)=>clicks.push([id,e.elapsedMs])});
    let last=0;
    const positions=[];
    for(let n=1;n<=4*hz;n++){
      const dy=34*Math.sin(4*Math.PI*n/hz);
      p.sample(1000*n/hz,(last-dy)*hz/504,0);
      last=dy;
      if(n>2*hz) positions.push(p.snapshot().y);
    }
    assert.deepEqual(clicks,[[0,1000]]);
    assert.ok(Math.max(...positions)-Math.min(...positions)<=8);
  }
});

test('a slowing half-cycle around 300 ms does not repeatedly release and re-click',t=>{
  for(const walkingMode of [false,true]) for(const phase of [0,0.75*Math.PI]){
    const hits=[];
    const p=setup(t,{walkingMode,autoClick:true,onClick:id=>hits.push(id)});
    let last=34*Math.sin(phase);
    for(let n=1;n<=400;n++){
      const dy=34*Math.sin(2*Math.PI*1.6*n/100+phase);
      p.sample(n*10,(last-dy)*100/504,0);
      last=dy;
    }
    assert.deepEqual(hits,[0]);
  }
});

test('recentering, gaps, mode changes and stop discard stale motion and dwell',t=>{
  for (const op of ['center','stop','gap','disable','leave']){
    const p=setup(t,{autoClick:true});
    for(let i=1;i<=80;i++) p.sample(i*10,0,0);
    assert.ok(p.snapshot().progress>0);
    if (op==='gap') p.sample(1200,1,1);
    else if (op==='disable') p.configure({adaptiveDamping:false});
    else p[op]();
    assert.equal(p.snapshot().progress,0);
    assert.equal(p.snapshot().effectiveGain,1);
  }
});
