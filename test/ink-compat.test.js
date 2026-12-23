import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, writeFile, readFile, unlink, rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

// Exercise the real WXSS copy step. Ink on RG-glasses lacks Entity.matches().
test('position rules on Ink without matches support tag, id, live class and grouped selectors',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'hp-ink-'));
  const lib=join(dir,'lib','head-pointer.js');
  t.after(async()=>{
    for(const f of [lib,join(dir,'app.json'),join(dir,'index.wxss')]) {
      await unlink(f).catch(e=>{if(e.code!=='ENOENT') throw e;});
    }
    await rmdir(join(dir,'lib')).catch(e=>{if(e.code!=='ENOENT') throw e;});
    await rmdir(dir);
  });
  await writeFile(join(dir,'app.json'),'{"pages":["index"]}');
  await writeFile(join(dir,'index.wxss'),[
    'view { position: absolute; }',
    '.wrapper .button { top: 126px; }',
    '#play { left: 200px; }',
    '.moved { margin-left: 80px; }'
  ].join('\n'));
  execFileSync(process.execPath,[fileURLToPath(new URL('../copy-to-agent.mjs',import.meta.url)),dir]);
  const source=await readFile(lib,'utf8');
  const {createHeadPointer}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const node={tagName:'view',entityId:3,attributes:{class:'button ',id:'play'},
    clientWidth:80,clientHeight:100,parentNode:{tagName:'fragment',clientWidth:480,clientHeight:352}};
  const root={
    querySelector:s=>s==='#play'?node:null,
    querySelectorAll:s=>({length:s==='.wrapper .button'?1:0,item:()=>({entityId:3})})
  };
  const pointer=createHeadPointer({root});
  t.after(()=>pointer.destroy());
  pointer.addTarget('#play');
  pointer.tick(0);
  assert.equal(pointer.snapshot().activeId,'#play');
  node.attributes.class='button moved';
  pointer.tick(50);
  assert.equal(pointer.snapshot().activeId,null);
  node.attributes.class='button';
  pointer.tick(100);
  assert.equal(pointer.confirm(),'#play');
});
