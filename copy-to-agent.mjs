import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute } from 'node:path';

const root = process.argv[2];
if (!root || !(await stat(join(root, 'app.json')).catch(()=>null))?.isFile()) {
  throw new Error('Usage: node copy-to-agent.mjs <agent directory containing app.json>');
}
const file = resolve(root, 'lib', 'head-pointer.js');
// Ink's Entity has live dimensions but no left/top getter. Carry the existing
// page's positioned-layout declarations, never a separate list of target boxes.
function extractLayout(text) {
  const rules = [];
  for (const match of text.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const props = {};
    for (const part of match[2].split(';')) {
      const colon = part.indexOf(':');
      const property = part.slice(0,colon).trim();
      if (colon > 0 && /^(position|left|top|right|bottom|margin-left|margin-top|transform|visibility|display)$/.test(property)) {
        props[property] = part.slice(colon+1).trim();
      }
    }
    if (!Object.keys(props).length) continue;
    for (const raw of match[1].split(',')) {
      const selector=raw.trim();
      if (!/^[\w.#-]+(?:[ >]+[\w.#-]+)*$/.test(selector)) continue;
      const specificity = (selector.match(/#/g)||[]).length*10000 +
        (selector.match(/\./g)||[]).length*100 + (selector.match(/(?:^|[ >])[a-z]+/gi)||[]).length;
      rules.push([selector,props,specificity]);
    }
  }
  return rules.sort((a,b)=>a[2]-b[2]).map(([s,p])=>[s,p]);
}
async function optional(path) {
  const rel = relative(root,path);
  if (isAbsolute(rel) || rel.startsWith('..')) throw new Error('Page outside agent directory');
  try { return await readFile(path,'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
}
const layouts = {};
const manifest = JSON.parse((await readFile(join(root,'app.json'),'utf8')).replace(/^\uFEFF/,''));
const globalStyles = await optional(join(root,'app.wxss'));
for (const page of manifest.pages || []) {
  const route = typeof page === 'string' ? page : page.path;
  if (!route) continue;
  const base = join(root,route);
  const css = await optional(base+'.wxss');
  const sfc = css ? '' : await optional(base+'.ink');
  const styles = Array.from(sfc.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi),m=>m[1]);
  layouts[route] = extractLayout([globalStyles,css,...styles].join('\n'));
}
const source = (await readFile(new URL('./head-pointer.js', import.meta.url),'utf8'))
  .replace('const hpLayouts = {};',()=> 'const hpLayouts = ' + JSON.stringify(layouts) + ';');
await mkdir(resolve(root,'lib'),{recursive:true});
const old = await readFile(file,'utf8').catch(error=>{
  if(error.code !== 'ENOENT') throw error;
  return null;
});
if(old !== source) {
  if(old !== null && (!old.startsWith('// rokid-head-pointer ') || !process.argv.includes('--update'))) {
    throw new Error('Existing file: '+file+'. Review local edits first. --update replaces a toolkit copy.');
  }
  await writeFile(file,source,{flag:old===null?'wx':'w'});
}
console.log(file);
