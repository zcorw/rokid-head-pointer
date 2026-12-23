import { createHeadPointer } from '../../lib/head-pointer.js';

export default {
  data: { x:240, y:176, active:'', message:'指向左侧或右侧按钮', auto:false, width:0 },
  onLoad() {
    this.pointer = createHeadPointer({
      bounds:{left:5,top:5,width:470,height:342},
      root:this,
      pagePath:'pages/index/index',
      activationDelayMs:150,
      autoClick:false,
      dwellMs:800,
      onActivate:id=>this.setData({active:id}),
      onDeactivate:()=>this.setData({active:''}),
      onClick:(id,event)=>this.setData({
        message:(event.source==='dwell'?'自动点击':'手动点击')+(id==='left'?'左侧':'右侧')
      }),
      onFrame:s=>this.setData({x:s.x,y:s.y,width:Math.round(160*s.progress)}),
      onError:error=>{
        this.paused=true;
        this.setData({message:String(error.message).slice(0,30)});
      }
    });
  },
  onReady() {
    this.pointer.addTarget('#left',{id:'left'});
    this.pointer.addTarget('#right',{id:'right'});
  },
  onShow() {
    if(this.unloaded) return;
    this.visible=true;
    this.paused=false;
    if(!this.pointer.startOnShow() && !this.paused) {
      this.paused=true;
      this.setData({message:'已暂停，单击继续'});
    }
  },
  onHide() { this.visible=false; this.pointer.stop(); },
  onUnload() { this.visible=false; this.unloaded=true; this.pointer.destroy(); },
  onKeyUp(e) {
    if(e.code==='Backspace') { this.onHide(); return; }
    if(!this.visible) return;
    if(!['Enter','ArrowUp','ArrowDown'].includes(e.code)) return;
    if(e.preventDefault) e.preventDefault();
    if(this.paused) {
      if(e.code==='Enter' && this.pointer.start()) {
        this.paused=false;
        this.setData({message:'指向左侧或右侧按钮'});
      }
      return;
    }
    if(e.code==='Enter') this.pointer.confirm();
    if(e.code==='ArrowUp') this.pointer.center();
    if(e.code==='ArrowDown') {
      const auto=!this.data.auto;
      this.pointer.configure({autoClick:auto});
      this.setData({auto});
    }
  }
};
