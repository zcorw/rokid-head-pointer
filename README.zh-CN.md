# Rokid 头部指针工具包

[English](README.md) · 简体中文

自 0.3.1 版起，本工具包采用 [BSD 零条款许可证（0BSD）](LICENSE)。你可以使用、修改和再分发本工具包，包括将其用于商业和闭源 Agent，无需署名。

在 Rokid AIUI 页面内转头移动指针。工具包负责判断指向哪个控件、何时激活、何时触发点击。默认只支持手动确认，可以按需开启停留自动点击。页面负责绘制指针、显示高亮、执行操作和导航。

## 试用三种指针模式

将本地预览包 `rokid-head-pointer-0.4.0-preview.1.tgz` 复制到项目根目录后执行以下命令。也可在当前源码目录运行 `npm pack` 生成安装包。npm 已发布的 0.3.1 版尚未包含这些接口。

```sh
npm install -D ./rokid-head-pointer-0.4.0-preview.1.tgz
npx rokid-head-pointer init
npx rokid-head-pointer check
```

| 模式 | 基础灵敏度 | 行走防抖和停留容错 | 自适应阻尼 |
| --- | --- | --- | --- |
| A 行走 | 0.60× | 开 | 关 |
| B 阻尼 | 1.00× | 关 | 开 |
| C 组合 | 1.00× | 开 | 开 |

```js
// 页面初始化
this.pointer = createHeadPointer({mode:'A', autoClick:true, dwellMs:1000});
// 在页面自己的模式按钮或手势处理函数中调用
const mode = this.pointer.cycleMode(); // B、C、A，依次循环
this.setData({mode});
```

用 `pointer.setMode('C')` 直接选择，也可通过 `pointer.configure({mode:'B', dwellMs:1200})` 同时调整停留时间。从 `snapshot()` 或 `onFrame` 读取当前模式 `mode`、运动状态 `motionState` 和实际灵敏度 `effectiveGain`。由页面决定切换方式和是否保存选择。双按钮示例中的下滑手势已用于开关自动点击。

省略 `mode` 时沿用原有默认设置。模式标签由 `gain`、`walkingMode` 和 `adaptiveDamping` 三项共同决定。显式参数优先于预设。三项与任何预设都不匹配时返回 `null`，首次循环切换进入 A。平滑时间、阻尼上下限等调节参数跨模式保留。

切换模式保留指针位置、已注册目标、传感器订阅和点击设置，清空运动历史及未完成的停留进度。已点击的目标仍需移开才能再次自动点击。重复选择当前模式会保留进度。

## 接入其他 Agent

CLI 需要 Node.js 22 或更高版本。在包含 `agent/app.json` 的 npm 项目根目录执行以下命令。若要打包 Agent，请先在项目中安装官方 AIX CLI，或确保 PATH 中有 `aix`。

```sh
npm install -D rokid-head-pointer
npx rokid-head-pointer init
npx rokid-head-pointer check
npm run build
```

Agent 内只生成一个无运行时依赖的 `agent/lib/head-pointer.js`。CLI 会保留页面代码和模板。请按下方示例接入事件处理和指针显示。

| 命令 | 作用 |
| --- | --- |
| `init [agent-dir]` | 生成模块，将路径写入 `package.json` 的 `rokidHeadPointer.agentDir`，并将 `rokid-head-pointer sync` 追加到 `prebuild`，重复执行不会重复添加。保留原有构建命令，缺少时添加输出到 `dist/agent.aix` 的 AIX 打包命令。 |
| `sync [agent-dir]` | 根据已安装版本和页面定位规则重新生成模块。如果构建流程跳过 npm 生命周期脚本，请手动执行。 |
| `check [agent-dir]` | 只读检查生成文件、依赖声明和构建脚本。缺失、过期或配置不一致时返回非零退出码。Agent 本身仍需通过 `aix check` 检查。 |
| `--version`、`--help` | 查看已安装版本或用法。 |

CLI 默认查找当前目录中的 `agent/app.json` 或 `app.json`。如果目录不同，在项目根目录执行 `npx rokid-head-pointer init ./apps/glasses`。每个 npm 项目配置一个 Agent，目录须位于项目内。如果执行 `init` 前没有安装依赖，请再运行 `npm install` 安装依赖并更新锁文件。检查 `package.json` 的改动并提交锁文件。

**升级。** 运行 `npm install -D rokid-head-pointer@latest`，再执行 `npx rokid-head-pointer sync`。新版生成的模块带有校验值。自动同步会拒绝覆盖手工修改过的副本和没有校验值的旧版副本。先备份并检查改动，再用 `npx rokid-head-pointer init --update` 迁移旧项目，或用 `npx rokid-head-pointer sync --update` 替换改过的工具包副本。即使使用该选项，CLI 也会拒绝覆盖无关文件。

