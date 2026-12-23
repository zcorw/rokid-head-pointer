#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, relative, sep } from 'node:path';
import { generate, info, inside } from './agent.mjs';

const {name, version} = JSON.parse(await readFile(new URL('./package.json',import.meta.url),'utf8'));
const hook = name+' sync';
const help = [
  name+' '+version,
  'Usage: rokid-head-pointer <command> [agent-dir] [--update]',
  '  init    Generate the module and connect npm prebuild (run at project root)',
  '  sync    Refresh lib/head-pointer.js from the Agent layout',
  '  check   Verify the module and prebuild hook without writing files',
  '  --update  Replace a reviewed legacy or edited toolkit copy on init or sync',
  '  --version, -v    Print version',
  '  --help, -h       Print help'
].join('\n');

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

async function findAgent(cwd, folder) {
  if (folder === undefined) {
    const hits = [];
    for (const dir of ['agent','.']) {
      if (await info(join(cwd,dir,'app.json'))) hits.push(dir);
    }
    if (!hits.length) throw new Error('No app.json in ./agent or . Specify an Agent directory.');
    if (hits.length > 1) throw new Error('Multiple Agents found. Specify an Agent directory.');
    folder = hits[0];
  }
  if (typeof folder !== 'string' || !folder.trim()) throw new Error('Invalid Agent directory.');
  const root = resolve(cwd,folder);
  inside(cwd,root);
  let path = cwd;
  for (const segment of relative(cwd,root).split(sep).filter(Boolean)) {
    path = join(path,segment);
    if (!(await info(path))?.isDirectory()) throw new Error('Missing or linked Agent directory: '+path);
  }
  return root;
}

function hasHook(cmd) {
  return !!cmd && cmd.split(/\s*&&\s*/).some(part=>part.trim()===hook);
}

function wire(pkg,dir) {
  const scripts = pkg.scripts ??= {};
  if (!scripts.build) {
    // Only insert plain paths into the cross-platform npm shell command.
    if (!/^[\p{L}\p{N} _./-]+$/u.test(dir)) throw new Error('Set scripts.build manually before init for this path.');
    const input = dir === '.' ? '.' : './'+dir;
    scripts.build = "node -e \"require('node:fs').mkdirSync('dist',{recursive:true})\" && aix pack \""+input+"\" -o dist/agent.aix";
  }
  if (!hasHook(scripts.prebuild)) {
    scripts.prebuild = scripts.prebuild ? scripts.prebuild+' && '+hook : hook;
  }
  if (!pkg.dependencies?.[name] && !pkg.devDependencies?.[name]) {
    (pkg.devDependencies ??= {})[name] = '^'+version;
    console.log('Added devDependency. Run npm install before building.');
  }
  pkg.rokidHeadPointer = {...pkg.rokidHeadPointer,agentDir:dir};
}

async function main([command,...args]) {
  if (!args.length && (!command || ['--help','-h','help'].includes(command))) return console.log(help);
  if (!args.length && ['--version','-v'].includes(command)) return console.log(version);
  const update = args.includes('--update');
  const paths = args.filter(v=>v!=='--update');
  if (!['init','sync','check'].includes(command) || paths.length>1 || paths[0]?.startsWith('-') ||
      (update && command==='check') || args.length>paths.length+1) throw new Error(help);
  const cwd = process.cwd();
  const file = join(cwd,'package.json');
  const entry = await info(file);
  if (entry && (!entry.isFile() || entry.nlink>1)) throw new Error('Expected regular package.json');
  const raw = entry ? await readFile(file,'utf8') : '';
  const pkg = entry ? JSON.parse(raw.replace(/^\uFEFF/,'')) : {private:true};
  if (!object(pkg) || ['scripts','dependencies','devDependencies','rokidHeadPointer'].some(k=>pkg[k]!==undefined && !object(pkg[k])) ||
      ['prebuild','build'].some(k=>pkg.scripts?.[k]!==undefined && typeof pkg.scripts[k]!=='string')) {
    throw new Error('Invalid project package.json');
  }
  const configured = pkg.rokidHeadPointer?.agentDir;
  const root = await findAgent(cwd,paths[0] ?? configured);
  const dir = relative(cwd,root).split(sep).join('/') || '.';
  const before = JSON.stringify(pkg);
  if (command==='init') {
    if (configured!==undefined && configured!==dir) throw new Error('Project already configured for '+configured);
    wire(pkg,dir);
  }
  const check = command==='check';
  const output = await generate(root,{check,update,sync:true});
  if (check && (configured!==dir || !hasHook(pkg.scripts?.prebuild) || !pkg.scripts.build ||
      !(pkg.dependencies?.[name] || pkg.devDependencies?.[name]))) {
    throw new Error('Missing or inconsistent build integration. Run rokid-head-pointer init.');
  }
  if (command==='init' && before!==JSON.stringify(pkg)) {
    const indent = raw.match(/^([\t ]+)"/m)?.[1] || '  ';
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    await writeFile(file,JSON.stringify(pkg,null,indent).replace(/\n/g,eol)+eol,{flag:entry?'w':'wx'});
  }
  console.log(name+' '+version+' '+command+' OK: '+output);
}

main(process.argv.slice(2)).catch(error=>{
  console.error(name+': '+error.message);
  process.exitCode=1;
});
