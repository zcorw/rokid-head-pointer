const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const base=path.dirname(require.resolve('@yodaos-pkg/ink'));
const files={};
const dir=process.argv[2] || 'example/agent';
for(const file of ['app.json','app.js','lib/head-pointer.js','pages/index/index.json','pages/index/index.wxss','pages/index/index.wxml','pages/index/index.js']){
 files[file]=fs.readFileSync(path.join(dir,file),'utf8');
}
const main='pages/index/index.js',xml='pages/index/index.wxml';
files[xml]=files[xml].replace('id="right"','id="right" ink:if="{{show}}"');
files[main]=files[main].replace("data: {","data: {show:true,").replace('root:this,',`
    root:this,
    sensorFactory:()=>({
      addEventListener(){}, removeEventListener(){},
      start(){ console.log('PROBE sensor start'); },
      stop(){ console.log('PROBE sensor stop'); }
    }),`).replace("    this.pointer.addTarget('#right',{id:'right'});",`
    const dispose=this.pointer.addTarget('#right',{id:'right'});
    const p=this.pointer;
    console.log('PROBE mounted');
    p.sample(0,0,0);p.sample(100,0,1.6);p.sample(200,0,0);p.sample(250,0,0);
    console.log('PROBE manual',JSON.stringify(p.snapshot()),p.confirm());
    setTimeout(()=>{
      this.onKeyUp({code:'ArrowDown'});
      p.center();p.sample(300,0,0);p.sample(400,0,-1.6);
      for(let i=450;i<=1050;i+=50)p.sample(i,0,0);
      console.log('PROBE right',JSON.stringify(p.snapshot()));
      setTimeout(()=>this.setData({show:false},()=>{
        setTimeout(()=>{
          console.log('PROBE removed',JSON.stringify(p.snapshot()),dispose());
          this.setData({show:true},()=>setTimeout(()=>{
            p.tick(1100);
            console.log('PROBE replacement',JSON.stringify(p.snapshot()));
            this.pointer.addTarget('#right',{id:'right'});
            for(let i=1150;i<=2100;i+=50)p.tick(i);
            console.log('PROBE dwell',this.data.message,JSON.stringify(p.snapshot()));
            const hits=[];
            const walk=createHeadPointer({bounds:{left:10,top:44,width:460,height:252},
              targets:[{id:5,x:240,y:170,radius:26}],walkingMode:true,autoClick:true,
              onReading:(ms,id)=>{if(id!==null)hits.push([id,ms]);}});
            let previous=0;
            for(let n=0;n<=400;n++){
              const offset=34*Math.sin(4*Math.PI*n/100);
              walk.sample(n*10,(previous-offset)*100/504,0);
              previous=offset;
            }
            walk.destroy();
            console.log('PROBE walking',JSON.stringify(hits));
            p.setMode('A');
            const initial=p.snapshot();
            console.log('PROBE modes',initial.mode,initial.effectiveGain,p.cycleMode(),p.cycleMode(),p.cycleMode());
            this.onKeyUp({code:'Backspace'});
            this.onHide();this.onShow();
            console.log('PROBE card',this.paused,JSON.stringify(p.snapshot()));
            this.onKeyUp({code:'Enter'});
            this.onHide();
            console.log('PROBE done');
          },120));
        },330);
      }),200);
    },300);`);
let logs=[];
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
 const p=await b.newPage({viewport:{width:480,height:352}});
 p.on('console',m=>{logs.push(m.text());if(/PROBE|ERROR|error|Exception|FAIL/.test(m.text()))console.log(m.text().slice(0,1800));});
 p.on('pageerror',e=>console.log(String(e)));
 await p.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<body style="margin:0"><canvas width="480" height="352"></canvas></body>'});
   const f=path.join(base,url.pathname);
   if(f.startsWith(base+path.sep)&&fs.existsSync(f))return r.fulfill({path:f});
   return r.abort();
 });
 await p.goto('http://localhost/');
 await p.evaluate(async files=>{
  const {createInkView}=await import('/index.js');
  const view=window.view=await createInkView({width:480,height:352,layoutMode:'bounded',scaleFactor:1,canvas:document.querySelector('canvas')});
  view.openBundle({appId:'test',files:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,new TextEncoder().encode(v)]))});
 },files);
 for(let i=0;i<50 && !logs.some(line=>line.includes('PROBE done'));i++) await p.waitForTimeout(100);
 await p.waitForTimeout(150);
 fs.mkdirSync('dist',{recursive:true});
 await p.screenshot({path:'dist/ink-test.png'});
 const output=logs.join('\n');
 if(!output.includes('PROBE walking [[5,1770]]')) throw Error('Unexpected walking dwell result');
 if(!output.includes('PROBE modes A 0.6 B C A')) throw Error('Unexpected Ink mode sequence');
 for(const signal of ['PROBE manual','"activeId":"left"','"activeId":"right"','PROBE removed','PROBE replacement','PROBE dwell 自动点击右侧','PROBE done']) if(!output.includes(signal)) throw Error('Missing '+signal);
 for(const label of ['removed','replacement','card true']) if(!logs.some(line=>line.includes('PROBE '+label)&&line.includes('"hoverId":null')&&line.includes('"progress":0')))throw Error(label);
 const lifecycle=output.match(/PROBE (?:sensor (?:start|stop)|card true)/g);
 if(lifecycle?.join(',')!=='PROBE sensor start,PROBE sensor stop,PROBE card true,PROBE sensor start,PROBE sensor stop') throw Error('Unexpected subscription sequence: '+lifecycle);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
