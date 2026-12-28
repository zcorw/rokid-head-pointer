import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHeadPointer} from '../head-pointer.js';

const bounds={left:10,top:44,width:460,height:252};
const circle={id:0,x:240,y:170,radius:26};
function trace(hz,walkingMode) {
  const clicks=[],offsets=[];
  let ms=0,previous=0;
  const p=createHeadPointer({bounds,targets:[circle],autoClick:true,walkingMode,
    onClick:(id,e)=>clicks.push({id,ms,...e})});
  for(let i=0;i<=4*hz;i++){
    ms=i*1000/hz;
    // Exact angular increment for a 2 Hz, +/-34 px vertical displacement.
    const dy=34*Math.sin(4*Math.PI*i/hz);
    p.sample(ms,(previous-dy)*hz/504,0);
    previous=dy;
    offsets.push(p.snapshot().y-170);
  }
  p.destroy();
  return {clicks,span:Math.max(...offsets)-Math.min(...offsets)};
}

test('four seconds of vertical bob: one valid dwell at different sensor rates',()=>{
  for(const hz of [50,60,100,120]){
    const normal=trace(hz,false),walk=trace(hz,true);
    assert.equal(normal.clicks.length,0);
    assert.ok(walk.span < normal.span*0.8);
    assert.equal(walk.clicks.length,1);
    const [click]=walk.clicks;
    assert.equal(click.id,0);
    assert.ok(click.ms>1000 && click.ms<2100);
    assert.ok(click.elapsedMs>=1000 && click.elapsedMs<1030);
    assert.ok(Math.abs(click.y-circle.y)<=26);
    console.log('Walking trace',hz,'Hz, span',normal.span,'->',walk.span,'px, click',Math.round(click.ms),'ms');
  }
});

function setup(t,opts={}) {
  const clicks=[];
  const p=createHeadPointer({bounds,walkingMode:true,verticalSmoothingMs:0,autoClick:true,
    dwellMs:200,targets:[circle],onClick:id=>clicks.push(id),...opts});
  t.after(()=>p.destroy());
  let last=0,dy=0;
  function at(t,next=dy) {
    const pitch=t===last ? 0 : (dy-next)*1000/((t-last)*504);
    p.sample(t,pitch,0);
    last=t;dy=next;
    return p.snapshot();
  }
  at(0);
  return {p,at,clicks};
}

test('a short excursion pauses both automatic and manual clicks without losing progress',t=>{
  const {p,at,clicks}=setup(t);
  at(100);at(150);
  assert.equal(at(170,31).dwellPaused,true);
  assert.equal(p.confirm(),null);
  assert.equal(at(220).progress,0.75);
  assert.equal(at(260,0).progress,0.75);
  at(309);
  assert.deepEqual(clicks,[]);
  at(310);at(350,30);at(390,0);at(480);at(560);at(620);
  assert.deepEqual(clicks,[0]);
});

test('exceeding the time or distance limit and crossing another target clear the old visit',t=>{
  for(const kind of ['long','far','other','gap']){
    const other={id:'other',x:220,y:200,width:40,height:10};
    const {at,clicks}=setup(t,{targets:kind==='other'?[circle,other]:[circle]});
    at(100);at(150);
    const s=at(180,kind==='far'?39:31);
    if(kind==='other') assert.equal(s.activeId,'other');
    if(kind==='far') assert.equal(s.activeId,null);
    if(kind==='long') at(250);
    const reset=at(kind==='long'?301:kind==='gap'?285:200,0);
    assert.equal(reset.progress,0,kind);
    assert.deepEqual(clicks,[],kind);
  }
});

test('filter lag cannot click a departed target, fast pitch and yaw remain responsive',t=>{
  const {p,at,clicks}=setup(t,{verticalSmoothingMs:90});
  at(100);at(190);
  const s=at(200,31);
  assert.ok(s.y<196);
  assert.equal(s.dwellPaused,true);
  assert.equal(p.confirm(),null);
  assert.equal(at(230,80).y,250);
  p.sample(330,0,-1);
  assert.equal(p.snapshot().x,309);
  assert.deepEqual(clicks,[]);
});

test('selector exit survives measurement but removal or layout changes cancel it',t=>{
  for(const remove of [true,false]){
    let box={x:220,y:150,width:40,height:40};
    const node={};
    const root={querySelector:()=>node};
    const {p,at,clicks}=setup(t,{root,targets:[]});
    const dispose=p.addTarget('#key',{measure:()=>box});
    at(10);at(110);
    assert.equal(at(150,23).dwellPaused,true);
    p.refreshTargets();
    assert.equal(p.snapshot().progress,0.5);
    if(remove) dispose();
    else {box={...box,y:120};p.refreshTargets();}
    assert.equal(p.snapshot().activeId,null);
    assert.equal(p.snapshot().dwellPaused,false);
    assert.deepEqual(clicks,[]);
  }
});

test('custom hit test and separate movement clock respect pause, stop and mode changes',t=>{
  const {p,clicks}=setup(t,{targets:undefined,hitTest:(x,y)=>y<=170?'key':null});
  p.tick(100);
  p.move(10,-1,0);
  assert.equal(p.tick(130),null);
  assert.equal(p.snapshot().dwellPaused,true);
  p.move(20,1,0);
  p.tick(180);
  assert.equal(p.snapshot().progress,0.5);
  p.configure({walkingMode:false});
  assert.equal(p.snapshot().progress,0);
  p.tick(200);p.stop();
  assert.equal(p.snapshot().activeId,null);
  assert.equal(p.snapshot().progress,0);
  assert.deepEqual(clicks,[]);
});

test('walking settings validate and disabled mode keeps strict exits',t=>{
  const {p,at}=setup(t,{walkingMode:false});
  for(const patch of [{walkingMode:1},{verticalSmoothingMs:-1},{dwellMarginPx:NaN},{dwellGraceMs:Infinity}])
    assert.throws(()=>p.configure(patch));
  at(100);
  assert.equal(at(110,27).activeId,null);
  assert.equal(at(120,0).progress,0);
});
