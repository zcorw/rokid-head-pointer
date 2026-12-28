export type TargetId = string | number;
export type Target = {id:TargetId; x:number; y:number} & (
  {radius:number; width?:never; height?:never} |
  {width:number; height:number; radius?:never}
);
export type HitTest = (x:number,y:number) => TargetId | null | undefined;
export interface TargetHandlers {
  onActivate?:(id:TargetId)=>void;
  onDeactivate?:(id:TargetId)=>void;
  onClick?:(id:TargetId,event:ClickEvent)=>void;
  owner?:object;
}
export interface QueryRoot { querySelector(selector:string):object|null }
export interface MeasuredTarget extends TargetHandlers {
  root?:QueryRoot;
  measure?:(node:any,root:QueryRoot|null)=>{x:number;y:number;width:number;height:number}|null;
}
export type Registration = (Target & TargetHandlers)
  | (MeasuredTarget & {selector:string;id?:TargetId})
  | (MeasuredTarget & {element:object;id:TargetId});
export interface DampingSettings {
  /** Multipliers of gain, ordered minGain <= aimGain <= maxGain. */
  minGain?:number;
  aimGain?:number;
  maxGain?:number;
  analysisWindowMs?:number;
  engageMs?:number;
  releaseMs?:number;
}
export type MotionState = 'fixed'|'moving'|'slowing'|'aiming'|'steady';
/** A = walking at 0.6x, B = adaptive at 1x, C = both at 1x. */
export type PointerMode = 'A'|'B'|'C';
export interface Settings {
  /** Optional preset. Explicit gain and filter flags override the preset. */
  mode?:PointerMode;
  /** Default false. Manual confirmation stays available. */
  autoClick?: boolean;
  /** Time after activation before one automatic click. Default 1000. */
  dwellMs?: number;
  /** Delay from hover to activation in milliseconds. Default 0. */
  activationDelayMs?: number;
  gain?: number;
  horizontalGain?: number;
  verticalGain?: number;
  deadZone?: number;
  maxGapMs?: number;
  /** Smooth pitch and tolerate brief exits. Disabled by default. */
  walkingMode?: boolean;
  /** Analyze unscaled head motion. Disabled by default. */
  adaptiveDamping?:boolean;
  damping?:DampingSettings;
  /** Vertical low-pass time constant in ms (90). Zero disables filtering. */
  verticalSmoothingMs?: number;
  /** Maximum interruption since the last reliable hit in ms (150). */
  dwellGraceMs?: number;
  /** Retention margin in logical pixels (12). Never enlarges the click area. */
  dwellMarginPx?: number;
  frequency?: number;
}
export interface PointerState {
  /** null when the base gain and filter flags do not match any preset. */
  mode:PointerMode|null;
  x:number; y:number; hoverId:TargetId|null; activeId:TargetId|null;
  progress:number; gain:number; dwellPaused:boolean;
  effectiveGain:number; motionState:MotionState;
}
export interface ClickEvent {
  source:'manual'|'dwell'; elapsedMs:number; x:number; y:number;
}
export interface GyroscopeLike {
  timestamp:number|null; x:number|null; y:number|null; hasReading?:boolean;
  start():void; stop():void;
  addEventListener(name:'reading'|'error', fn:(e?:unknown)=>void):void;
  removeEventListener?(name:'reading'|'error', fn:(e?:unknown)=>void):void;
}
export type PointerOptions = Settings & {
  root?:QueryRoot;
  pagePath?:string;
  bounds?: {left?:number;top?:number;width?:number;height?:number};
  onHoverChange?:(id:TargetId|null,previous:TargetId|null)=>void;
  onActivate?:(id:TargetId)=>void;
  onDeactivate?:(id:TargetId)=>void;
  onClick?:(id:TargetId,event:ClickEvent)=>void;
  onFrame?:(state:PointerState)=>void;
  onError?:(error:Error)=>void;
  onReading?:(timestamp:number,autoClicked:TargetId|null)=>void;
  sensorFactory?:(options:{frequency:number})=>GyroscopeLike;
} & ({targets?:readonly Target[];hitTest?:never}|{hitTest:HitTest;targets?:never});
export interface HeadPointer {
  addTarget(target:Registration):()=>boolean;
  addTarget(selector:string,options?:MeasuredTarget & {id?:TargetId}):()=>boolean;
  removeTarget(id:TargetId):boolean;
  refreshTargets():void;
  destroy():void;
  /** Call on every Page show. Only the first show can start. Later shows stop sampling. */
  startOnShow():GyroscopeLike|null;
  start():GyroscopeLike|null;
  stop():void;
  center():void;
  leave():void;
  configure(patch:Settings):void;
  /** Keep position and subscriptions, restarting pending dwell on a change. */
  setMode(mode:PointerMode):PointerMode;
  /** Cycle A -> B -> C -> A. Custom or default settings start at A. */
  cycleMode():PointerMode;
  setTargets(targets:readonly Target[]):void;
  snapshot():PointerState;
  confirm():TargetId|null;
  sample(ms:number,pitch:number,yaw:number):boolean;
  move(ms:number,pitch:number,yaw:number):boolean;
  tick(ms:number):TargetId|null;
}
export function createHeadPointer(options?:PointerOptions):HeadPointer;
export function createHitTest(targets:readonly Target[]):(x:number,y:number)=>TargetId|null;
