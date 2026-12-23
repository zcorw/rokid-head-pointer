import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHeadPointer,createHitTest} from '../head-pointer.js';

const targets = [{id:0,x:240,y:176,radius:20},{id:'next',x:290,y:150,width:40,height:60}];
test('card redisplay releases once, rejects stale events and requires an explicit restart',()=>{
  const events=[];
  let starts=0, stops=0;
  // A host is allowed to reuse the same sensor object across subscriptions.
  const sensor={
    addEventListener(k,f){this[k]=f;},
    removeEventListener(k,f){assert.equal(this[k],f);delete this[k];},
    start(){starts++;},stop(){stops++;},
    send(timestamp){Object.assign(this,{x:0,y:0,timestamp});this.reading();}
  };
  const p=createHeadPointer({targets,autoClick:true,dwellMs:100,sensorFactory:()=>sensor,
    onReading:ms=>events.push(ms),onClick:()=>events.push('click')});
  assert.equal(p.startOnShow(),sensor);
  sensor.send(0);sensor.send(50);
  const late=sensor.reading,oldError=sensor.error;
  assert.equal(p.snapshot().progress,0.5);
  assert.equal(p.startOnShow(),null); // Some hosts show the card without a hide.
  assert.equal(p.snapshot().progress,0);
  assert.equal(p.snapshot().activeId,null);
  assert.equal(sensor.reading,undefined);
  assert.equal(sensor.error,undefined);
  p.stop();
  assert.equal(p.startOnShow(),null);
  assert.deepEqual([starts,stops],[1,1]);
  p.start();
  sensor.timestamp=100;
  late();oldError({message:'stale'});
  assert.deepEqual(events,[0,50]);
  sensor.send(120);sensor.send(170);sensor.send(220);
  assert.deepEqual(events,[0,50,120,170,'click',220]);
  p.destroy();p.destroy();
  assert.equal(p.startOnShow(),null);
  assert.deepEqual([starts,stops],[2,2]);
});
test('hide before first show and a failed start cannot arm background retries',()=>{
  let attempts=0;
  const options={sensorFactory(){attempts++;throw Error('offline');},onError(){}};
  const p=createHeadPointer(options);
  p.stop();
  assert.equal(p.startOnShow(),null);
  assert.equal(attempts,0);
  const q=createHeadPointer(options);
  q.startOnShow();q.startOnShow();
  assert.equal(attempts,1);
  q.start();
  assert.equal(attempts,2);
});
function feed(p,from,to,step=50) {
  for(let ms=from; ms<=to; ms+=step) p.sample(ms,0,0);
}
test('circle edge, rectangle half-open edges, first overlap wins and id 0 is valid',()=>{
  const hit=createHitTest([...targets,{id:'behind',x:240,y:176,radius:10}]);
  assert.equal(hit(260,176),0);
  assert.equal(hit(261,176),null);
  assert.equal(hit(290,150),'next');
  assert.equal(hit(330,150),null);
  assert.equal(hit(290,210),null);
});
test('manual default, enter/activate/deactivate/switch/leave and no automatic clicks',()=>{
  const events=[];
  const p=createHeadPointer({targets,
    onHoverChange:(id,prev)=>events.push(['hover',prev,id]),
    onActivate:id=>events.push(['activate',id]),
    onDeactivate:id=>events.push(['deactivate',id]),
    onClick:(id,e)=>events.push([e.source,id])});
  feed(p,0,5000);
  assert.equal(p.snapshot().progress,0);
  assert.equal(p.confirm(),0);
  p.sample(5100,0,-1);
  p.sample(5200,0,-1);
  assert.equal(p.confirm(),null);
  assert.deepEqual(events,[['hover',null,0],['activate',0],['manual',0],
    ['deactivate',0],['hover',0,'next'],['activate','next'],['deactivate','next'],['hover','next',null]]);
});
test('activation delay is independent of the configurable dwell duration',()=>{
  const events=[];
  const p=createHeadPointer({targets,autoClick:true,activationDelayMs:150,dwellMs:300,
    onActivate:id=>events.push(id),onClick:(id,e)=>events.push([id,e.source,e.elapsedMs])});
  feed(p,0,100);
  assert.equal(p.snapshot().hoverId,0);
  assert.equal(p.snapshot().activeId,null);
  feed(p,150,300);
  assert.deepEqual(events,[0]);
  assert.equal(p.snapshot().progress,0.5);
  feed(p,350,1500);
  assert.deepEqual(events,[0,[0,'dwell',300]]);
  p.sample(1600,0,-1);
  feed(p,1650,2050);
  assert.deepEqual(events.slice(2),['next',['next','dwell',300]]);
});
test('moving out during activation cancels it and timed clicks stay opt-in',()=>{
  const active=[];
  const p=createHeadPointer({targets,activationDelayMs:200,onActivate:id=>active.push(id)});
  p.sample(0,0,0);
  p.sample(100,0,-1);
  feed(p,150,250);
  assert.deepEqual(active,[]);
  feed(p,300,1500);
  assert.deepEqual(active,['next']);
});
test('switch auto-click on/off, change wait while pending, no click from stale time',()=>{
  const clicks=[];
  const p=createHeadPointer({targets,onClick:(id,e)=>clicks.push(e.elapsedMs)});
  feed(p,0,1100);
  p.configure({autoClick:true,dwellMs:400});
  feed(p,1150,1450);
  p.configure({autoClick:false});
  feed(p,1500,2000);
  p.configure({autoClick:true});
  feed(p,2050,2300);
  p.configure({dwellMs:200});
  feed(p,2350,2500);
  assert.deepEqual(clicks,[]);
  feed(p,2550,4000);
  assert.deepEqual(clicks,[200]);
});
test('custom hit test and swapping the current layout clear pending state',()=>{
  const events=[];
  const p=createHeadPointer({hitTest:x=>x<300?'menu':null,autoClick:true,dwellMs:200,
    onClick:id=>events.push(id)});
  feed(p,0,150);
  p.setTargets(targets);
  assert.equal(p.snapshot().activeId,null);
  feed(p,200,350);
  assert.deepEqual(events,[]);
  feed(p,400,500);
  assert.deepEqual(events,[0]);
});
test('custom dimensions, gain, dead zone, gap and recenter',()=>{
  const p=createHeadPointer({bounds:{left:10,top:20,width:100,height:60},gain:2});
  p.sample(0,9,9);
  p.sample(100,.015,-1);
  assert.deepEqual([p.snapshot().x,p.snapshot().y],[90,50]);
  p.sample(250,9,9);
  assert.equal(p.snapshot().x,90);
  p.sample(350,9,9);
  assert.deepEqual([p.snapshot().x,p.snapshot().y],[10,20]);
  p.center();
  assert.deepEqual([p.snapshot().x,p.snapshot().y],[60,50]);
});
test('manual click suppresses dwell, gap cancels timing, stop detaches listeners',()=>{
  let sensor, starts=0, stops=0;
  const clicks=[];
  const p=createHeadPointer({targets,autoClick:true,dwellMs:100,onClick:(id,e)=>clicks.push(e.source),
    sensorFactory:()=>sensor={
      start(){starts++},stop(){stops++},addEventListener(k,f){this[k]=f},
      removeEventListener(k,f){assert.equal(this[k],f);delete this[k]},
      send(timestamp){Object.assign(this,{timestamp,x:0,y:0});this.reading()}
    }});
  p.start();p.start();
  sensor.send(0);sensor.send(50);p.confirm();
  sensor.send(100);sensor.send(200);
  assert.deepEqual(clicks,['manual']);
  const late=sensor.reading;
  p.stop();p.stop();late();
  assert.equal(p.snapshot().hoverId,null);
  assert.equal(starts,1);assert.equal(stops,1);
  p.start();
  sensor.send(300);sensor.send(500);sensor.send(550);
  assert.equal(clicks.length,1);
  sensor.send(600);
  assert.deepEqual(clicks,['manual','dwell']);
  p.stop();
});
test('config errors are explicit and preserve valid settings',()=>{
  const p=createHeadPointer({targets});
  for(const bad of [{dwellMs:0},{activationDelayMs:-1},{autoClick:'false'},{gain:NaN},{delay:1}]){
    assert.throws(()=>p.configure(bad));
  }
  assert.equal(p.snapshot().gain,1);
  assert.throws(()=>createHeadPointer({targets,hitTest:()=>1}));
  assert.throws(()=>createHitTest([...targets,targets[0]]));
});
test('two controllers never share dwell clocks or callbacks',()=>{
  const events=[];
  const a=createHeadPointer({targets,autoClick:true,dwellMs:100,onClick:id=>events.push(id)});
  const b=createHeadPointer({targets});
  feed(a,0,50);
  feed(b,0,300);
  assert.deepEqual(events,[]);
  a.sample(100,0,0);
  assert.deepEqual(events,[0]);
});
