# Rokid head pointer

English · [简体中文](README.zh-CN.md)

Version 0.3.1 and later use the [BSD Zero Clause License (0BSD)](LICENSE). You may use, modify and redistribute the toolkit, including in commercial and closed-source Agents, without an attribution requirement.

Use head rotation to move a cursor on a Rokid AIUI Page. The toolkit reports which target is under the cursor, when it becomes active and when to run an action. Manual confirmation is always available. Dwell clicks are opt-in. The host Page owns the visuals, actions and navigation.

## Try the three pointer modes

For the local preview, copy `rokid-head-pointer-0.4.0-preview.1.tgz` to your project root and run the following commands. You can also build the archive with `npm pack` from this checkout. The published 0.3.1 package lacks these APIs.

```sh
npm install -D ./rokid-head-pointer-0.4.0-preview.1.tgz
npx rokid-head-pointer init
npx rokid-head-pointer check
```

| Mode | Base gain | Walking filter and dwell tolerance | Adaptive damping |
| --- | --- | --- | --- |
| A · Walking | 0.60× | On | Off |
| B · Adaptive | 1.00× | Off | On |
| C · Combined | 1.00× | On | On |

```js
// At Page initialization
this.pointer = createHeadPointer({mode:'A', autoClick:true, dwellMs:1000});
// In the Page's own mode button or gesture handler
const mode = this.pointer.cycleMode(); // B, C, A, ...
this.setData({mode});
```

Use `pointer.setMode('C')` for direct selection or `pointer.configure({mode:'B', dwellMs:1200})` to also adjust timing. Read `mode`, `motionState` and `effectiveGain` from `snapshot()` or `onFrame`. The Page chooses the control and whether to save the selection. The two-button example already uses ArrowDown to toggle auto-click.

Omit `mode` to keep the previous defaults. The mode label follows the combination of `gain`, `walkingMode` and `adaptiveDamping`. Explicit options override the preset. An unmatched combination yields `null`, and cycling starts at A. Tuning values such as smoothing time and damping limits survive switches.

Changing modes keeps the position, registered targets, sensor subscription and click settings. It clears motion history and pending dwell. A target already clicked stays locked until exit. Selecting the same mode leaves progress intact.

## Add to an Agent

Use Node.js 22 or later for the CLI. From the root of an npm project containing `agent/app.json`, install the toolkit and initialize it. The official AIX CLI must be on PATH or installed in the project to pack an Agent.

```sh
npm install -D rokid-head-pointer
npx rokid-head-pointer init
npx rokid-head-pointer check
npm run build
```

Only `agent/lib/head-pointer.js` is generated inside the Agent. The module has no runtime dependencies. Add your event handlers and pointer visuals as shown below. The CLI leaves your page code and markup untouched.

| Command | Effect |
| --- | --- |
| `init [agent-dir]` | Generate the module, remember the path in `package.json` under `rokidHeadPointer.agentDir`, and append `rokid-head-pointer sync` to `prebuild` once. Keep the existing build or add an AIX pack command targeting `dist/agent.aix`. |
| `sync [agent-dir]` | Rebuild the module using the installed version and page positioning rules. Run manually if your build skips npm lifecycle hooks. |
| `check [agent-dir]` | Read-only check of the generated file, dependency and build hooks. Exits nonzero on missing, stale or inconsistent integration. It does not replace `aix check`. |
| `--version`, `--help` | Show the installed version or usage. |

The CLI looks for `agent/app.json` or `app.json` in the working directory. For a different layout, run `npx rokid-head-pointer init ./apps/glasses` from the project root. Configure one Agent per npm project. Keep its path inside the project. If running `init` without an installed dependency, follow it with `npm install` to install dependencies and refresh the lockfile. Review the changes to `package.json` and commit your lockfile.

**Upgrades.** Run `npm install -D rokid-head-pointer@latest` and `npx rokid-head-pointer sync`. Newly generated modules include an integrity stamp. Automatic sync refuses edited or older unstamped copies. Back up and review any edits before running `npx rokid-head-pointer init --update` to migrate a previous integration or `npx rokid-head-pointer sync --update` to replace an edited toolkit file. Even with this option the CLI refuses unrelated files.

**Manual integration.** A checkout still supports `node ../rokid-head-pointer/copy-to-agent.mjs ./agent` and its explicit `--update` flag. This command does not change npm scripts. A direct copy of [head-pointer.js](head-pointer.js) supports manual regions, DOM geometry and inline Ink positioning only. Bundlers can import from `rokid-head-pointer` with [TypeScript declarations](head-pointer.d.ts).

