import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHeadPointer} from '../head-pointer.js';

const modes = {
  A:{gain:0.6,walkingMode:true,adaptiveDamping:false},
  B:{gain:1,walkingMode:false,adaptiveDamping:true},
  C:{gain:1,walkingMode:true,adaptiveDamping:true}
};
const center={id:0,x:240,y:176,radius:26};

test('startup presets reproduce the three nine-point profiles sample by sample',()=>{
  for(const [mode,settings] of Object.entries(modes)){
    const opts={autoClick:true,targets:[center]};
    const p=createHeadPointer({...opts,mode});
    const reference=createHeadPointer({...opts,...settings});
    for(let n=0;n<=220;n++){
      const pitch=0.42*Math.cos(n*Math.PI/25);
      const yaw=n>180 ? 1.6 : 0;
      p.sample(n*10,pitch,yaw);
      reference.sample(n*10,pitch,yaw);
      assert.equal(p.snapshot().mode,mode);
      assert.deepEqual(p.snapshot(),reference.snapshot());
    }
    p.destroy();
    reference.destroy();
  }
});

test('cycle, direct and configure changes report the right mode even at identical positions and gains',()=>{
  const frames=[];
  const p=createHeadPointer({onFrame:s=>frames.push(s.mode)});
  assert.equal(p.snapshot().mode,null);
  assert.equal(p.snapshot().gain,1);
  assert.equal(p.snapshot().motionState,'fixed');
  assert.equal(p.cycleMode(),'A');
  assert.equal(p.cycleMode(),'B');
  assert.equal(p.cycleMode(),'C');
  assert.equal(p.cycleMode(),'A');
  p.configure({mode:'C'});
  assert.equal(p.setMode('B'),'B');
  assert.deepEqual(frames,['A','B','C','A','C','B']);
  p.configure({gain:0.75});
  assert.equal(p.snapshot().mode,null);
  assert.equal(p.cycleMode(),'A');
  p.configure({mode:'A',adaptiveDamping:true,gain:1});
  assert.equal(p.snapshot().mode,'C');
  p.destroy();
});

test('invalid modes fail atomically, including prototype keys',()=>{
  const p=createHeadPointer({mode:'B',targets:[center],autoClick:true});
  p.sample(0,0,0); p.sample(100,0,0);
  const before=p.snapshot();
  for(const mode of [undefined,null,'D','toString','__proto__',[],1]){
    assert.throws(()=>createHeadPointer({mode}),TypeError);
    assert.throws(()=>p.setMode(mode),TypeError);
    assert.deepEqual(p.snapshot(),before);
  }
  assert.throws(()=>p.configure({mode:'C',dwellMs:-1}),RangeError);
  assert.deepEqual(p.snapshot(),before);
  p.destroy();
});

test('switching in place keeps an active sensor, dynamic targets and custom timing with no double click',()=>{
  let starts=0, stops=0;
  const gyro={
    start(){starts++}, stop(){stops++},
    addEventListener(k,fn){this[k]=fn},removeEventListener(k){delete this[k]},
    send(timestamp,y=0){Object.assign(this,{timestamp,x:0,y});this.reading()}
  };
  const clicks=[];
  const p=createHeadPointer({mode:'A',sensorFactory:()=>gyro,autoClick:true,dwellMs:250,
    damping:{minGain:0.2,engageMs:50}});
  const off=p.addTarget({id:1,x:270,y:176,radius:20,onClick:(id,e)=>clicks.push([id,e.elapsedMs])});
  p.start();
  gyro.send(0);gyro.send(50,-1.4);gyro.send(150);gyro.send(250);
  const s=p.snapshot();
  assert.equal(s.progress,0.8);
  p.setMode('A');
  assert.deepEqual(p.snapshot(),s);
  p.setMode('C');
  assert.equal(p.snapshot().x,s.x);
  assert.equal(p.snapshot().activeId,1);
  assert.equal(p.snapshot().progress,0);
  gyro.send(300);gyro.send(400);gyro.send(500);
  assert.equal(p.snapshot().effectiveGain,0.2);
  assert.deepEqual(clicks,[]);
  gyro.send(550);
  p.setMode('B');
  for(let i=600;i<=1000;i+=50) gyro.send(i);
  assert.deepEqual(clicks,[[1,250]]);
  assert.equal(off(),true);
  assert.equal(p.snapshot().hoverId,null);
  assert.deepEqual([starts,stops],[1,0]);
  p.stop();
  p.cycleMode();
  assert.deepEqual([starts,stops],[1,1]);
  p.destroy();
});

test('switching out of walking grace clears the retained target and never enables auto-click',()=>{
  const clicks=[];
  const p=createHeadPointer({mode:'A',targets:[center],dwellMs:100,onClick:id=>clicks.push(id)});
  p.sample(0,0,0);
  p.sample(100,0,-0.72);
  assert.equal(p.snapshot().dwellPaused,true);
  p.setMode('B');
  assert.equal(p.snapshot().hoverId,null);
  assert.equal(p.confirm(),null);
  p.center();
  for(let t=200;t<=1000;t+=50) p.sample(t,0,0);
  assert.deepEqual(clicks,[]);
  assert.equal(p.confirm(),0);
  p.destroy();
});
