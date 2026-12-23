const {chromium}=require('playwright');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const p=await browser.newPage();
    await p.setContent('<style>#box{position:absolute;left:120px;top:80px;width:480px;height:352px;display:flex;align-items:center;justify-content:center}button{width:100px;height:42px}</style><div id="box"><button id="play">Play</button></div>');
    const code=fs.readFileSync(process.argv[2]||'head-pointer.js','utf8');
    console.log(await p.evaluate(async src=>{
      const {createHeadPointer}=await import(URL.createObjectURL(new Blob([src],{type:'text/javascript'})));
      const root=document.querySelector('#box');
      const b=document.querySelector('#play');
      const events=[];
      const ptr=createHeadPointer({root,autoClick:true,dwellMs:200,onActivate:id=>events.push('in:'+id),
        onDeactivate:id=>events.push('out:'+id),onClick:id=>events.push('click:'+id)});
      const check=(condition,msg)=>{if(!condition)throw Error(msg)};
      const off=ptr.addTarget('#play');
      ptr.tick(0);ptr.tick(100);
      check(ptr.snapshot().progress===.5,'measure flex with origin');
      b.style.transform='translateX(120px)';
      await Promise.resolve();
      check(ptr.snapshot().hoverId===null,'transform');
      b.style.transform='none';
      ptr.tick(200);ptr.tick(300);
      const copy=b.cloneNode(true);
      b.replaceWith(copy);
      await Promise.resolve();
      check(!off() && ptr.snapshot().activeId===null,'replacement');
      ptr.tick(400);
      check(ptr.snapshot().progress===0,'stale timer');
      ptr.addTarget({id:'new',element:copy});
      ptr.tick(500);ptr.tick(600);ptr.tick(700);
      copy.remove();
      await Promise.resolve();
      check(ptr.confirm()===null && !ptr.removeTarget('new'),'unmount cleanup');
      check(events.join(',')==='in:#play,out:#play,in:#play,out:#play,in:new,click:new,out:new',events);
      ptr.destroy();
      return events;
    },code));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