**手动接入。** 克隆仓库后仍可使用 `node ../rokid-head-pointer/copy-to-agent.mjs ./agent` 和显式的 `--update` 参数。该命令不修改 npm 脚本。直接复制 [head-pointer.js](head-pointer.js) 仅支持手动区域、浏览器原生测量和 Ink 内联定位。使用打包工具的项目可直接从 `rokid-head-pointer` 导入，附有 [TypeScript 声明](head-pointer.d.ts)。

### 在页面中接入

以下代码用于 `agent/pages/index/index.js`。用 `x,y` 绘制指针，用 `focus` 高亮控件，将 `onClick` 换成项目自身的操作。[双按钮示例](example/agent/pages/index)包含完整 WXML 和 WXSS。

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

### 升级到 0.2.2 后的采样控制

重新运行复制脚本并加上 `--update`，然后将页面 `onShow` 中直接调用的 `start()` 改为 `startOnShow()`。每次 `onLoad` 只创建一个指针，整个页面生命周期都复用它。已有项目只更新库文件，仍在每次显示时调用 `start()`，就仍会主动开启采样。

- 首次显示允许启动。后续显示会停止采样并返回 `null`，即使宿主没有先触发 `onHide`。提前停止或启动失败后也不会自动重试。该方法依据实例的调用顺序工作，无法识别新建的卡片实例。若应用可以直接在卡片中首次加载，请等到用户明确操作后再调用 `start()`。
- 返回时释放传感器，并让系统继续处理返回键。隐藏页面或完成任务时调用 `stop()`，卸载时调用 `destroy()`。停止会清除高亮和停留进度。单击继续时调用 `start()`，这次按键仅用于恢复。
- RG-glasses 九点应用实测，第一次返回后卡片保持暂停，再打开全屏也没有重新订阅。单击继续后再次返回，系统再次释放陀螺仪，息屏后没有活动连接。

## 注册和移除目标

在节点已挂载的 `onReady` 或 `setData` 回调中调用 `addTarget`。选择器匹配第一个节点。未指定 ID 时以选择器字符串作为 ID，节点尚未挂载或 ID 重复时抛错。下面是独立用法示例，其中动作函数由应用提供。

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

- 也可以传 `{id, selector}`、`{id, element}` 或在手动区域加上 `owner`。工具包监听对象的 `destroy` 和 `detached` 事件，支持 EventTarget 和带 `on/off` 的事件对象。无生命周期事件的普通对象需调用返回的注销函数。
- 注销时取消激活和自动点击计时、清除焦点并移除监听。注销函数可重复调用，不会误删之后注册的同名控件。局部和全局回调都设置时，两者都会执行。
- 浏览器用 `getBoundingClientRect()` 读取实际矩形。传入元素作为 `root` 时使用相对于根的坐标。MutationObserver 检测移除或替换。在 Ink 中，每次检测命中及确认前重新查询原节点的身份，空闲时每 200 ms 检查一次。可在布局更新回调中主动调用 `refreshTargets()`。同名新节点需重新注册。
- `stop()` 暂停采样，保留注册以便恢复。`destroy()` 用于卸载，释放传感器、监听和轮询。旧版 `targets` 初始化参数仍兼容。调用 `setTargets(list)` 会清空原注册和自定义命中检测，适用于整批替换手动区域。

### Ink 的坐标来源

