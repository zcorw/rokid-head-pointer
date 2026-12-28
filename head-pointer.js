// rokid-head-pointer 0.4.0-preview.1 | Portable ESM for AIUI Pages. No host side effects on import.
// SPDX-License-Identifier: 0BSD
// The copy helper embeds page-specific position rules for Ink hosts without DOMRect.
const hpLayouts = {};

// Older Ink hosts expose Page queries but no Entity.matches().
function hpMatches(node, selector, root, attributes) {
  if (typeof node.matches === 'function') return node.matches(selector);
  if (/^\.[\w-]+$/.test(selector)) {
    return String(attributes.class || '').split(/\s+/).includes(selector.slice(1));
  }
  if (/^#[\w-]+$/.test(selector)) return (attributes.id || node.id) === selector.slice(1);
  if (/^[\w-]+$/.test(selector)) return node.tagName === selector;
  if (!root || typeof root.querySelectorAll !== 'function') {
    throw new Error('Complex selector requires querySelectorAll: '+selector);
  }
  const list = root.querySelectorAll(selector);
  for (let i=0;i<list.length;i++) {
    const candidate = typeof list.item === 'function' ? list.item(i) : list[i];
    if (candidate === node || (node.entityId != null && candidate.entityId === node.entityId)) return true;
  }
  return false;
}

function hpInkStyle(node, rules, root) {
  const props = {};
  const attributes = node.attributes || {};
  for (const [selector,style] of rules) {
    if (hpMatches(node,selector,root,attributes)) Object.assign(props,style);
  }
  const inline = attributes.style;
  if (typeof inline === 'string') {
    for (const part of inline.split(';')) {
      const sep = part.indexOf(':');
      if (sep > 0) props[part.slice(0,sep).trim()] = part.slice(sep+1).trim();
    }
  }
  return props;
}

function hpLength(value, span) {
  if (value === '0') return 0;
  if (!/^-?(?:\d+\.?\d*|\.\d+)(?:px|%)$/.test(value)) return NaN;
  return parseFloat(value) * (value.endsWith('%') ? span/100 : 1);
}

// Ink 0.22 exposes client sizes and selectors but no native position getter.
// Only resolve explicit positioned boxes, never guess flow layout coordinates.
function hpInkBox(node, rules, root) {
  const width = node.clientWidth, height = node.clientHeight;
  if (!width || !height) return null;
  let x = 0, y = 0;
  for (let el=node; el && el.tagName !== 'fragment'; el=el.parentNode) {
    const parent = el.parentNode;
    const style = hpInkStyle(el,rules,root);
    if (style.display === 'none' || style.visibility === 'hidden' || el.attributes.hidden === true) return null;
    if (style.transform && style.transform !== 'none') throw new Error('Transformed Ink layout requires measure()');
    if (parent && parent.tagName === 'fragment' && !['absolute','fixed'].includes(style.position)) break;
    if (!parent || !['absolute','fixed'].includes(style.position)) {
      throw new Error('Ink flow layout requires measure() or manual bounds');
    }
    const w = parent.clientWidth, h = parent.clientHeight;
    const dx = style.left != null ? hpLength(style.left,w) : w-el.clientWidth-hpLength(style.right,w);
    const dy = style.top != null ? hpLength(style.top,h) : h-el.clientHeight-hpLength(style.bottom,h);
    x += dx + hpLength(style['margin-left'] || '0',w) - (parent.scrollLeft || 0);
    y += dy + hpLength(style['margin-top'] || '0',h) - (parent.scrollTop || 0);
    if (style.position === 'fixed') break;
  }
  return {x,y,width,height};
}

function hpMeasure(node, root, rules, measure) {
  let box;
  if (measure) box = measure(node,root);
  else if (typeof node.getBoundingClientRect === 'function') {
    const rect = node.getBoundingClientRect();
    const base = root && typeof root.getBoundingClientRect === 'function' ? root.getBoundingClientRect() : null;
    const win = node.ownerDocument && node.ownerDocument.defaultView;
    if (win && win.getComputedStyle(node).visibility === 'hidden') return null;
    box = {x:rect.left-(base ? base.left : 0),y:rect.top-(base ? base.top : 0),
      width:rect.width,height:rect.height};
  } else box = hpInkBox(node,rules,root);
  if (!box || box.width === 0 || box.height === 0) return null;
  const {x,y,width,height} = box;
  if (![x,y,width,height].every(Number.isFinite) || width < 0 || height < 0) {
    throw new Error('Cannot resolve target bounds. Refresh the WXSS copy, supply measure(), or use manual bounds.');
  }
  return box;
}

function hpListen(owner,dispose) {
  if (!owner) return () => {};
  const events = ['destroy','detached'];
  if (typeof owner.addEventListener === 'function' && typeof owner.removeEventListener === 'function') {
    const handle = event => { if (!event || !event.target || event.target === owner) dispose(); };
    for (const name of events) owner.addEventListener(name,handle);
    return () => { for (const name of events) owner.removeEventListener(name,handle); };
  }
  if (typeof owner.on === 'function' && typeof owner.off === 'function') {
    for (const name of events) owner.on(name,dispose);
    return () => { for (const name of events) owner.off(name,dispose); };
  }
  return () => {};
}
// The three nine-point lab profiles change only base gain and the two filters.
const hpModes = {
  A: {gain:0.6, walkingMode:true, adaptiveDamping:false},
  B: {gain:1, walkingMode:false, adaptiveDamping:true},
  C: {gain:1, walkingMode:true, adaptiveDamping:true}
};
const hpModeOrder = ['A','B','C'];

const hpDefaults = {
  autoClick: false, dwellMs: 1000, activationDelayMs: 0,
  gain: 1, horizontalGain: 1.5, verticalGain: 2, deadZone: 0.015,
  maxGapMs: 100, frequency: 60,
  walkingMode: false, verticalSmoothingMs: 90, dwellGraceMs: 150, dwellMarginPx: 12,
  adaptiveDamping: false,
  damping: {maxGain:1, aimGain:0.3, minGain:0.1, analysisWindowMs:300, engageMs:200, releaseMs:50}
};

function hpPositive(n, name, zero = false) {
  if (!Number.isFinite(n) || (zero ? n < 0 : n <= 0)) throw new RangeError(name);
}

function hpOptions(current, patch) {
  for (const key of Object.keys(patch)) {
    if (key !== 'mode' && !Object.prototype.hasOwnProperty.call(hpDefaults, key)) throw new TypeError('Unknown setting: ' + key);
  }
  const selected = Object.prototype.hasOwnProperty.call(patch,'mode');
  if (selected && !hpModeOrder.includes(patch.mode)) throw new TypeError('Expected mode A, B or C');
  const next = { ...current, ...(selected ? hpModes[patch.mode] : {}), ...patch };
  if (typeof next.adaptiveDamping !== 'boolean') throw new TypeError('adaptiveDamping must be boolean');
  if ('damping' in patch) {
    const d = patch.damping;
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new TypeError('Expected damping settings');
    for (const key of Object.keys(d)) {
      if (!Object.prototype.hasOwnProperty.call(hpDefaults.damping,key)) throw new TypeError('Unknown damping setting: '+key);
      hpPositive(d[key],key);
    }
    const merged = {...current.damping,...d};
    if (merged.minGain > merged.aimGain || merged.aimGain > merged.maxGain) throw new RangeError('Expected minGain <= aimGain <= maxGain');
    next.damping = merged;
  }
  if (typeof next.autoClick !== 'boolean') throw new TypeError('autoClick must be boolean');
  if (typeof next.walkingMode !== 'boolean') throw new TypeError('walkingMode must be boolean');
  for (const key of ['verticalSmoothingMs','dwellGraceMs','dwellMarginPx']) hpPositive(next[key],key,true);
  for (const key of ['dwellMs','gain','horizontalGain','verticalGain','maxGapMs','frequency']) {
    hpPositive(next[key],key);
  }
  hpPositive(next.activationDelayMs,'activationDelayMs',true);
  hpPositive(next.deadZone,'deadZone',true);
  // Derive the label after explicit overrides, including legacy configure() calls.
  next.mode = hpModeOrder.find(key=>{
    const m = hpModes[key];
    return m.gain === next.gain && m.walkingMode === next.walkingMode && m.adaptiveDamping === next.adaptiveDamping;
  }) || null;
  return next;
}

function hpId(id) {
  if ((typeof id === 'string' && id.length) || Number.isFinite(id)) return id;
  throw new TypeError('Expected a nonempty string or finite numeric target id');
}

function inBox(r,a,b,pad=0) {
  return !!r && a >= r.x-pad && a < r.x+r.width+pad && b >= r.y-pad && b < r.y+r.height+pad;
}

function regionFor({x,y,radius,width,height}) {
  if (![x,y].every(Number.isFinite)) throw new TypeError('Invalid target coordinates');
  if (radius !== undefined) {
    hpPositive(radius,'radius');
    return (a,b,pad=0) => (a-x)**2 + (b-y)**2 <= (radius+pad)**2;
  }
  hpPositive(width,'width');
  hpPositive(height,'height');
  const box = {x,y,width,height};
  return (a,b,pad) => inBox(box,a,b,pad);
}

// The first region wins overlaps. Rectangles use top-left coordinates, circles use centers.
export function createHitTest(targets) {
  if (!Array.isArray(targets)) throw new TypeError('targets must be an array');
  const ids = new Set();
  const regions = targets.map(t => {
    const {id} = t;
    hpId(id);
    if (ids.has(id)) throw new TypeError('Duplicate target id: ' + id);
    ids.add(id);
    return {id, contains:regionFor(t)};
  });
  return (x,y) => {
    for (const region of regions) if (region.contains(x,y)) return region.id;
    return null;
  };
}

export function createHeadPointer(options = {}) {
  const {bounds = {}, targets, hitTest, root = typeof document === 'undefined' ? null : document,
    pagePath, onHoverChange, onActivate, onDeactivate,
    onClick, onFrame, onError, onReading, sensorFactory, ...settings} = options;
  const {left = 0, top = 0, width = 480, height = 352} = bounds;
  hpPositive(width,'bounds.width');
  hpPositive(height,'bounds.height');
  if (![left,top].every(Number.isFinite)) throw new TypeError('Invalid bounds');
  if (targets !== undefined && hitTest !== undefined) throw new TypeError('Choose targets or hitTest');
  if (hitTest !== undefined && typeof hitTest !== 'function') throw new TypeError('hitTest must be a function');
  let fallback = hitTest;
  const entries = new Map();
  const paths = Object.keys(hpLayouts);
  const rules = hpLayouts[pagePath || (paths.length === 1 ? paths[0] : '')] || [];
  let observer = null, sweep = null, destroyed = false;
  let config = hpOptions(hpDefaults,settings);
  let u = 0.5, v = 0.5, previous = null, lastTick = null, entered = null;
  let rawV = v, pausedAt = null, contactX = 0, contactY = 0;
  let hoverId = null, activeId = null, locked = false, progress = 0;
  let sensor = null, detach = null, lastFrame = null, canAutoStart = true;
  const motion = [];
  let factor, motionState, trackingSince;
  resetMotion();
  const x = () => Math.round(left + width*u);
  const y = () => Math.round(top + height*v);
  const clamp = n => Math.max(0, Math.min(1,n));

  function snapshot() {
    return {x:x(), y:y(), hoverId, activeId, progress, gain:config.gain, dwellPaused:pausedAt !== null,
      mode:config.mode, effectiveGain:config.gain*factor, motionState};
  }

  function publish() {
    if (!onFrame) return;
    const s = snapshot();
    if (lastFrame && s.x === lastFrame.x && s.y === lastFrame.y &&
        s.hoverId === lastFrame.hoverId && s.activeId === lastFrame.activeId &&
        s.progress === lastFrame.progress && s.gain === lastFrame.gain &&
        s.dwellPaused === lastFrame.dwellPaused && s.effectiveGain === lastFrame.effectiveGain &&
        s.motionState === lastFrame.motionState && s.mode === lastFrame.mode) return;
    lastFrame = s;
    onFrame(s);
  }

  function cancel() {
    entered = null;
    progress = 0;
  }

  function deactivate(id) {
    if (id === null) return;
    const entry = entries.get(id);
    if (entry && entry.onDeactivate) entry.onDeactivate(id);
    if (onDeactivate) onDeactivate(id);
  }

  function transition(id) {
    if (id === hoverId) return;
    trackingSince = null;
    pausedAt = null;
    const old = hoverId, active = activeId;
    hoverId = id;
    activeId = null;
    locked = false;
    cancel();
    deactivate(active);
    if (onHoverChange) onHoverChange(id,old);
  }

  function unwatch() {
    if (observer) observer.disconnect();
    if (sweep !== null) clearInterval(sweep);
    observer = sweep = null;
  }

  function watch() {
    unwatch();
    let needsPoll = false;
    for (const item of entries.values()) {
      for (const node of item.sources) {
        const doc = node.ownerDocument;
        const Observer = doc && doc.defaultView && doc.defaultView.MutationObserver;
        if (Observer) {
          if (!observer) observer = new Observer(refreshTargets);
          observer.observe(doc,{subtree:true,childList:true,attributes:true});
        } else if (item.selector || 'isConnected' in node) needsPoll = true;
      }
    }
    // Ink nodes are not DOM nodes. Re-query their identity even while the gyro is idle.
    if (needsPoll) {
      sweep = setInterval(refreshTargets,200);
      if (sweep && sweep.unref) sweep.unref();
    }
  }

  function removeTarget(id) {
    const item = entries.get(id);
    if (!item || item.removing) return false;
    item.removing = true;
    for (const off of item.cleanups) off();
    try {
      if (hoverId === id) { transition(null); publish(); }
    } finally {
      entries.delete(id);
      watch();
    }
    return true;
  }

  function refreshTargets() {
    for (const item of entries.values()) {
      if (item.removing || !item.node) continue;
      const {node,selector,scope,id} = item;
      const current = selector ? scope.querySelector(selector) : node;
      if (!current || item.sources.some(source => source.isConnected === false) ||
          (current !== node && (node.entityId == null || current.entityId !== node.entityId))) {
        removeTarget(id);
        continue;
      }
      if (item.measureNode) {
        const old = item.box;
        try { item.box = item.measureNode(); }
        catch (error) {
          removeTarget(id);
          if (onError) onError(error);
          else throw error;
          continue;
        }
        const box = item.box;
        const moved = !old || !box || old.x !== box.x || old.y !== box.y ||
          old.width !== box.width || old.height !== box.height;
        // A moving or hidden control cannot borrow the head-motion grace period.
        if (id === hoverId && (!config.walkingMode || moved) &&
            (!item.contains(x(),y()) || (config.walkingMode && !item.contains(x(),rawY())))) {
          transition(null); publish();
        }
      }
    }
  }

  function addTarget(input, handlers = {}) {
    if (destroyed) throw new Error('Pointer destroyed');
    const target = typeof input === 'string' ? {...handlers,selector:input} : {...input,...handlers};
    const {selector,owner,measure} = target;
    const id = hpId(target.id === undefined ? selector : target.id);
    if (entries.has(id)) throw new TypeError('Duplicate target id: ' + id);
    const scope = target.root || root;
    if (selector !== undefined && (typeof selector !== 'string' || !selector.trim() ||
        !scope || typeof scope.querySelector !== 'function')) throw new TypeError('Expected selector and query root');
    const node = selector ? scope.querySelector(selector) : target.element;
    if (selector && !node) throw new Error('Target not mounted: ' + selector);
    const sources = [...new Set([node,owner].filter(Boolean))];
    if (sources.some(obj => typeof obj !== 'object' || obj.isConnected === false)) {
      throw new TypeError('Expected a mounted target or owner');
    }
    const item = {id,scope,selector,node:node || owner,sources,cleanups:[],onActivate:target.onActivate,
      onDeactivate:target.onDeactivate,onClick:target.onClick};
    if (node) {
      item.measureNode = () => hpMeasure(node,scope,rules,measure);
      item.box = item.measureNode();
      item.contains = (a,b,pad) => inBox(item.box,a,b,pad);
    } else {
      item.contains = regionFor(target);
    }
    const dispose = () => entries.get(id)?.dispose === dispose && removeTarget(id);
    item.dispose = dispose;
    entries.set(id,item);
    for (const obj of sources) item.cleanups.push(hpListen(obj,dispose));
    watch();
    return dispose;
  }

  function rawY() { return Math.round(top + height*rawV); }

  function hit(a,b) {
    for (const item of entries.values()) {
      if (!item.removing && item.contains(a,b)) return item.id;
    }
    const id = fallback ? fallback(a,b) : null;
    return id == null ? null : hpId(id);
  }

  function aim(now,priorTick=lastTick) {
    refreshTargets();
    const a = x(), b = y(), displayed = hit(a,b);
    if (!config.walkingMode) return transition(displayed);
    const raw = rawY(), measured = raw === b ? displayed : hit(a,raw);
    if (pausedAt !== null && now !== undefined && now-pausedAt > config.dwellGraceMs) transition(null);
    if (displayed !== null && displayed === measured) {
      transition(displayed);
      contactX = a;
      contactY = raw;
      if (pausedAt !== null && now !== undefined) {
        if (entered !== null) entered += now-pausedAt;
        pausedAt = null;
      }
      return;
    }
    // Never bridge another target. Padding only retains an existing activation.
    if (activeId !== null && priorTick !== null && config.dwellGraceMs && config.dwellMarginPx &&
        (displayed === null || displayed === activeId) && (measured === null || measured === activeId)) {
      const item = entries.get(activeId), pad = config.dwellMarginPx;
      const nearby = item ? item.contains(a,b,pad) && item.contains(a,raw,pad) :
        Math.hypot(a-contactX,raw-contactY) <= pad && Math.hypot(a-contactX,b-contactY) <= pad;
      if (nearby) {
        if (pausedAt === null) pausedAt = priorTick;
        if (now === undefined || now-pausedAt <= config.dwellGraceMs) return;
      }
    }
    transition(null);
  }

  function leave() {
    transition(null);
    resetMotion();
    rawV = v;
    lastTick = previous = null;
    publish();
  }

  function center() {
    resetMotion();
    u = v = rawV = 0.5;
    pausedAt = null;
    lastTick = previous = null;
    cancel();
    aim();
    publish();
  }

  function configure(patch) {
    const next = hpOptions(config,patch);
    if (sensor && next.frequency !== config.frequency) throw new Error('Stop before changing frequency');
    const activationChanged = config.activationDelayMs !== next.activationDelayMs;
    const resetTimer = config.autoClick !== next.autoClick || config.dwellMs !== next.dwellMs;
    const walkingChanged = ['walkingMode','verticalSmoothingMs','dwellGraceMs','dwellMarginPx']
      .some(k=>config[k] !== next[k]);
    const dampingChanged = config.adaptiveDamping !== next.adaptiveDamping ||
      (next.adaptiveDamping && Object.keys(next.damping).some(k=>config.damping[k] !== next.damping[k]));
    const modeChanged = config.mode !== next.mode;
    config = next;
    if (walkingChanged || dampingChanged || modeChanged) {
      resetMotion();
      rawV = v;
      previous = lastTick = null;
      if (pausedAt !== null) transition(null);
      cancel();
    }
    if (activationChanged || resetTimer) cancel();
    if (activationChanged && activeId !== null) {
      const old = activeId;
      activeId = null;
      deactivate(old);
    }
    publish();
  }

  function setMode(mode) {
    configure({mode});
    return mode;
  }

  function cycleMode() {
    const i = hpModeOrder.indexOf(config.mode);
    return setMode(hpModeOrder[(i+1)%hpModeOrder.length]);
  }

  function setTargets(list) {
    createHitTest(list);
    fallback = undefined;
    leave();
    for (const id of Array.from(entries.keys())) removeTarget(id);
    for (const item of list) addTarget(item);
  }

  function resetMotion() {
    motion.length = 0;
    trackingSince = null;
    factor = config.adaptiveDamping ? config.damping.maxGain : 1;
    motionState = config.adaptiveDamping ? 'moving' : 'fixed';
  }

  // Compare raw angular travel (radians) over time, before applying any gain.
  // Split the last third from the rest to distinguish braking from steady motion.
  function adapt(ms,dt,pitch,yaw) {
    const d = config.damping, windowMs = d.analysisWindowMs;
    const speed = Math.hypot(pitch,yaw);
    motion.push({start:ms-dt,end:ms,pitch,yaw,speed});
    const start = ms-windowMs, split = ms-windowMs/3;
    while (motion.length > 1 && motion[0].end <= start) motion.shift();
    let dx=0, dy=0, travel=0, recent=0, yawMs=0, pitchMs=0;
    for (const s of motion) {
      const from = Math.max(s.start,start), span = s.end-from;
      dx += span*s.yaw;
      dy += span*s.pitch;
      travel += span*s.speed;
      recent += Math.max(0,s.end-Math.max(from,split))*s.speed;
      yawMs += span*Math.sign(s.yaw);
      pitchMs += span*Math.sign(s.pitch);
    }
    const duration = ms-Math.max(start,motion[0].start);
    const net = Math.hypot(dx,dy); // milliradians
    const braking = duration >= windowMs*0.8 && travel > 0 &&
      recent/(windowMs/3) < 0.55*(travel-recent)/(duration-windowMs/3);
    // A fast turn releases immediately. Sustained slow movement must also
    // escape, but a short half-cycle of vertical bob should not unlock aim.
    // Test each axis independently so vertical oscillation cannot mask a slow pan.
    // A half-cycle can span the entire window but will brake near its crest.
    const directed = (Math.abs(yawMs) >= windowMs*0.99 && Math.abs(yaw)*windowMs >= 0.65*Math.abs(dx)) ||
      (Math.abs(pitchMs) >= windowMs*0.99 && Math.abs(pitch)*windowMs >= 0.65*Math.abs(dy));
    const turning = speed >= 1.5 || (!braking && (directed || (net >= 220 && net > 0.9*travel)));
    if (turning || hoverId === null) trackingSince = null;
    let desired = d.maxGain;
    motionState = 'moving';
    if (!turning && hoverId !== null) {
      if (trackingSince === null) trackingSince = ms-dt;
      const settled = activeId !== null && ms-trackingSince >= d.engageMs;
      desired = settled ? d.minGain : d.aimGain;
      motionState = settled ? 'steady' : 'aiming';
    } else if (!turning && braking) {
      desired = Math.max(d.aimGain,0.6*d.maxGain);
      motionState = 'slowing';
    }
    // Reach about 95% of the requested change over the configured interval.
    const interval = desired < factor ? d.engageMs : d.releaseMs;
    factor += (desired-factor)*(1-Math.exp(-3*dt/interval));
    if (Math.abs(desired-factor) < 0.0001) factor = desired;
  }

  // Motion and clock can be driven separately by a replay or a desktop simulator.
  function integrate(ms,pitch,yaw) {
    if (![ms,pitch,yaw].every(Number.isFinite) || (previous !== null && ms <= previous)) return false;
    const dt = previous === null ? 0 : ms - previous;
    previous = ms;
    if (dt > 0 && dt <= config.maxGapMs) {
      if (config.adaptiveDamping) adapt(ms,dt,Math.abs(pitch)>config.deadZone ? pitch : 0,
        Math.abs(yaw)>config.deadZone ? yaw : 0);
      const k = dt * config.gain * factor / 1000;
      if (Math.abs(yaw) > config.deadZone) u = clamp(u - config.horizontalGain*yaw*k);
      if (Math.abs(pitch) > config.deadZone) rawV = clamp(rawV - config.verticalGain*pitch*k);
      const tau = config.walkingMode ? config.verticalSmoothingMs : 0;
      // Elapsed time, not sample count, determines the filter response. A large
      // intentional displacement should not leave the cursor trailing behind.
      const delta = rawV-v;
      const catchUp = clamp((Math.abs(delta)-0.12)/0.08);
      if (!tau || catchUp === 1) v = rawV;
      else v += delta * (1-Math.exp(-dt/(tau*(1-catchUp))));
    } else {
      resetMotion();
      rawV = v;
    }
    return true;
  }

  function move(ms,pitch,yaw) {
    if (!integrate(ms,pitch,yaw)) return false;
    aim();
    return true;
  }

  function click(source,elapsedMs) {
    if (hoverId === null || pausedAt !== null) return null;
    const id = hoverId;
    locked = true;
    cancel();
    const entry = entries.get(id);
    if (entry && entry.onClick) entry.onClick(id,{source,elapsedMs,x:x(),y:y()});
    if (onClick) onClick(id,{source,elapsedMs,x:x(),y:y()});
    return id;
  }

  function confirm() {
    refreshTargets();
    const id = click('manual',0);
    publish();
    return id;
  }

  function tick(now) {
    if (!Number.isFinite(now)) return null;
    const prior = lastTick;
    if (prior !== null && (now < prior || now-prior > config.maxGapMs)) {
      if (pausedAt !== null) transition(null);
      cancel();
    }
    lastTick = now;
    aim(now,prior);
    let clicked = null;
    if (hoverId !== null && pausedAt === null) {
      if (entered === null) entered = now;
      const delay = activeId === null ? config.activationDelayMs : 0;
      if (activeId === null && now-entered >= delay) {
        activeId = hoverId;
        entered += delay;
        const entry = entries.get(activeId);
        if (entry && entry.onActivate) entry.onActivate(activeId);
        if (activeId !== null && onActivate) onActivate(activeId);
      }
      if (entered !== null && activeId !== null && config.autoClick && !locked) {
        const elapsed = now-entered;
        if (elapsed >= config.dwellMs) clicked = click('dwell',elapsed);
        else progress = elapsed/config.dwellMs;
      }
    }
    publish();
    return clicked;
  }

  function sample(ms,pitch,yaw) {
    if (!integrate(ms,pitch,yaw)) return false;
    const clicked = tick(ms);
    if (onReading) onReading(ms,clicked);
    return true;
  }

  function stop() {
    canAutoStart = false;
    const old = sensor, cleanup = detach;
    sensor = detach = null;
    try {
      if (cleanup) cleanup();
    } finally {
      try { if (old) old.stop(); }
      finally { leave(); lastFrame = null; }
    }
  }

  function fail(error) {
    stop();
    if (onError) onError(error);
    else throw error;
  }

  // Ink may issue another onShow when moving the same Page to an assistant
  // card, even without a matching onHide. Only the first show may opt in.
  function startOnShow() {
    if (destroyed) return null;
    if (canAutoStart) return start();
    stop();
    return null;
  }

  function start() {
    if (destroyed) throw new Error('Pointer destroyed');
    canAutoStart = false;
    if (sensor) return sensor;
    try {
      const opts = {frequency:config.frequency};
      if (!sensorFactory && typeof Gyroscope !== 'function') throw new Error('Gyroscope unavailable');
      const current = sensorFactory ? sensorFactory(opts) : new Gyroscope(opts);
      sensor = current;
      const read = () => {
        if (detach === cleanup && current.hasReading !== false) sample(current.timestamp,current.x,current.y);
      };
      const error = e => {
        if (detach === cleanup) fail(new Error(String(e && (e.message || e.error) || 'Gyroscope error')));
      };
      // Check subscription identity even if a factory returns the same device.
      const cleanup = () => {
        if (typeof current.removeEventListener === 'function') {
          current.removeEventListener('reading',read);
          current.removeEventListener('error',error);
        }
      };
      detach = cleanup;
      current.addEventListener('reading',read);
      current.addEventListener('error',error);
      current.start();
      return sensor;
    } catch (error) {
      fail(error);
      return null;
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    try { stop(); }
    finally {
      fallback = undefined;
      for (const id of Array.from(entries.keys())) removeTarget(id);
      unwatch();
    }
  }
  if (targets !== undefined) {
    createHitTest(targets);
    for (const item of targets) addTarget(item);
  }
  return {start,startOnShow,stop,destroy,sample,move,tick,confirm,center,leave,configure,
    addTarget,removeTarget,refreshTargets,setTargets,setMode,cycleMode,snapshot};
}
