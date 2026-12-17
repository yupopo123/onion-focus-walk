# 葱星漫步开发指南

[首页](README.md) · [玩家规则](GAMEPLAY.md) · [AI 接手约定](AGENTS.md)

本文对应 v3.0 的运行代码，基线提交 `132b4ad`。拿到 ZIP 也可以完整开发，不需要 Git 历史。部分文件头、类名与存档键还保留 v2 命名。

## 1. 启动与定位

在项目根目录执行 [README 的启动命令](README.md#在本机打开)。用 HTTP 打开页面，保留相对路径。没有构建、环境变量、包管理器或数据库依赖。Python 3 仅用于本地预览，也可以换成已有静态服务器。

打开浏览器开发者工具。在控制台执行以下只读检查，能看到当前版本实际加载的地图、会话状态和手帐数量。

```js
// 仅查看运行状态，不改动存档。
console.log(window.__onionWalk.getActiveContinent().name,
  window.__onionWalk.session.active,
  window.__onionWalk.state.postcards.length)
```

新浏览器首次加载应得到「繁奕大陆」、`false` 和 `0`。如果没有 `window.__onionWalk`，先看控制台首个错误，再看网络面板中 `app.js` 和四个导入模块的状态码、大小写与响应类型。纯静态托管要能直接返回 JS 和 JPG，不能把缺失文件统一重定向成首页。

## 2. 从要改的行为找代码

| 想改的地方 | 入口与职责 |
| --- | --- |
| 页面布局、按钮或弹层 | [index.html](index.html) 定义节点。[styles.css](styles.css) 管理沙盘叠层、沉浸态、抽屉、翻面和窄屏。改 ID 时查 `_cacheDom` 和 `_bindEvents` |
| 计时、路线规划、进度条、结算、手帐 | [app.js](app.js) 的 `OnionWalkV2` 负责协调。`DOMContentLoaded` 后依次读取存档、缓存 DOM、初始化场景、绑定事件、渲染 |
| 地图、角色、奇遇条件、门槛 | [data/worldview.js](data/worldview.js) 导出 `CONTINENTS`、`ENCOUNTERS`、`TRAVELERS`、`BUDDIES`、`COLLECTOR_TIERS`、`STAR_RANKS` 等 |
| 沙盘、镜头、寻路、角色和天气 | [scene/diorama25d.js](scene/diorama25d.js) 的 `OnionDiorama25D`。`_init3DWorld` 是应用里的历史方法名，当前场景使用图片、DOM、SVG 与 Canvas |
| 规划地图、明信片和月历章 | [ui/cartography.js](ui/cartography.js) 中的 `drawCartographicMap`、`drawLandmarkLinocut` 和 `drawStampCanvas` |
| 环境声、标尺与盖章声 | [audio/soundscape.js](audio/soundscape.js) 的 `SoundscapeEngine`。Web Audio 合成六轨，`updateSpatial` 根据位置、声源和天气调整增益。首次播放需要用户操作 |
| 图像与独立窗口设置 | [assets/](assets/) 有星球总览、五张地图和 SVG 图标。[manifest.json](manifest.json) 配置独立窗口，仓库没有 Service Worker |

## 3. 从出发到收卡

1. **规划**　`RULER_SLOTS` 共 26 档。`plannedSeconds` 为 0 时是自由逛岛，为 15 时是体验档，其余是 300 到 7200 秒。`_updatePlannerRouteView` 算里程、画路线并缓存站点点击区域。点站时立即更新 `continentProgress` 并保存。
2. **计时**　`startFocusSession` 重置本次会话。`_tickSession` 每 200 毫秒刷新，`_getElapsed` 用实际时间差加上暂停前已累计的秒数。`togglePause` 同时控制引导行走。开始、继续、唤醒后分别约 2.6、2.2、3.6 秒收起控制栏。
3. **移动**　倒计时沿环线自动走。自由模式接受点路引导，行走过程中由场景的 `_stepGuidedWalk` 逐帧推进，`onProgress` 累加里程，`onArrive` 写回环线位置。抵达后停 5 秒再自动走。计时器不能在引导期间覆盖当前位置，否则人物会不断回弹。
4. **生成**　`finishSession` 停表，按终点最近站点和当前氛围生成 `pendingPostcard`。`_renderSettlementModal` 绘制正反面。`downloadPostcardPng` 另建 Canvas 输出 920 × 760 图片，不写账。
5. **入账**　`collectPostcard` 累加时间、里程、葱能和单次最佳，收录结算偶遇，将精简卡片插入 `postcards` 首位，清空待收卡并保存。`_reopenPostcard` 按 `encounterId` 补回内容，旧卡关闭时不会重复入账。

### 时间与里程的两套口径

| 项目 | 普通计时及自由逛岛 | ⚡ 体验 |
| --- | --- | --- |
| 卡片分钟 `durationMins` | 有效秒数除以 60，四舍五入，至少 1 | 有效秒数直接四舍五入成分钟，至少 1 |
| 累计秒数 `creditedSec` | 有效秒数四舍五入，至少 60 | 卡片分钟乘 60 |
| 距离 | 自动按每分钟 0.11 公里。引导时按走过的路网长度占环线长度的比例折算 | 15 秒走 1.8 公里，距离封顶 |
| 葱能 | 每张卡的分钟数乘 10 | 同左 |

结算里程至少 0.1 公里，保留两位小数。月统计累加卡片分钟，星阶和大陆门槛按 `totalFocusSec` 除以 60 向下取整。雷暴岛还接受 `bestSingleSessionSec >= 2700`。例如提前在 100 秒收工，月历记 2 分钟、葱能加 20，累计秒数加 100。

### 偶遇为何可能不同

- 街边由 `_refreshVisibleNpcs` 按地图、时段与天气筛选。每站只放首个符合条件的角色。点击或接近触发问候时可直接解锁图鉴，不必等到收卡。
- 结算由 `_pickEncounter` 另选。暂停过有 45% 概率优先选严丽，其余按条件筛选并优先未收录项。`long_focus` 看卡片分钟是否至少 45。夜间、晨昏或非晴天气使用金色邮戳。
- `followRealTime` 在初始化和手动同步时取设备时钟。天气和季节由本地选项控制。界面、沙盘明暗和偶遇判断各有时段边界，改动时要一起检查。

## 4. 存档兼容

`localStorage` 的键为 `onion_focus_walk_v2_state`。协议、主机或端口变化都会隔离存档。测试请另开浏览器配置，不要清空使用者的站点数据。

| 数据 | 位置与注意事项 |
| --- | --- |
| 偏好 | `state` 保存当前地图、装扮、天气、分类、目标、守护和全解锁。声音开关和混音音量属于本次运行 |
| 进度 | `continentProgress[地图 ID]` 是环线进度，范围为 0 到 1，走满一圈回到 0。另存 `visitedStops`、`unlockedEncounters` |
| 累计值 | `totalFocusSec`、`bestSingleSessionSec`、`totalDistanceKm`、`totalEnergy` 与卡片同时更新 |
| 卡片 | `postcards` 按新到旧保存。日期用本机日历，保留 `startT`、`endT`、地标、邮戳与 `encounterId`，不存完整画面或逐帧路径 |
| 临时值 | `session`、`pendingPostcard`、引导路径和缩略图缓存都在内存。刷新不能续计时，未收卡也无法恢复 |

`loadState` 合并默认字段，并单独合并 `continentProgress`。解析失败会回到默认值。`saveState` 遇到存储受限时会静默失败，确认持久化必须刷新后回读。新增字段要兼容旧卡缺字段的情况，改动或删除已有 ID 前要同时处理历史引用。目标和分类来自用户输入，部分历史列表仍以 `innerHTML` 拼接。新增展示优先使用 `textContent`，接入外部数据前先处理这处风险。

## 5. 改地图、角色或动效

### 道路有两种用途

`roadGraph.nodes` 是节点名到 `[x, y]` 的字典，坐标以底图左上角为原点，宽高分别按 0 到 100 计。`edges` 中每一串节点的相邻两点构成双向边。`tour` 是另排的自动巡游顺序，允许重复经过路口，末尾会连回首点。

- **正常巡游**　`buildRoadNetwork` 通过 `buildFilletedPolyline` 给拐角做小圆角。站点的 `nodeId` 映射到它在 `tour` 首次出现的弧长比例。`_computeSegmentData` 取 3 到 7 个连续站点，插值更新游标。
- **点击寻路**　`screenToDioramaPct` 反算镜头坐标。`_projectPointToRoad` 投影到道路，`_dijkstra` 选最短路径。`walkToStop` 和 `walkToRoadNear` 共用引导逻辑。沉浸时轻点空白只唤醒控制，不能顺带重定向。
- **规划与回看**　`buildMapTourLoop` 将同一份 `tour` 投影到水彩地图，再用 `stopArcTs` 对齐站点。规划线最多预览 0.98 圈。历史卡按起终点重绘，无法精确还原自由绕行与多圈轨迹。

### 常见变更的最小范围

| 变更 | 一起检查 |
| --- | --- |
| 加地标或修一条路 | 对照底图调整 `nodes`、`edges`、`tour` 与 `stops`。核对 `nodeId`、`x/y` 与站点顺序，检查引用 `stopIdx` 的偶遇，以及 `kind` 对应的版画邮戳 |
| 加大陆 | 补原画、`planetPin`、`unlockMinutes`、`loopKm`、`lights`、`emitters`、`soundPreset`、路网与默认进度。在 `CONTINENT_MAPS` 补绘地图，避免沿用繁奕的轮廓 |
| 加偶遇 | 在 `ENCOUNTERS` 分配稳定 ID，填写地图、站点序号、条件、故事与寄语。检查同站已有角色、街边排序、结算抽取、图鉴和旧卡回看 |
| 做局部微动画 | 参考 `_buildDom`、`loadContinent`、`_loop`。让局部效果随沙盘缩放平移，避开道路、角色和点击区域。换图时清理旧效果，复用现有帧循环 |

五张大陆图共享 16∶9 舞台，先量原文件再定位。亚瓦原图为 2752 × 1536，其余五张 JPG 为 2048 × 1152。宽度小于 768 像素时跟拍为 1.55 倍，其余为 1.82 倍。缩放范围为 1 到 2.65 倍。窄屏会裁切，需单独检查标签、抽屉和控制栏。

## 6. 提交前验证

下面的命令在项目根目录运行。第一段用 Node 检查模块语法，用 Python 3 校验清单。第二段用支持直接导入 ES 模块的 Node 运行，已在 Node 25 测试。启动游戏本身不需要 Node。

```bash
# 按浏览器模块语法逐个检查，任一失败立即停止本段。
for file in app.js data/worldview.js scene/diorama25d.js ui/cartography.js audio/soundscape.js
do
  node --input-type=module --check < "$file" || exit 1
done
python3 -m json.tool manifest.json >/dev/null
```

```bash
# 核对路网节点、双向边、巡游闭合和站点排列。
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { CONTINENTS } from './data/worldview.js'

for (const map of CONTINENTS) {
  // 邻接表只使用已声明的节点，错误会带上所属地图。
  const { nodes, edges, tour } = map.roadGraph
  const adj = new Map()
  for (const id of Object.keys(nodes)) adj.set(id, new Set())
  for (const line of edges) {
    for (const id of line) assert(adj.has(id), map.id + ' 未知节点 ' + id)
    for (let i = 1; i < line.length; i++) {
      adj.get(line[i - 1]).add(line[i])
      adj.get(line[i]).add(line[i - 1])
    }
  }
  // 从巡游起点遍历所有相连路段，防止孤立道路。
  const seen = new Set([tour[0]])
  for (const id of seen) {
    for (const next of adj.get(id)) seen.add(next)
  }
  assert.equal(seen.size, adj.size, map.id + ' 路网不连通')
  for (const [i, id] of tour.entries()) {
    assert(adj.get(id).has(tour[(i + 1) % tour.length]), map.id + ' 断路 ' + id)
  }
  // 站点按节点在巡游序列中的首次出现位置排列。
  let last = -1
  for (const stop of map.stops) {
    const index = tour.indexOf(stop.nodeId)
    assert(index > last, map.id + ' 站点缺失或顺序错误 ' + stop.id)
    last = index
  }
  console.log(map.name, adj.size, '节点', map.stops.length, '地标')
}
JS
```

基线输出依次为繁奕 57／9、青岚 32／7、亚瓦 21／6、雪国 34／5、雷暴岛 24／5。连通只说明有路可走，是否穿树或穿海仍要对图验收。

### 浏览器回归清单

每次至少跑前两项，再按改动选择有关场景。记录浏览器、尺寸、结果和未测项。

| 场景 | 操作与预期 |
| --- | --- |
| 首次进入与结算 | 新窗口打开，默认繁奕、25 分钟。选 ⚡ 出发，控制栏淡出，点空白唤回。等结束，正反翻面并导出 PNG。收下后手帐增加 1 条 |
| 保存与重复入账 | 刷新同一地址，从手帐打开刚收的卡，关闭后数量和葱能不变。换月再切回，月历、统计和详情同步 |
| 规划、暂停、提前结束 | 切换 5 与 120 分钟，点站换起点，红线更新。空白分类应被拦截。添加「练琴」，暂停时计时稳定，继续后提前结束仍能收卡 |
| 路线 | 放大看洋葱学园到星图林荫道的弯道，足迹应贴路。自由逛岛点沁之屿，检查过桥、抵达、短暂停留和恢复行走。途中暂停再继续，不回弹 |
| 地图和装扮 | 新存档尝试进入锁定地图，再开全解锁切遍五图。每次换图检查画面和路网。换帽子和伙伴，预览与场景一致 |
| 氛围与手帐 | 时间拨到 21:30，检查暖窗与标签。细雨下开启声音，检查鸟鸣收弱。查看 12 枚等级徽章与 29 项图鉴，切换地图筛选 |
| 屏幕与异常 | 桌面和手机窄屏各跑一次，检查可点击区域、横向溢出、资源错误、控制台异常。存档兼容测试只用隔离环境 |

### 本次交接验证记录

2026-12-17，用源码包的独立副本在本机 Chrome 验证，未载入已有用户存档。可用以下结果做接手对照。

- 首次进入默认 25 分钟。⚡ 结束时显示 15 分钟、1.8 公里和 150 葱能，收下前手帐为 0。翻面、导出 PNG、收下并刷新后为 1 条、900 秒、150 葱能。
- 上月无记录，切回本月为 1 条。12 枚等级徽章、29 条图鉴，筛选繁奕得到 10 条。初始锁定 4 张地图，开启全解锁后五张底图都能加载。
- 自由逛岛前往沁之屿，中途暂停秒数不变。继续后抵达底图坐标 `(55.2, 13.8)`，未被拉回出发点。
- 空白分类被拒绝，添加「练琴」成功。标尺选 5、120、25 分钟分别对应 300、7200、1500 秒。用 390 × 844 的浏览器窗口提前结束普通计时，收卡成功。
- 未覆盖真机触控、长时后台计时或各浏览器的声音表现。手帐回看有下述遮挡问题。

### 手帐挡住旧卡

在桌面 Chrome 中收下一张卡，刷新后打开手帐，点「专注详情」里的历史记录。旧卡已经生成但手帐仍在上方，点手帐的 × 后旧卡才露出。实测关闭旧卡后仍只有 1 条记录、150 葱能，没有重复入账。

`_reopenPostcard` 打开 `settlementModal` 时没有关闭 `journalModal`。两个弹层的 `z-index` 同为 40，手帐在 [index.html](index.html) 里排得更靠后。若安排修复，先约定收好旧卡后要回到哪个页面。回归时分别从月历和详情进入，确认旧卡可直接点击、能翻面、能退出且不重复入账。

### 交付静态文件

运行必需的是 `index.html`、`styles.css`、`app.js`、`manifest.json` 以及 `assets/`、`audio/`、`data/`、`scene/`、`ui/`。交给开发者时另带根目录四份 Markdown。对外预览请使用经过授权的静态托管，只发布运行文件。不要把仓库根目录、开发用 HTTP 服务、`.git` 或临时隧道直接暴露到公网。