### Page wiring

Use the following logic in `agent/pages/index/index.js`. Draw the cursor at `x,y`, highlight the control named by `focus` and connect `onClick` to your own actions. The [two-button example](example/agent/pages/index) includes working WXML and WXSS.

```js
import { createHeadPointer } from '../../lib/head-pointer.js';

export default {
  data: { x: 240, y: 176, focus: '', action: '', error: '' },
  onLoad() {
    this.pointer = createHeadPointer({
      root: this,
      pagePath: 'pages/index/index',
      autoClick: false,
      activationDelayMs: 0,
      dwellMs: 1000,
      onActivate: id => this.setData({ focus: id }),
      onDeactivate: () => this.setData({ focus: '' }),
      onClick: (id, event) => this.setData({ action: id + '/' + event.source }),
      onFrame: ({ x, y }) => this.setData({ x, y }),
      onError: error => { this.paused = true; this.setData({ error: error.message }); }
    });
  },
  onReady() {
    this.pointer.addTarget('#left', { id: 'left' });
    this.pointer.addTarget('#right', { id: 'right' });
  },
  onShow() {
    this.visible = true;
    this.paused = !this.pointer.startOnShow();
  },
  onHide() { this.visible = false; this.pointer.stop(); },
  onUnload() { this.visible = false; this.pointer.destroy(); },
  onKeyUp(e) {
    if (e.code === 'Backspace') { this.onHide(); return; }
    if (!this.visible || e.code !== 'Enter') return;
    if (this.paused) {
      e.preventDefault();
      this.paused = !this.pointer.start();
      return;
    }
    if (this.pointer.confirm() !== null) e.preventDefault();
  }
};
```

### Sampling when upgrading to 0.2.2

Run the copy helper again with `--update` and change the direct `start()` in `onShow` to `startOnShow()`. Create the pointer once in `onLoad` and reuse it for the lifetime of that Page. Updating the module alone leaves any unconditional `start()` calls in the host app in effect.

- The first show can start the sensor. Subsequent shows stop sampling and return `null`, even when the host skips `onHide`. Stopping early or failing to start also prevents automatic retries. This guard tracks calls per instance. It cannot recognize a newly created card instance. If your app can launch directly as a card, wait for an explicit user action before calling `start()`.
- Release on Back and let the system process the key. Call `stop()` on hide or task completion and `destroy()` on unload. Stopping clears focus and dwell progress. Use `start()` for an explicit resume, consuming that key without confirming a target.
- In a nine-target test on RG-glasses, the card stayed paused on Back and reopening full screen did not resubscribe. After an explicit resume, a second Back released the gyroscope again. No active connection remained after display sleep.

## Register and release targets

Call `addTarget` after mounting, in `onReady` or a `setData` callback. A selector binds its first match. The selector string is the default ID. Unmounted selectors and duplicate IDs throw. The following separate example uses application-supplied actions.

```js
const dispose = pointer.addTarget('#play', {
  id: 'play',
  onActivate: id => highlight(id),
  onDeactivate: id => clearHighlight(id),
  onClick: (id, event) => play(event.source)
});

pointer.addTarget({ id: 'back', x: 20, y: 90, width: 140, height: 80 });
pointer.addTarget({ id: 'dot', x: 340, y: 130, radius: 40 });

dispose();
pointer.removeTarget('back');
```

- You can also pass `{id, selector}`, `{id, element}` or a manual region with an `owner`. The toolkit listens for `destroy` and `detached` on EventTarget or `on/off` owners. Call the disposer for plain objects without a lifecycle event.
- Removal clears focus, pending activation and dwell, and removes listeners. The returned disposer is idempotent and cannot remove a later registration with the same ID. When both local and global callbacks are supplied, both run.
- Browsers measure with `getBoundingClientRect()` relative to an element root when supplied. MutationObserver detects removal and replacement. Ink rechecks selector identity during hit tests and before confirmation, and polls every 200 ms when idle. Call `refreshTargets()` after layout changes if needed. Register a replacement node separately.
- `stop()` pauses sampling while retaining registrations. Call `destroy()` on unload to release the sensor, observers and timers. Initial `targets` remain compatible. `setTargets(list)` clears registrations and any custom resolver before installing manual regions.

### Positioning in Ink

