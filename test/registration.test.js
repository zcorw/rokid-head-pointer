import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createHeadPointer} from '../head-pointer.js';

function fixture(options={}) {
  const nodes = new Map();
  const root = {querySelector:name=>nodes.get(name) || null};
  const p = createHeadPointer({root,autoClick:true,dwellMs:200,...options});
  function insert(name,left=210) {
    const node = new EventTarget();
    node.box = {left,top:150,width:60,height:52};
    node.getBoundingClientRect = () => node.box;
    nodes.set(name,node);
    return node;
  }
  return {p,nodes,insert};
}
test('late binding, per-target events, geometry change and stale disposer',t=>{
  const {p,insert}=fixture(), events=[];
  t.after(()=>p.destroy());
  p.tick(0);
  assert.equal(p.snapshot().hoverId,null);
  const el=insert('#button');
  const off=p.addTarget('#button',{onActivate:id=>events.push(id),onDeactivate:()=>events.push('out')});
  p.tick(50);
  el.box.left=300;
  p.refreshTargets();
  assert.deepEqual(events,['#button','out']);
  assert.equal(p.confirm(),null);
  assert.equal(off(),true);
  p.addTarget({id:'#button',x:240,y:176,radius:30});
  assert.equal(off(),false);
  p.tick(100);
  assert.equal(p.confirm(),'#button');
});
test('removing a hovered node cancels activation, progress and clicks before a replacement', t=>{
  const events=[];
  const {p,insert,nodes}=fixture({onDeactivate:id=>events.push(id)});
  t.after(()=>p.destroy());
  const old=insert('.item');
  const off=p.addTarget({selector:'.item',id:0,onClick:()=>events.push('stale')});
  p.tick(0);p.tick(100);
  assert.equal(p.snapshot().progress,0.5);
  insert('.item');
  p.tick(200);
  assert.deepEqual(events,[0]);
  assert.equal(p.snapshot().progress,0);
  assert.equal(off(),false);
  p.addTarget('.item',{id:0});
  old.dispatchEvent(new Event('destroy'));
  p.tick(300);
  nodes.clear();
  assert.equal(p.confirm(),null);
  assert.equal(p.snapshot().activeId,null);
});
test('both destroy and detached events unregister and never fire an old timer',t=>{
  const {p,insert}=fixture();
  t.after(()=>p.destroy());
  for(const type of ['destroy','detached']){
    const el=insert('#b');
    const off=p.addTarget('#b');
    p.tick(0);p.tick(100);
    el.dispatchEvent(new Event(type));
    assert.equal(p.snapshot().activeId,null);
    assert.equal(p.tick(200),null);
    assert.equal(off(),false);
  }
});
test('manual object owners release both listeners and destroy is idempotent',()=>{
  const owner=new EventEmitter();
  const p=createHeadPointer();
  const register=()=>p.addTarget({id:0,owner,x:240,y:176,radius:10});
  register();p.tick(0);
  assert.equal(owner.listenerCount('destroy'),1);
  owner.emit('destroy');
  assert.equal(owner.listenerCount('detached'),0);
  assert.equal(p.confirm(),null);
  register();p.destroy();p.destroy();
  assert.equal(owner.listenerCount('destroy'),0);
  assert.throws(register,/destroyed/);
});
test('hidden and invalid nodes do not create phantom targets',t=>{
  const {p,insert}=fixture();
  t.after(()=>p.destroy());
  assert.throws(()=>p.addTarget('#missing'),/mounted/);
  const el=insert('#b');
  el.box.width=0;
  p.addTarget('#b');
  p.tick(0);
  assert.equal(p.confirm(),null);
  el.box.width=60;
  p.tick(10);
  assert.equal(p.confirm(),'#b');
  assert.throws(()=>p.addTarget('#b'),/Duplicate/);
});
test('manual, selector and custom hit test coexist in priority order',t=>{
  const {p,insert}=fixture({hitTest:()=>99});
  t.after(()=>p.destroy());
  insert('.a');
  p.addTarget({id:'manual',x:210,y:150,width:60,height:60});
  p.addTarget('.a',{id:'dynamic'});
  p.tick(0);assert.equal(p.confirm(),'manual');
  p.removeTarget('manual');
  p.tick(50);assert.equal(p.confirm(),'dynamic');
  p.removeTarget('dynamic');
  p.tick(100);assert.equal(p.confirm(),99);
});
test('an activation handler may remove itself without a later click',t=>{
  const {p,insert}=fixture({onClick:()=>assert.fail('stale click')});
  t.after(()=>p.destroy());
  insert('#a');
  const off=p.addTarget('#a',{onActivate:()=>off()});
  for(let i=0;i<=500;i+=50)p.tick(i);
  assert.equal(p.snapshot().hoverId,null);
});
test('Ink-like Entity reads live dimensions, resolves offsets and treats a new ID as removal',t=>{
  const {p,nodes}=fixture();
  t.after(()=>p.destroy());
  const parent={tagName:'fragment',clientWidth:480,clientHeight:352};
  const el={entityId:9,parentNode:parent,tagName:'view',clientWidth:100,clientHeight:80,
    attributes:{style:'position:absolute;left:40%;top:150px'}};
  nodes.set('#a',el);
  p.addTarget('#a');p.tick(0);
  assert.equal(p.snapshot().hoverId,'#a');
  el.clientWidth=20;
  p.tick(50);assert.equal(p.snapshot().hoverId,null);
  nodes.set('#a',{...el,entityId:10,clientWidth:100});
  p.tick(100);assert.equal(p.snapshot().hoverId,null);
  assert.equal(p.removeTarget('#a'),false);
});
