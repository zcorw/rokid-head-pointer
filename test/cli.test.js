import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const cli = fileURLToPath(new URL('../cli.mjs',import.meta.url));
const { version } = JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));

async function project(t, dir='agent') {
  const cwd = await mkdtemp(join(tmpdir(),'rokid cli '));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const agent = join(cwd,dir);
  const output = join(agent,'lib','head-pointer.js');
  const pkg = join(cwd,'package.json');
  await mkdir(agent,{recursive:true});
  await writeFile(join(agent,'app.json'),JSON.stringify({pages:['home',{path:'other'}]}));
  await writeFile(join(agent,'app.wxss'),'.fixed{position:absolute;}');
  await writeFile(join(agent,'home.wxss'),'.test{left:10px;}');
  await writeFile(join(agent,'other.ink'),'<style>.test{top:55px;}</style>');
  const run = (...args)=>{
    const r=spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    return r.stdout.trim();
  };
  const fail = (...args)=>{
    const r=spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
    assert.equal(r.status,1,r.stdout);
    return r.stderr;
  };
  return {agent,output,pkg,run,fail};
}

test('init is idempotent, keeps user scripts and detects stale layouts without changing them',async t=>{
  const {agent,output,pkg,run,fail}=await project(t);
  const original={name:'demo',scripts:{prebuild:'node prepare.js',build:'aix pack agent'},devDependencies:{'rokid-head-pointer':'file:./kit.tgz'}};
  await writeFile(pkg,JSON.stringify(original));
  assert.equal(run('--version'),version);
  assert.match(run('--help'),/check/);
  assert.match(fail('check'),/Missing generated/);
  await assert.rejects(access(output),{code:'ENOENT'});
  run('init');run('check');
  const manifest=await readFile(pkg,'utf8');
  const data=JSON.parse(manifest);
  assert.deepEqual(data.devDependencies,original.devDependencies);
  assert.equal(data.scripts.prebuild,'node prepare.js && rokid-head-pointer sync');
  assert.equal(data.scripts.build,original.scripts.build);
  run('init');
  assert.equal(await readFile(pkg,'utf8'),manifest);
  const before=await readFile(output,'utf8');
  assert.ok(before.includes('rokid-head-pointer '+version));
  assert.ok(before.includes('10px') && before.includes('55px') && before.includes('absolute'));
  await writeFile(join(agent,'home.wxss'),'.test{left:77px;}');
  assert.match(fail('check'),/Stale/);
  assert.equal(await readFile(output,'utf8'),before);
  run('sync');run('check');
  assert.match(await readFile(output,'utf8'),/77px/);
  data.scripts.prebuild='node prepare.js';
  await writeFile(pkg,JSON.stringify(data));
  assert.match(fail('check'),/integration/);
});

test('project root and custom directories get a usable default build',async t=>{
  for(const dir of ['.','apps/my Agent']){
    const {run,pkg,output}=await project(t,dir);
    if(dir==='.') run('init'); else run('init',dir);
    run('sync');run('check');
    const data=JSON.parse(await readFile(pkg,'utf8'));
    assert.equal(data.private,true);
    assert.equal(data.rokidHeadPointer.agentDir,dir);
    assert.match(data.scripts.build,/aix pack/);
    assert.equal(data.devDependencies['rokid-head-pointer'],'^'+version);
    await access(output);
  }
});

test('edited, legacy and unrelated copies are never silently overwritten',async t=>{
  const {run,fail,pkg,output}=await project(t);
  run('init');
  const initial=await readFile(output,'utf8');
  for(const edited of [initial.replace('hpLayouts','myLayouts'),'// rokid-head-pointer 0.2.2 | Portable ESM for AIUI Pages.\n']){
    await writeFile(output,edited);
    assert.match(fail('sync'),/--update/);
    assert.match(fail('init'),/--update/);
    assert.equal(await readFile(output,'utf8'),edited);
    run('sync','--update');
    assert.equal(await readFile(output,'utf8'),initial);
  }
  await writeFile(output,'user content');
  const before=await readFile(pkg,'utf8');
  assert.match(fail('init','--update'),/unrelated/);
  assert.match(fail('sync','--update'),/unrelated/);
  assert.equal(await readFile(pkg,'utf8'),before);
  assert.equal(await readFile(output,'utf8'),'user content');
});

test('bad input fails before changing the project',async t=>{
  const {agent,pkg,output,fail}=await project(t);
  assert.match(fail('unknown'),/Usage/);
  assert.match(fail('check','--update'),/Usage/);
  assert.match(fail('init','..'),/outside/);
  await writeFile(join(agent,'app.json'),'{"pages":["../outside"]}');
  assert.match(fail('init'),/outside/);
  await assert.rejects(access(pkg),{code:'ENOENT'});
  await writeFile(join(agent,'app.json'),'{');
  assert.match(fail('init'),/JSON/);
  await assert.rejects(access(output),{code:'ENOENT'});
});