In desktop Ink 0.22.0, [Entity](https://github.com/yodaos-project/AIUI/blob/main/documentation/3-api/framework/entity.en-US.md) exposes selectors and live dimensions, but no DOM-style position getter. The copy helper embeds simple positioning rules from app.wxss and page WXSS or .ink styles. For multiple pages, supply the `pagePath` declared in app.json. The library combines the current classes, inline styles, dimensions and ancestor scroll offsets. Coordinates do not need to be repeated in JS.

Use absolutely positioned boxes with explicit horizontal and vertical offsets in px or percentages and a root at the page origin. The example reuses its existing layout. Flow-based Flex/Grid placement, complex transforms, clipping, imports and media queries cannot be inferred generally in Ink. Use a custom `measure(node, root)` that returns `{x,y,width,height}` or `null`, or supply a manual region. Unresolvable required offsets throw. Zero-size nodes are temporarily ineligible.

## Timing

| Setting | Default | Effect |
| --- | --- | --- |
| `activationDelayMs` | 0 | Wait after entering a target before activating it. Zero means immediate. |
| `autoClick` | false | Enable one timed click per continuous stay. |
| `dwellMs` | 1000 | Positive delay from activation to the automatic click. |
| `maxGapMs` | 100 | A longer sample gap resets pending time and skips movement for that interval. |

These are separate examples of enabling and disabling dwell clicks. The first setting activates at 150 ms and clicks at 950 ms, on the first available sample at or beyond the threshold.

```js
this.pointer.configure({ autoClick: true, activationDelayMs: 150, dwellMs: 800 });
this.pointer.configure({ autoClick: false });
```

The first valid sample can start timing at the center. Changing targets, exiting, hiding or changing timing settings cancels pending time. Manual confirmation can click the currently hovered target before activation. After either kind of click, dwell stays locked until exit. A deliberate manual confirmation remains possible. No samples means no automatic clicks.

## Walking mode (opt in)

Use the preview above or the copy helper from this checkout. Avoid replacing the generated module with an older prebuild hook.

```js
this.pointer.configure({
  walkingMode: true, autoClick: true, dwellMs: 1000,
  verticalSmoothingMs: 90, dwellGraceMs: 150, dwellMarginPx: 12
});
```

Use the same options when creating the pointer. Set `walkingMode: false` for the original behavior (default). This mode does not detect steps or enable automatic clicks by itself.

- `verticalSmoothingMs` is the time constant of a vertical low-pass filter. Horizontal movement stays direct. To reduce lag on large turns, the filter catches up as the vertical difference grows from 12% to 20% of the movement height. Set it to zero to disable filtering.
- Only an already active target gets a grace period. Both the unfiltered aim and the displayed cursor must hit the same target to advance dwell. If either briefly slips into empty space, the highlight and progress can remain while `snapshot().dwellPaused` is true. No confirmation or automatic click is accepted during this pause. Returning resumes the previous progress without counting the interruption.
- `dwellGraceMs` starts at the last confirmed hit. `dwellMarginPx` limits the extra distance beyond the boundary in logical pixels. For a custom `hitTest`, distance is measured from the last confirmed aim. Use a side-effect-free function because it may run twice per sample. Set either limit to zero for strict exits. Another target, a larger excursion, removal or a timeout ends the visit. The existing sample gap limit still applies.

Tune on the intended device. Lower smoothing if turns feel delayed. Reduce the margin or grace interval for nearby buttons. The defaults are starting values for the 480 × 352 lab. In a synthetic four-second test at 100 Hz with ±34 px vertical motion at 2 Hz and a 26 px target radius, travel fell from 68 to 48 px peak-to-peak. Strict mode never clicked. Walking mode clicked once at 1770 ms after 1000 ms of valid dwell. Run `node --test test/walking.test.js` to reproduce it. This test does not establish real-world walking performance.

## Adaptive damping (source preview)

Disabled by default. Damping and walking mode work independently.

```js
this.pointer.configure({
  adaptiveDamping: true,
  damping: {
    maxGain: 1, aimGain: 0.3, minGain: 0.1,
    analysisWindowMs: 300, engageMs: 200, releaseMs: 50
  }
});
```

These damping parameters are also valid at creation. Partial updates preserve other damping settings. Use positive numbers with `minGain <= aimGain <= maxGain`. These values multiply the base `gain`. Read `effectiveGain` and `motionState` from `snapshot()` or `onFrame`, even when the coordinates stay still.

The tracker compares recent angular travel with the earlier part of the window before applying gain. States are `fixed` (disabled), `moving` (normal travel), `slowing` (braking outside targets), `aiming` (over a target) and `steady` (settled on an active target). A fast turn or sustained directional movement releases damping. The two response times approximate 95% of a gain change. Centering, stopping or a sensor gap clears motion history. Switching damping settings resets dwell progress.

For a comparison, use walking mode at gain 0.6, damping alone at gain 1, then both at gain 1. Set `autoClick` separately. In combined mode the walking hit checks use damped positions before and after vertical smoothing. Run `node --test test/damping.test.js` for synthetic replays. Slow deliberate motion and oscillation can look alike. Check unintended clicks and release delay on hardware.

## Coordinates and callbacks

- `bounds` defaults to `{ left: 0, top: 0, width: 480, height: 352 }`. Width and height are movement spans. Position is rounded to logical pixels, including the endpoints. Inset bounds by the cursor radius if the entire cursor must remain visible.
- Circles use center coordinates and include the radius. Rectangles start at the top left and exclude the right and bottom edges. The first matching target wins. IDs are unique nonempty strings or finite numbers, including 0. A miss returns `null`.
- A custom `hitTest(x,y)` returns an ID or null and is consulted after dynamic targets. `createHitTest(targets)` builds a reusable resolver.
- `onHoverChange(id, previous)` reports entry, switching and exit immediately. `onActivate(id)` and `onDeactivate(id)` indicate delayed focus and loss of focus. `onClick(id,{source,elapsedMs,x,y})` reports `manual` or `dwell`. The elapsed value excludes activation delay.
- `snapshot()` and `onFrame(state)` expose `x, y, hoverId, activeId, progress, mode, gain, effectiveGain, motionState, dwellPaused`. Dwell progress runs from 0 toward 1 and clears on a click. Throttle rendering for expensive pages. `onReading(ms, clickedId)` reports every accepted sample, with a non-null ID only for an automatic click.
- `start()` subscribes to the host Gyroscope, `stop()` detaches and clears focus, `center()` recenters, `leave()` clears the current visit and `confirm()` returns the clicked ID or null. Supply `onError` to handle unavailable sensors and startup failures.
- `configure()` accepts the timing settings and `gain` (1), `horizontalGain` (1.5), `verticalGain` (2), `deadZone` (0.015 rad/s) and `frequency` (60 Hz requested, change while stopped). X-axis rotation drives vertical movement and Y-axis rotation drives horizontal movement. Both are inverted. Relative tracking can drift.

## Test without glasses

Use `sample(timestampMs, pitchRadPerSec, yawRadPerSec)` for each reading, including stationary readings. Use strictly increasing timestamps. For a simulator with independent clocks, call `move(ms,pitch,yaw)` for motion and `tick(nowMs)` for dwell. Do not mix these with the live sensor. Node 22+ runs tests without installing any dependencies. The AIX commands use the official CLI.

```powershell
cd rokid-head-pointer
npm test
node copy-to-agent.mjs ./example/agent --update
aix check ./example/agent
node -e "require('node:fs').mkdirSync('dist',{recursive:true})"
aix pack ./example/agent -o ./dist/example.aix
```

The example starts in manual mode. ArrowDown toggles automatic clicks and ArrowUp recenters. It uses 150 ms activation and 800 ms dwell. A separate nine-point test Agent uses immediate activation and 1000 ms dwell. Its scoring and targets stay in the lab.

Motion follows the mapping in [Lens Navigator HeadMotion](https://github.com/error0327/rokid-browser/blob/e24e9bb86c0d5864cd598d2e20e95c8a8f6a4833/app/src/main/java/de/baumann/browser/view/HeadMotion.java). See also [AIUI Gyroscope](https://github.com/yodaos-project/AIUI/blob/main/documentation/3-api/device/gyroscope.en-US.md).

## Desktop integration tests

With Chrome installed, run `npm install --no-save --package-lock=false playwright @yodaos-pkg/ink@0.22.0` and then `npm run test:desktop`. These optional tools stay outside the Agent. The tests check a moving DOM control, then simulate head movement in the Ink preview, unmount a button mid-dwell and register its replacement. The screenshot is written to `dist/ink-test.png`. These tests do not contact glasses.

## RG-glasses check for 0.2.1

Some Ink devices expose dimensions but lack `Entity.matches()`. For these devices the toolkit matches simple class, ID and tag rules from live attributes and uses the page’s `querySelectorAll()` for complex rules. Run the copy helper again to update existing Agents.

A temporary two-button page on RG-glasses used scripted samples to verify delayed activation, manual confirmation, cancellation during removal and explicit registration of a replacement node. In a separate run, the right button covered the initial pointer position. Real gyroscope readings activated it and produced one click after 801 ms of a configured 800 ms dwell. The sensor was released on cleanup. A separate wear test hit all nine targets in order using head movement and one-second dwell, with no extra clicks. This run did not measure long-term drift or temple gestures.