官方 Ink 0.22.0 电脑运行时的 [Entity](https://github.com/yodaos-project/AIUI/blob/main/documentation/3-api/framework/entity.md) 有选择器和实时宽高，没有浏览器式位置接口。复制脚本会读取 app.wxss、页面 wxss 或 .ink 的 style，提取简单选择器定位规则并写入副本。多页项目要传与 app.json 一致的 `pagePath`。无需在 JS 中再填写按钮位置。工具在运行时读取当前 class、内联样式、宽高和祖先滚动量。

支持以页面原点为基准，使用绝对定位、明确的左右和上下偏移量（px 或百分比）的矩形。示例直接复用了页面原有布局。无法从此接口通用推断 Flex/Grid 自动排版、复杂变换、层叠裁剪、导入样式和媒体查询。此类目标请显式提供 `measure(node, root)` 返回 `{x,y,width,height}` 或 `null`，或者使用手动区域。无法解析的必要偏移会报错，宽高为零时暂不命中。

## 时间设置

| 配置 | 默认值 | 作用 |
| --- | --- | --- |
| `activationDelayMs` | 0 | 指向控件后等待多久激活，0 表示立即激活。 |
| `autoClick` | false | 是否在连续停留时自动点击一次。 |
| `dwellMs` | 1000 | 激活后再等待多久触发点击，须大于 0。 |
| `maxGapMs` | 100 | 采样间隔超过此值时重新计时，并忽略该段位移。 |

以下两行分别演示开启和关闭，使用时按需选择。第一行会在指向后 150 毫秒激活，再等待 800 毫秒，总计 950 毫秒后在首个满足条件的样本触发点击。

```js
this.pointer.configure({ autoClick: true, activationDelayMs: 150, dwellMs: 800 });
this.pointer.configure({ autoClick: false });
```

初始位置在中心，首个有效样本即可开始计时。切换目标、移出、隐藏页面或调整时间配置会取消待触发的点击。手动确认可在激活前点击当前指向的目标。手动或自动点击之后，须先移开才会再次自动点击，仍可主动手动确认。没有新样本时不会自动点击。

## 行走模式（按需开启）

使用上面的预览包或本仓库的复制脚本生成模块，避免旧版 prebuild 脚本覆盖新模块。

```js
this.pointer.configure({
  walkingMode: true, autoClick: true, dwellMs: 1000,
  verticalSmoothingMs: 90, dwellGraceMs: 150, dwellMarginPx: 12
});
```

初始化时也可传入以上参数。设置 `walkingMode: false` 恢复原有行为，默认关闭。此模式不会检测步数，也不会自行开启自动点击。

- `verticalSmoothingMs` 是纵向低通滤波的时间常数。横向保持直接跟随。上下位置偏差从移动高度的 12% 增至 20% 时，指针逐渐加快跟随，降低大幅转头时的滞后。设为 0 关闭滤波。
- 只有已激活的目标享有宽限。原始位置和屏幕指针都命中同一目标时才累计停留。任一位置短暂滑到空白处时，可保留高亮和进度，此时 `snapshot().dwellPaused` 为真。暂停期间禁止手动确认和自动点击。回到目标后继续计时，越界时间不计入停留。
- `dwellGraceMs` 从上次有效命中开始计算。`dwellMarginPx` 表示目标边界以外可容忍的逻辑像素数。自定义 `hitTest` 按距上次有效指向点的距离计算，每帧可能查询两次，函数应避免副作用。任一容差设为 0 即恢复严格移出。指向其他目标、偏离过远、目标销毁或超时都会结束当前指向。原有的采样间隔限制仍然生效。

默认参数是针对 480 × 352 测试页的起点。转头迟滞时可缩短平滑时间，按钮密集时可缩小容差或缩短宽限。用半径 26 px 的目标、上下各 34 px 的 2 Hz 纵向摆动，在 100 Hz 下模拟 4 秒，指针峰峰值从 68 px 降至 48 px。原模式未点击，行走模式在 1770 毫秒时累计有效停留 1000 毫秒并点击一次。运行 `node --test test/walking.test.js` 可复现。实际佩戴效果仍需验证。

## 自适应阻尼（源码预览）

默认关闭。阻尼和行走模式可以独立开关。

```js
this.pointer.configure({
  adaptiveDamping: true,
  damping: {
    maxGain: 1, aimGain: 0.3, minGain: 0.1,
    analysisWindowMs: 300, engageMs: 200, releaseMs: 50
  }
});
```

以上为默认参数，初始化时也可传入。更新部分阻尼参数会保留其余设置。各值须为正数，并满足 `minGain <= aimGain <= maxGain`。三个倍率均与基础灵敏度 `gain` 相乘。通过 `snapshot()` 或 `onFrame` 读取实际灵敏度 `effectiveGain` 和状态 `motionState`，坐标不变时也会更新。

算法使用尚未乘以灵敏度的角速度，比较时间窗口前后两段的角位移。状态包括 `fixed`（阻尼关闭）、`moving`（移动）、`slowing`（目标外减速）、`aiming`（瞄准目标）、`steady`（已在激活目标上稳定停留）。快速转头或持续朝同一方向移动可解除阻尼。两个响应时间表示完成约 95% 的灵敏度变化所需的毫秒数。回中、停止采样或采样中断会清除运动历史。切换阻尼设置会重置停留进度。

对比时可依次使用 0.6 倍行走模式、1 倍基础灵敏度的纯阻尼模式和 1 倍基础灵敏度的组合模式。自动点击通过 `autoClick` 单独开启。组合模式在阻尼生效后分别检查纵向平滑前后的位置。运行 `node --test test/damping.test.js` 回放模拟输入。缓慢转头和周期性摆动可能相似，误触和脱离延迟仍需真机验证。

## 坐标和回调

- `bounds` 默认为 `{ left: 0, top: 0, width: 480, height: 352 }`。宽高表示移动跨度。坐标四舍五入到逻辑像素，两端均可到达。若要求整个指针始终可见，按指针半径向内缩小边界。
- 圆形用圆心坐标，包含圆周。矩形用左上角坐标，排除右边界和下边界。重叠时按数组顺序取第一个。ID 为不重复的非空字符串或有限数字，支持 0。未命中返回 `null`。
- 自定义 `hitTest(x,y)` 返回 ID 或 null，在已注册区域都未命中时调用。`createHitTest(targets)` 可生成可复用的命中检测函数。
- `onHoverChange(id, previous)` 即时报告进入、切换和离开。`onActivate(id)` 与 `onDeactivate(id)` 通知激活和失活。`onClick(id,{source,elapsedMs,x,y})` 区分 `manual` 手动点击与 `dwell` 停留点击。计时值不含激活前的等待。
- `snapshot()` 与 `onFrame(state)` 提供 `x, y, hoverId, activeId, progress, mode, gain, effectiveGain, motionState, dwellPaused`。自动点击进度从 0 逐渐接近 1，点击后清零。复杂页面可限制渲染频率。`onReading(ms, clickedId)` 上报每个有效样本，仅自动点击时 ID 非空。
- `start()` 订阅宿主陀螺仪，`stop()` 释放并清空焦点，`center()` 回中，`leave()` 清除本次指向状态，`confirm()` 返回点击的 ID 或 null。用 `onError` 处理无传感器或启动失败。
- `configure()` 支持上述时间设置和 `gain`（1）、`horizontalGain`（1.5）、`verticalGain`（2）、`deadZone`（0.015 rad/s）和 `frequency`（请求 60 Hz，停止后修改）。绕 X 轴旋转控制纵向，绕 Y 轴旋转控制横向，两个方向均取负。相对跟随可能出现漂移。

## 脱离眼镜测试

用 `sample(timestampMs, pitchRadPerSec, yawRadPerSec)` 逐条输入样本，静止时也要输入，时间戳须严格递增。若模拟器使用独立时钟，用 `move(ms,pitch,yaw)` 输入位移，用 `tick(nowMs)` 推进计时。勿与实际传感器同时驱动。Node 22+ 无需安装依赖即可运行测试，AIX 命令使用官方 CLI。

```powershell
cd rokid-head-pointer
npm test
node copy-to-agent.mjs ./example/agent --update
aix check ./example/agent
node -e "require('node:fs').mkdirSync('dist',{recursive:true})"
aix pack ./example/agent -o ./dist/example.aix
```

双按钮示例默认手动确认，ArrowDown 切换自动点击，ArrowUp 回中。示例等待 150 毫秒激活，再停留 800 毫秒点击。独立的九点测试项目使用立即激活和 1000 毫秒停留，靶点和计分逻辑保留在项目内部。

运动映射参考 [Lens Navigator HeadMotion](https://github.com/error0327/rokid-browser/blob/e24e9bb86c0d5864cd598d2e20e95c8a8f6a4833/app/src/main/java/de/baumann/browser/view/HeadMotion.java)。另见 [AIUI 陀螺仪](https://github.com/yodaos-project/AIUI/blob/main/documentation/3-api/device/gyroscope.md)。

## 桌面集成测试

电脑装有 Chrome 时，执行 `npm install --no-save --package-lock=false playwright @yodaos-pkg/ink@0.22.0`，再执行 `npm run test:desktop`。这些可选依赖不会进入 Agent。测试先验证浏览器中移动的控件，然后在 Ink 预览中模拟头动，验证停留期间卸载控件及同名新节点重新注册。截图保存在 `dist/ink-test.png`。测试不连接眼镜。

## 0.2.1 真机验证

部分 Ink 设备可读取尺寸，但没有 `Entity.matches()`。工具包会根据实时属性匹配简单的类名、ID 和标签规则，复杂规则使用页面的 `querySelectorAll()`。已有 Agent 需要重新运行复制脚本更新。

在 RG-glasses 的临时双按钮页面上，预设采样验证了延迟激活、手动确认、移除控件时取消计时和新节点重新注册。另一次测试将右侧按钮移到指针初始位置，使用真实陀螺仪数据激活，设定停留 800 毫秒，实测 801 毫秒点击一次。清理时已释放传感器。另一次九点佩戴测试中，通过头动和一秒停留依次命中全部九个目标，没有多余点击。本轮未测长期漂移或镜腿手势。
