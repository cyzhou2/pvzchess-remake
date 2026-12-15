# 训练场（新兵营）· 5 关新手教程设计

版本：v1.5  日期：2026-12-15  发布者：cyzhou2

训练场是「经典模式」章节列表最上方的第 0 章，用 5 个短关卡依次教会玩家：放王与脚本布阵、拖动先手与双击自动攻击、能量豆调整站位、铲子返还、药水满级、升级能量（能量豆 / 金币购买）、「后·弹幕」、兵升变、马的践踏连击、金币人+（与金币人二选一）、贪婪之瞳、时空爆弹、小推车与推车×8。5 关全部由训练官文字框（`#tutorial-box`）逐步引导：第 1 关选错兵种或放错王格会判定「训练失败」并重开本关；第 2 关开战后用错植物（例如双击导致后抢攻）只回滚并重来这一步；其余步骤做错只拦截并提示，不判负。

v1.5 主要变化：

- 训练官浮窗**不再遮挡棋盘**：`tutorialPositionBox()` 把棋盘（`#battle-canvas`）与提示条（`#battle-message`）也列入障碍物；常规候选位全部会压到棋盘 / 控件时进入**停靠模式**（`tutorialDockBox`，`.tut-dock`）：浮窗加宽到 `min(420px, 100vw - 16px)` 以减少行数，并用 CSS 变量 `--tut-board` 临时压缩棋盘（下限 96px），在棋盘列里让出独立停靠位——竖屏停在提示条与底部操作区之间（棋盘列置顶），横屏停在棋盘列内棋盘 / 提示条下方；离开停靠时立即恢复原尺寸。停靠 / 退出停靠后用 `tutorialSyncCanvasSize()` 立刻同步画布像素尺寸与渲染器缓存（修复棋盘压缩后点击 / 拖拽命中仍按旧尺寸换算的问题），`setMessage` 换行导致提示条高度变化时同步重排浮窗。
- 覆盖的问题：电脑端（横屏）第 3 关兵走到 h7、h8 与升变 / 提示步骤时浮窗不再压住棋盘右侧；手机端（竖屏）第 2 关「象打三个兵」「车打三个兵」与第 3 关「后·弹幕」等步骤浮窗不再压住棋盘。探针矩阵（`probe-occlusion.cjs`，第 9 节）：360–1440px 宽共 9 组视口（桌面 1440×900 / 1280×720 / 1024×768，手机横屏 844×390，平板竖屏 768×1024，手机竖屏 414×896 / 390×844 / 375×667 / 360×640）、第 2 / 3 关共 15 次走查 189 个步骤快照，浮窗与棋盘 / 提示条重叠面积、与底部控件 / 目标格重叠、覆盖棋盘格数全部为 0，停靠后画布尺寸与渲染器同步，0 页面错误。

v1.4 主要变化（历史）：

- 训练官浮窗**自动避让 + 目标高亮**：`tutorialPositionBox()` 实时测量并避开能量豆、全部兵种卡、道具卡、底部操作条、右上角按钮，以及当前步骤要操作的棋盘格 / 兵种卡 / 道具 / 能量豆；竖屏（820×1000）与横屏（1440×900）下浮窗都不再遮挡被讲解的棋子或道具。当前要点的兵种卡 / 道具额外加 `.tutorial-target` 金色脉冲高亮（含仅门控、无 `data-item` 的金币人+ / 贪婪之瞳 / 时空爆弹）。
- 第 3 关：「后·弹幕」先把 b3 射线上的 11 只僵尸兵**全部清空**，停顿约 1 秒后才在 a8、b8、c8、d8 生成 4 只新的僵尸兵（不再是 8 只压境兵）；兵升到 Lv4 后只需在 h2 种 **1 个**兵（100 金），用 Lv4 首步 1 格或 2 格推进到 h8 升变（金币路径终点 8200）。
- 第 5 关文案统一按界面显示值讲解：e8 僵尸后 9 血、e2 满级车 攻 7 / 血 7，先手打掉 7 点血量后还剩 2 血（不再出现 70 / 20 / 90 等内部数值）。
- 训练场「教程」「菜单」按钮随时可点，不再被教学步骤锁死；训练场菜单为「继续训练 / 返回选关」；动画 / 回放锁定期间点浮窗「继续」会提示排队（`TUT.tipPending`），解锁后自动推进，不再丢点击。
- 每关过关后都可以选择回到选关：第 1–4 关完成弹窗为「返回选关 / 进入下一关」，第 5 关毕业弹窗为「回到选关 / 重温训练」（原「前往第一章」改为回到选关，回到章节页并直接打开选关弹窗）。第一、二章主线保持过关自动进入下一关。

v1.3 主要变化（历史）：

- 训练场改为**选关直入**：点章节卡进入 5 关选关弹窗，任选一关直接进入，不再使用存档槽（不创建、不读取、不写入 `ch0:slot:*`）。每关都从「正常流程刚进关时」的入口快照开始（金币、兵种等级、植物站位、僵尸布局完全一致），不会因为跳关而卡死。
- 第 3 关重做为「后·弹幕与兵升变」：能量豆拖到【后】兵种卡 + 连点买 8 点能量把后升到 Lv2，铲掉车象，用「后·弹幕」清掉 11 只射线僵尸兵，再把兵升到 Lv4、一路推进到第 8 行完成升变并学习升变知识（v1.4 改为清场后延迟生成 4 只新兵、h2 单兵推进）。
- 第 4 关重做为「践踏与连击」：不用能量豆、花金币买升级能量把马升到 Lv2/Lv3/Lv4，先手践踏 a2 → 连击 b4 → d3 → Lv4 999 攻击力秒杀 g2 僵尸后、kills h4 僵尸象。
- 第 5 关重做为「紧急时刻 · 道具」：清空己方植物（王除外），学习金币人+（与金币人二选一）、贪婪之瞳、时空爆弹（购买即启动），最后一波僵尸半场堆满车/后，用推车×8 清屏毕业。
- 全局改名：道具「金币+」统一更名为「金币人+」（`GOLD_GAINER_PLUS.name`，第一、二章及训练场均生效）。

## 1. 定位与入口

- 模式更名：原「20 天模式」更名为「经典模式」；经典模式 = 训练场（第 0 章）+ 第一、二章主线。
- 规则沿用第一章：僵尸行动、植物数值、商店道具、经济系数都走 `chapterOf()` 的 chapter 1 分支，训练场自身只定义入口快照、脚本波次与教学步骤。所有兵种升级能量统一 100 金；兵种卡显示「能量 x/y · 价格{植物售价}金」，确认购买时显示实际 100 金。
- 入口：标题「经典模式」→ 章节选择第一张卡「训练场 · 新兵营 · 5 关教程」→「进入训练 / 重温训练」→ 选关弹窗（5 行，每行「第 N 关 · 标题」+ 本关 hint + 「开始训练」；底部「返回章节」）→ 直接进入所选关卡。
- 章节卡状态：未毕业显示「未完成 · 建议先完成教程 · 5 关选关直入（无需存档）」，按钮「进入训练」；毕业显示「已毕业 · 可重温 5 关教学 · 5 关选关直入（无需存档）」，按钮「重温训练」。标题页进度串会显示「训练场已毕业 / 训练场未完成」。

## 2. 关卡表

内部 `chapter = 0`，`level = 1..5`；入口快照定义在 `js/data.js` 的 `D.TRAINING.entries`，波次定义在 `D.TRAINING.waves`。

| 关 | 标题 | 入口快照（金币 / 兵种等级 / 棋盘） | 教学流程 | 完成判定 |
|---|---|---|---|---|
| 1 | 实战演练 | 10000 金；全兵种 Lv1；空棋盘（脚本：放王后生成 4 只僵尸兵 a8/c5/d8/g8，再按指定格免费布阵） | 点王卡 → 放 e1 → 依次放车 a1、马 b1、象 c1、后 d1、兵 h4 → 拖车 a1→a8 先下手为强 → 双击 d7 → 击杀 c3 → 击杀 g5 | 4 只僵尸清零后点「完成训练」 |
| 2 | 布阵与升级 | 10000 金；全兵种 Lv1；车 a1、马 b1、象 c1、后 d1、王 e1、兵 h4；僵尸 a8/a7/a6/b8/c7/d6 + 尸马 h7 | 能量豆拖棋盘「调整站位」→ 象 c1→h1、后 d1→b3 → 铲掉马 b1（+125）、兵 h4（+50）→ 车、象各灌满级药水（-900 / -900）→ 开战 → 象穿 b7/c6/d5 三兵（只能拖动）→ 车穿 a4/a5/a6 → 后吃 d3 尸马 | 尸马被吃、清场后点「完成训练」 |
| 3 | 后·弹幕与兵升变 | 10000 金；兵 Lv1、马 Lv1、象 Lv4、车 Lv4、后 Lv1；王 e1、后 b3、车 a1、象 h1；b3 射线上的 11 只僵尸兵 a4、b4–b8、c4、d5、e6、f7、g8 | 能量豆拖【后】卡（+1 能量）→ 连点【后】卡 9 次共花 800 金升 Lv2 → 自动先手，铲车 a1（+250）、铲象 h1（+150）→ 双击【后·弹幕】（-400）先清空 11 只射线兵，停顿约 1 秒后 a8/b8/c8/d8 出现 4 只新兵 → 药水或 6 点能量（-900 / -600）把兵升 Lv4 → 只在 h2 种 1 个兵（-100）→ 只用兵推进（h2→h4（首步两格）→h5→h6→h7→h8）→ 兵到 h8 升变为马/象/车/后并落回 1–4 行 | 升变完成并点「完成训练」（不再推进僵尸回合） |
| 4 | 践踏与连击 | 7600 金；兵 Lv4、马 Lv1、象 Lv4、车 Lv4、后 Lv2、王 Lv1；棋盘只保留王 e1（`clearTrainingPlants` 清掉其余植物）；无能量豆 | 连点【马】卡 4 次（-300）升 Lv2 → 种 c3（-250）→ 生成 a2/b5/d4 三兵并先手 → 马践踏 a2 → 点「继续」→ 连点【马】卡 4 次（-300）升 Lv3 → 连击 b4 → d3（额外回合）→ 伏兵 f4 兵 / g2 后 / h4 象出现 → 连点【马】卡 4 次（-300）升 Lv4 → 连击 f4 → g2（999 秒后）→ h4 | 击杀 h4 僵尸象后点「完成训练」 |
| 5 | 紧急时刻 · 道具 | 6450 金；全兵种满级（兵/马/象/车 Lv4、后 Lv2）；棋盘只保留王 e1；无能量豆 | 双击确认买【金币人+】（-800）→ 双击确认买【贪婪之瞳】（-1500）→ e8 出现僵尸后（9 血）、e2 就位满级车（攻 7 / 血 7）→ 车打 e8（打掉 7 点血量，僵尸后还剩 2 血）→ 训练官替你「时间暂停」→ 双击买【时空爆弹】（-350）→ 第二击击杀僵尸后（贪婪金币 +25）→ 最后一波 32 只车/后堆满 5–8 行 → 双击【推车×8】（本关免费）清屏 | 清屏后点「完成训练」→ 第 5 关完成弹窗 →「完成训练」→ 训练营结束 |

每关有 `hint`（顶部提示 / 选关弹窗副标题 / 开场信息）与 `done`（过关弹窗的教学回顾）；顶部 HUD 的关卡单位显示为「训练 N/5」。

## 3. 入口快照与选关直入

### 3.1 设计动机

旧版训练场使用 3 个独立存档槽，并要求按 1→5 顺序推进（上一关的植物、等级、金币带入下一关）。改为选关直入后，任何一关都必须能脱离前面关卡独立开始，且与自然推进到该关时「刚进关」的局面一致，否则会出现「直接进第 3 关金币为 0」「直接进第 4 关没有王」「直接进第 5 关道具被锁」之类的卡死。

### 3.2 入口快照（`D.TRAINING.entries`）

每关一条 `{ gold, species, plants, zombies }`，由 `ST.applyTrainingEntry(state, level)` 整局重建：

- `species`：各兵种等级（未列出的沿用 Lv1）；植物血量按等级回满。
- `plants` / `zombies`：`{ kind, row, col }`，按棋盘坐标直接摆放；植物按当前兵种等级创建。
- 第 4、5 关在 `applyTrainingEntry` 之后还会调用 `ST.clearTrainingPlants(state)`：移除除王以外的全部己方植物（`startTrainingLevel` 中 `if (n >= 4) ST.clearTrainingPlants(state)`）。

| 关 | gold | 兵种等级（兵/马/象/车/后） | 入口植物 | 入口僵尸 |
|---|---|---|---|---|
| 1 | 10000 | 1/1/1/1/1 | 无（脚本放王后生成 4 只僵尸并免费布阵） | 无 → 脚本 a8/c5/d8/g8 |
| 2 | 10000 | 1/1/1/1/1 | 车 a1、马 b1、象 c1、后 d1、王 e1、兵 h4 | a8、a7、a6、b8、c7、d6、马 h7 |
| 3 | 10000 | 1/1/4/4/1 | 王 e1、后 b3、车 a1、象 h1 | 11 只兵：a4、b4、b5、b6、b7、b8、c4、d5、e6、f7、g8 |
| 4 | 7600 | 4/1/4/4/2 | 只保留王 e1（条目里的后 b3 / 马 a1 / 兵 b2、c2、d2、h2 会被清掉） | 无（种下 c3 马后生成 a2/b5/d4） |
| 5 | 6450 | 4/4/4/4/2 | 只保留王 e1 | 无（买到贪婪之瞳后生成场景 e8 僵尸后 + e2 满级车） |

- 自然推进同样走入口快照：第 N 关点「进入下一关」→ `advanceTraining` → `startTrainingLevel(N+1)`，与选关直入没有任何区别（不再「继承上一关植物」，也不会重复叠加金币）。第 1–4 关的「训练完成」弹窗同时提供「返回选关」（`exitToTrainingSelect`：切回章节页并直接打开选关弹窗）与「进入下一关」；第 5 关毕业弹窗为「回到选关」（同样走 `exitToTrainingSelect`）与「重温训练」。第一、二章主线不受影响：清场后 950ms 自动 `advanceToNextLevel` 进入下一关，不提供返回选择的弹窗。
- `ST.createGameState({ chapter: 0, level: 1 })` 仍可用于构造空白训练局（测试用），入口重建统一走 `applyTrainingEntry`。

### 3.3 选关直入（无存档槽）

- `menus.js` 的 `openTrainingLevels()`：标题「训练场 · 新兵营 · 选关」，说明「5 关任选直入，无需存档：每关都从『刚进关』的教学局面开始（植物、站位、兵种等级与金币和顺序推进时完全一致）」，5 行 `.save-row`（`.save-name`「第 N 关 · 标题」、`.save-sub` = 本关 hint、按钮「开始训练」），底部「返回章节」。点「开始训练」→ `UI.closeModal()` → `battle.startTrainingLevel(lv)` → `showScreen('battle')`。
- `battle.startTrainingLevel(level)`：`actionToken+1`、`tutorialStop()`、确保 `state.chapter === 0`、`runSlot = null`、`runLevelStarts = {}`、`applyTrainingEntry`、（`n >= 4`）`clearTrainingPlants`、`resetUi()`、关闭弹窗、设置开场提示；第 1 关先弹剧情开场（`openStoryModal(..., '开始训练', tutorialStart)`），第 2–5 关直接 `tutorialStart()`（重建步骤、显示训练官浮窗，第 3 关直接停在「把能量豆拖到【后】兵种卡上」）。
- 训练场不写任何 `ch0:slot:*` 存档：`runSlot` 为空时 `saveToBoundSlot()` 空转；唯一写入的是毕业时的 `meta.trainingDone = true`（`pvzchess-remake:meta`）。旧版遗留的 `ch0` 存档读取逻辑仍保留在 `storage.js`（`chapter 0` 归一化、关卡上限按 `D.totalLevels(0)=5` 截断），但界面不再创建、展示或回溯训练场槽位。
- 失败 / 结算弹窗文案：训练第 N 关失守时提示「训练第 N 关失守。选关直入即可立刻重来，训练场不会影响正式进度！」，按钮「重新开始本关」（`startTrainingLevel(state.level)`）与「返回选关」（`exitToTrainingSelect`：回章节页并直接打开选关弹窗）。
- 只有点完第 5 关完成弹窗里的「完成训练」（`advanceTraining` → `state.level >= 5` → `finishAdventure()`）才会写入 `meta.trainingDone = true` 并弹出「训练营结束！」；中途直接选入 / 退出不会毕业。每关过关后都可以在弹窗里选择回到选关，不必继续下一关。

## 4. 第 1、2 关（脚本教学）

- 第 1 关（`tutorialBuildSteps`）：浮窗先提示「先点击兵种栏里的【王】」，再提示「把【王】放到 e1」。选错兵种或把王放错格都会弹出不可关闭的「训练失败」（`tutorialFail`），只能点「重新开始本关」重开第 1 关（重开会再走一次剧情弹窗）。放王成功后 `ST.spawnTrainingZombies` 生成 a8/c5/d8/g8 四只一级兵，随后按 `ROOK a1 → KNIGHT b1 → BISHOP c1 → QUEEN d1 → PAWN h4` 免费布阵（点击兵种卡 → 点击指定格，不扣金币）。
- 第 1 关首次三选一显示能量豆但禁止使用（拖兵种卡 / 拖棋盘只给提示，其他兵种卡点击被拦截）；必须拖动车 a1 → a8 选择「先下手为强」。之后强制双击 d7（后自动开火）→ 击杀 c3（马拖拽或双击）→ 击杀 g5（双击或象/兵拖拽）。清空后不自动弹结算，出现最终浮窗讲解「双击僵尸会自动让能造成最大伤害的植物出手」，点「完成训练」才弹出第 1 关结算。
- 第 2 关（`tutorialBuildSteps2`）：入口快照即第 1 关结束时的阵型（车 a1、马 b1、象 c1、后 d1、王 e1、兵 h4）与僵尸 a8/a7/a6/b8/c7/d6 + 尸马 h7；开局强制显示能量豆：拖到棋盘选择「调整站位」（拖到兵种卡无效），槽内变为「开战 · 第 2 关」按钮。随后依次点选/拖拽把象移到 h1、后移到 b3；站位不符只拦截提示。
- 第 2 关道具栏按步骤逐件解锁：铲子步骤仅 `SHOVEL`，药水步骤仅 `SUPER_POTION`，其余步骤道具全部锁定。铲 b1 马返还 125 金、铲 h4 兵返还 50 金；车、象各一瓶满级药水（各 -900）后点「开战」。
- 开战后第一轮僵尸全部行动一步（僵尸兵走到 b7/c6/d5 一线，尸马 h7→g6），浮窗才允许攻击：只能按住象拖到 b7 / c6 / d5 任意一只身上（满级象沿斜线一次穿透三只）。双击 b7 / d5 时后（攻击 100）评分高于象（攻击 60）会抢攻，只杀一只，触发 `fireAttack` 的脚本步骤后校验 → `tutorialAttackFail`：回滚 `TUT.retrySnapshot`（本步开始的局面快照），弹出「训练失败」说明原因，点「重来这一步」恢复本步后继续（不必重做站位 / 铲除 / 药水）。
- 象清掉 b7/c6/d5 后，剩余三兵前进到 a4/a5/a6：按住满级车拖到任意一只身上沿 a 列一次穿透；尸马 g6→f4→d3 后把后拖到 d3 吃掉尸马（尸马被吃、清场）；点「完成训练」进入第 2 关结算弹窗。

## 5. 第 3 关「后·弹幕与兵升变」

入口快照：10000 金；后在 b3、车 a1、象 h1、王 e1；象 / 车已是 Lv4（不会重置），兵 / 马 / 后 Lv1；11 只僵尸兵排在后的射线上：a4、b4、b5、b6、b7、b8、c4、d5、e6、f7、g8。开局只有能量豆可用（`refreshBean` 在第 3 关仅 `bean_queen` 步骤显示，其余步骤隐藏；道具栏按步骤放行）。

| 步骤 id | mode | 交互 | 通过条件 / 后续 |
|---|---|---|---|
| `bean_queen` | bean | 把能量豆拖到【后】的兵种卡（拖到其他卡 / 棋盘只提示） | `PROG.applyPreChoice(state, UPGRADE, QUEEN)` → 后 +1 能量（1/9），不立即开波；`tutorialSync3` 推进到 `queen_energy` |
| `queen_energy` | energy（shop） | 连点【后】卡：第 1 下出现确认态「＋能量 100金？点我」，之后每下 -100 金买 1 点（`U.buyEnergy`）；浮窗显示「（已点击 N 次）」 | 共 9 次点击（1 次确认 + 8 次购买 = 8 点能量）把后升到 Lv2：`tutorialSync3` 检测到后在 `PLACEMENT` 且 Lv≥2 → `firstStrikeActive = true` + `PROG.startWave(state)`（自动先手开波，本波玩家先行动）→ 推进 `shovel_rook` |
| `shovel_rook` | shovel | 点【铲子】再点车 a1 | a1 清空 → +250 金 → 推进 `shovel_bishop` |
| `shovel_bishop` | shovel | 点【铲子】再点象 h1 | h1 清空 → +150 金 → 推进 `queen_barrage` |
| `queen_barrage` | barrage | 双击【后·弹幕】（两次点击间隔 ≤420ms）或把道具拖到后身上（-400 金 + 本次行动）；道具卡带 `.tutorial-target` 高亮，浮窗避开道具栏 | `PROG.queenBarrageAction` 八方向弹幕击杀射线上的全部 11 只兵 → `handleWaveCleared` 的 barrage 分支：`resumePlayerTurn()`、锁定并提示「弹幕清场！射线上的 11 只僵尸兵全部被清除。」→ **延迟 1000ms** 后 `spawnTrainingWave(l3Press)`（a8–d8 共 4 只新兵，带出场光环）→ 解锁并推进 `pawn_upgrade`，提示「新的敌方小兵在 a8、b8、c8、d8 出现（共 4 只）！先补强：把【兵】升到 Lv4 并种下。」 |
| `pawn_upgrade` | upgrade（shop） | 点【药水】再点【兵】卡一键满级（-900），或直接连点【兵】卡花金币买能量（6 点 = 600 金；兵 Lv1→Lv4）；药水卡带 `.tutorial-target` 高亮 | 兵 Lv4 → 推进 `plant_pawns`，自动装填兵并只高亮 h2，提示「兵已升到 Lv4！把满级兵种到 h2（100 金）。」 |
| `plant_pawns` | plant（shop） | 点【兵】卡进入种植模式，只在 h2 种 **1 个**兵（100 金；浮窗「只需 1 个，100 金」） | h2 就位 → 推进 `march`，提示「满级兵已就位！敌方小兵压境：点兵再点蓝点前进、点红格攻击。」 |
| `march` | march | 只能操控己方【兵】：点兵再点蓝点前进（Lv4 首次从第 2 行可走 1 格或 2 格），点红格攻击；双击僵尸 = 自动用可命中的兵攻击（`tutorialPawnAutoAttack`） | 兵走到第 8 行（h8）→ `beginPromotion`：`ui.mode = 'PROMOTION_PICK'`、提示「兵抵达黑方底线！」；`tutorialSync3` 推进 `promote`（不推进僵尸回合） |
| `promote` | promote | 在底部操作条 `.promo-btn` 选择升变兵种（马 / 象 / 车 / 后；后已达场上上限 1 不可选；升变后继承该兵种当前等级 Lv4），再点白方 1–4 行绿色空格落子 | `PROG.finishPromotion` + `finishPromotionTo`：训练场第 3 关分支 `TUT.promoted = true`、`phase = PLAYER_TURN`、`playerActed = false`、解锁，**不推进僵尸回合**；推进 `tip` |
| `tip` | tip | 讲解升变知识（第 8 行必须升变为马/象/车/后并落回 1–4 行；继承兵种等级；受场上数量上限限制），按钮「完成训练」 | `tutorialCompleteLesson` → 「训练完成 · 第 3/5 关」 |

- 压境波次 `l3Press`（4 只僵尸兵）：a8、b8、c8、d8（e 列留空，僵尸永远走不到王 e1 所在列；旧版 8 只压境兵 a8/a7/b8/b7/b6/c7/d8/h7 已废弃）。
- 推荐的确定性推进路线（测试与 E2E 均走此路线）：T1 h2→h4（Lv4 首次从第 2 行走两格）、T2 h4→h5、T3 h5→h6、T4 h6→h7（经过 4 个僵尸回合，4 只压境兵分别走到 a4、b4、c4、d4；b4 的兵下回合才会威胁 b3 的后，但升变前不再推进僵尸回合）、T5 h7→h8 触发升变 → 选车并落 h1。4 只压境兵仍在场但不影响过关。
- 金币路径：10000 →（8 点能量）-800 → 9200 →（铲车）+250 → 9450 →（铲象）+150 → 9600 →（弹幕）-400 → 9200 →（药水兵）-900 → 8300 →（1 兵 h2）-100 → 8200。

## 6. 第 4 关「践踏与连击」

入口快照：7600 金；兵 Lv4、马 Lv1、象 Lv4、车 Lv4、后 Lv2、王 Lv1；`clearTrainingPlants` 后棋盘只保留王 e1；不显示能量豆（`refreshBean` 训练场除第 1 关 `first_strike`、第 2 关全程、第 3 关 `bean_queen` 外一律隐藏），道具栏全部锁定。

| 步骤 id | mode | 交互 | 通过条件 / 后续 |
|---|---|---|---|
| `knight_lv2` | energy（shop） | 连点【马】卡 4 次（第 1 下确认，之后 3 下各 -100 金共 300）把马升到 Lv2 | 马 Lv≥2 → 推进 `place_knight`，自动装填马并只高亮 c3 |
| `place_knight` | place_piece（shop） | 点【马】卡装填，再点 c3 种下（-250 金） | 马在 c3 → `spawnTrainingWave(l4Opening)`（a2、b5、d4 三只僵尸兵）；若仍在 `PLACEMENT` 且未三选一 → `applyPreChoice(FIRST_STRIKE)` + `startWave`（先手）→ 推进 `strike_a2` |
| `strike_a2` | strike | 按住 c3 的马拖到 a2（或先点马再点 a2、或双击 a2） | Lv2 马击杀 1–4 行的僵尸触发践踏落到 a2；僵尸回合：b5→b4、d4→d3；`tutorialSync4` 推进 `ack_trample` |
| `ack_trample` | ack | 浮窗讲解「践踏状态」（Lv2 起落到尸体格；Lv3 起额外回合；Lv4 起 999 攻击力），按钮「继续」 | 点「继续」→ 推进 `knight_lv3` |
| `knight_lv3` | energy（shop） | 连点【马】卡 4 次（300 金）把马升到 Lv3（解锁「连续击倒」：践踏后额外回合，只能继续用这匹马攻击，商店仍可用） | 马 Lv≥3 → 推进 `chain_b4` |
| `chain_b4` | chain | 按住 a2 的马拖到 b4（或双击 b4） | 践踏落到 b4，获得额外回合（`extraTurn`）→ 推进 `chain_d3` |
| `chain_d3` | chain | 把 b4 的马拖到 d3（或双击 d3）；`tutorialBeforeAttack` 在攻击发生前 `spawnTrainingWave(l4Group2)`（f4 僵尸兵、g2 僵尸后、h4 僵尸象） | 践踏落到 d3，保持额外回合 → 马 Lv4 升级步骤 |
| `knight_lv4` | energy（shop） | 连击期间商店仍可用：连点【马】卡 4 次（300 金）把马升到 Lv4（Lv4 践踏后本回合攻击力临时变为 999，可秒杀后与王） | 马 Lv≥4 → 推进 `chain_f4` |
| `chain_f4` | chain | 把 d3 的马拖到 f4（或双击 f4） | 本击仍用普通攻击击杀 f4 兵，践踏后攻击力变为 999（`knightChain.attackOverride = KNIGHT_TRAMPLE_ATTACK`）→ 推进 `chain_g2` |
| `chain_g2` | chain | 把 f4 的马拖到 g2（或双击 g2） | 999 攻击一击秒杀 90 血的僵尸后 → 推进 `chain_h4` |
| `chain_h4` | chain | 把 g2 的马拖到 h4（或双击 h4） | 践踏连击击杀最后一个僵尸象 → `res.ended` → `handleWaveCleared` 第 4 关分支：`tutorialAdvanceTo('tip')`、提示「H4 的僵尸象倒下，第 4 关目标完成！」 |
| `tip` | tip | 回顾第 4 课（金币买能量、Lv2 践踏落点、Lv3 连击、Lv4 999），按钮「完成训练」 | `tutorialCompleteLesson` → 「训练完成 · 第 4/5 关」 |

- 连击规则要点：L3+ 马击杀僵尸后若场上仍有僵尸，`chapterState.knightChain = { row, col, attackOverride }`、`playerActed = false`，停留在玩家回合，只能继续用这匹马攻击，商店仍可用；`fireAttack` 在连击期间把上一次践踏留下的 `chain.attackOverride` 作为本次攻击力（Lv4 为 `KNIGHT_TRAMPLE_ATTACK = 9990`，界面按 ÷10 显示 999；因此 d3→f4 仍用普通攻击，f4 践踏之后的下一次攻击才是 999），点「结束连击」或铲除马即交出回合。
- 金币路径：7600 →（4 次点马）-300 → 7300 →（种马）-250 → 7050 →（升 Lv3）-300 → 6750 →（升 Lv4）-300 → 6450。

## 7. 第 5 关「紧急时刻 · 道具」

入口快照：6450 金；全兵种满级（兵 / 马 / 象 / 车 Lv4、后 Lv2）；`clearTrainingPlants` 后棋盘只保留王 e1；不显示能量豆；道具栏正常渲染，但按步骤只放行当前步骤 `items` 中的道具（`tutorialAllowsItem`）：`buy_gainer_plus` 只放行 `GOLD_GAINER_PLUS`，`buy_greedy` 只放行 `GREEDY_EYE`，`buy_time_bomb` 只放行 `TIME_BOMB`，`last_wave` 放行 `CART` 与 `CART_X8`，其余步骤全部锁定。

| 步骤 id | mode | 交互 | 通过条件 / 后续 |
|---|---|---|---|
| `buy_gainer_plus` | item（`GOLD_GAINER_PLUS`） | 双击道具栏【金币人+】（800 金；第一次点击进入确认态「再点确认」，3 秒内再点一次扣款）。浮窗说明：金币人+ 每波结束额外 +100 金（800 金），金币人（每波 +50）与金币人+ **二选一**（`SH.goldGainerCount >= ECONOMY.GOLD_GAINER_TOTAL_MAX = 1`），合计只能持有 1 个 | 已持有时两格都显示「已持」并锁定（`refreshItems` 用 `gainerOwned` 共同判定）→ 推进 `buy_greedy` |
| `buy_greedy` | item（`GREEDY_EYE`） | 双击道具栏【贪婪之瞳】（1500 金）确认购买：被动效果，非推车每击杀 1 个僵尸额外掉 25 金币 | 持有 → 推进 `place_scene` → `tutorialSync5` 立即执行 `ST.placeTrainingScene`：e8 生成僵尸后（界面显示 9 血）、e2 生成满级车（按兵种等级 Lv4：攻 7 / 血 7），提示「看棋盘：e8 出现了一只僵尸后（9 血），我方 e2 就位一辆满级车（攻 7 / 血 7）。用『先下手为强』让车攻击它！」→ 推进 `strike_queen` |
| `strike_queen` | strike（ROOK） | 按住 e2 的车拖到 e8（或先点车再点 e8、或双击 e8）：满级车沿 e 列开火，打掉僵尸后 7 点血量（它还剩 2 血；浮窗文案不使用 70 / 20 等内部数值） | `tutorialAfterAttack` 的 `strike_queen` 分支：把 `phase` 设为 `PLAYER_TURN`、`playerActed = false`、`ui.locked = false`（训练官替你按下「时间暂停」，不真的设置 `timeBombArmed`），提示「僵尸后还剩 2 血！通常这回合结束后它就会反击打死 e2 的车——训练官替你按下了『时间暂停』：僵尸暂停一回合，你可以连续行动两次。」→ 推进 `buy_time_bomb` |
| `buy_time_bomb` | item（`TIME_BOMB`） | 双击道具栏【时空爆弹】（350 金）确认购买：`SH.buyItem` 置 `chapterState.timeBombArmed = true`（购买即启动；实际对局里必须在第一次出手前预先买好） | `timeBombArmed` → 推进 `second_strike` |
| `second_strike` | strike（ROOK） | 第二回合：再让 e2 的车攻击 e8（拖动 / 点选 / 双击皆可） | 击杀僵尸后（贪婪之瞳掉落 +25 金，金币飞入金币栏）→ `res.ended` → `handleWaveCleared` 的 `second_strike` 分支：`resumePlayerTurn()`、`spawnTrainingLastWave(state, Math.random)`、推进 `last_wave`，提示「僵尸后倒下了！但最后一波来了……紧急时刻！」 |
| `last_wave` | last_wave | 浮窗说明「最后一波」：僵尸半场（第 5–8 行）每一格随机堆一只僵尸车或僵尸后（各 1/2），共 32 只；介绍【小推车】（500 金，只清一列）与【推车×8】（1000 金，清空全屏直接过关；本关赠送免费额度：`ownedItems.FREE_CART_X8 = INITIAL_FREE_CART_X8 = 1` → 显示「免费」）。浮窗实时附加「（场上还剩 N 只僵尸）」 | 双击【推车×8】两次确认（或拖到棋盘）→ `SH.buyItem('CART_X8')` 清空全屏 → `res.ended` → `handleWaveCleared` 的 `last_wave` 分支：`resumePlayerTurn()`、推进 `tip`、提示「推车×8 清空了全屏僵尸！」 |
| `tip` | tip | 回顾第 5 课（金币人+ 与金币人二选一、贪婪之瞳、时空爆弹需预先购买、小推车 vs 推车×8），按钮「完成训练」 | `tutorialCompleteLesson` → 「训练完成 · 第 5/5 关」弹窗（说明「训练场 5 关全部完成！点『完成训练』查看毕业总结，之后可以回到选关重温任意一关，也可以前往『经典模式』第一章开始 20 天防线。」，唯一按钮「完成训练」）→ `advanceTraining` → `finishAdventure()`：`meta.trainingDone = true`、`saveMetaSafe()`、弹出「训练营结束！」 |

- 「训练营结束！」弹窗：副标题「训练场 5 关全部完成！你已经学会：布阵与先手、后·弹幕与兵升变、马的践踏连击、金币人 / 贪婪之瞳 / 时空爆弹 / 推车。」，提示「可以回到选关重温任意一关，也可以前往『经典模式』第一章『草地家园』，开始真正的 20 天防线。」，主按钮「回到选关」（`exitToTrainingSelect`：回章节页并直接打开选关弹窗）与「重温训练」（`startTrainingLevel(1)`）。
- 金币路径：6450 →（金币人+）-800 → 5650 →（贪婪之瞳）-1500 → 4150 →（时空爆弹）-350 → 3800 →（贪婪金币 +25，HUD 约 0.76 秒后落定）→ 3825 →（推车×8 免费）3825。
- 最后一波生成规则（`ST.spawnTrainingLastWave`）：遍历 `l5LastWave = { rowMin: 5, rowMax: 8 }` 的 4×8 格，空格上按 `rand() < 0.5` 放 `ZOMBIE_ROOK` 或 `ZOMBIE_QUEEN`，已占用格跳过；场景中只有王 e1 与 e2 的车，e8 的僵尸后已被击杀，因此恰好生成 32 只。

## 8. 实现要点

- 数据：`D.TRAINING`（`days = 5`、`initialGold = 10000`、5 关 `title / goal / gold / hint / done`、`layouts`、`entries`、`waves`、第 1 关 `script`、第 2 关 `knightPath` 与 `plants`）；`D.trainingLevel / trainingEntry / trainingLayout`。脚本波次：`T3_RAY_PAWNS`（11 只射线兵）、`T3_PRESS_PAWNS`（4 只压境兵 a8/b8/c8/d8）、`T4_OPENING`（a2/b5/d4）、`T4_GROUP2`（f4 兵 / g2 后 / h4 象）、`T5_SCENE`（e8 僵尸后 + e2 车）、`T5_LAST_WAVE = { rowMin: 5, rowMax: 8 }`。`D.initialGold(0) = 10000`、`D.totalLevels(0) = 5`、`D.chapterConfig(0)` 复用第一章配置与 `STORY[0]` 开场。全部 5 关 `goal: 'tutorial'`，过关统一由 `battle.js` 的教程控制器在「完成训练」按钮处收尾（`PROG` 不再有训练场目标分支）。
- 经济：`D.ECONOMY.ENERGY_PRICE_FLAT = 100`，`U.energyPrice()` 恒返回 100；`U.buyEnergy(species, wallet, kind)` 每次扣 100 金加 1 能量，集满自动升级。兵种卡能量行显示「能量 x/y · 价格{cfg.cost}金」，确认态显示「＋能量 100金？点我」。道具改名：`GOLD_GAINER_PLUS.name = '金币人+'`（第一、二章统一；代码键名 `GOLD_GAINER_PLUS` 不变）。
- 状态（`js/state.js`）：`applyTrainingEntry(state, level)` 整局重建（等级 / 植物 / 僵尸 / 金币 / `chapterState` / 清空 `preChoice`、`firstStrikeActive`、`playerActed`、`result`）；`spawnTrainingWave(state, list)` 按坐标补僵尸（占位跳过）；`spawnTrainingLastWave(state, rand)` 生成最后一波；`clearTrainingPlants(state)` 移除除王外己方植物并返回数量；`placeTrainingScene(state)` 摆放 e8 僵尸后与 e2 满级车；`spawnTrainingZombies(state)` 仍用于第 1 关放王后的 4 只脚本兵。`placeZombiesForLevel` 的 chapter 0 分支保留给 `createGameState` 使用。
- AI（`js/ai.js` `runTrainingZombieTurn`）：普通僵尸只沿正下方移动 / 原地攻击，同列叠罗汉按行号升序（最下方先走）整列一起前进；第 2 关尸马读取 `lesson.knightPath`（h7→g6→f4→d3）固定路线移动。僵尸后 / 车 / 象在第 5、4 关只按普通僵尸规则直下或攻击（第 5 关场景只用于展示与两次车击，不会进入僵尸回合）。
- 教学控制器（`battle.js`）：`TUT` 状态机 + 训练官浮窗 `#tutorial-box`（`.tb-label` / `.tb-text` / `.tb-btn`，`hidden` 与 `ui.locked` / `ui.transitioning`）。步骤 mode 全集：第 1 关 `select / place / drag / dblclick / any / wait / tip`；第 2 关 `bean / layout / shovel / potion / start / wait / attack / tip`；第 3 关 `bean / energy / shovel / barrage / upgrade / plant / march / promote / tip`；第 4 关 `energy / place_piece / strike / ack / chain / tip`；第 5 关 `item / strike / last_wave / tip`。
  - `tutorialBuildSteps3/4/5` 构造步骤；`tutorialSync3/4/5` 在每次 `refreshAll` 时按状态推进步骤（后 Lv2 / 车象已铲 / 兵 Lv4 / 兵在 h2 就位 / `PROMOTION_PICK` / `TUT.promoted`；马 Lv2 / 马在 c3 / 马在 a2 / 马在 b4 / 马在 d3 / 马 Lv4 / 马在 f4 / 马在 g2；金币人+ / 贪婪之瞳 / 场景 / 时空爆弹已启动）。`tutorialSync3` 在第 3 关 `queen_energy` 且后 Lv≥2 时直接 `firstStrikeActive = true` + `PROG.startWave` 实现「升级完成后自动先手」；`L3_PAWN_CELLS` 只含 h2 一格，`plant_pawns` 自动装填兵并只高亮 h2。
  - 浮窗定位与高亮：`tutorialPositionBox()` 读取当前步骤 `anchor`（`species` / `item` / `bean` / `cell`），用 `tutorialAnchorRect`（兵种卡、`tutorialFindItemTile` 查道具卡——无 `data-item` 的 `GREEDY_EYE` / `TIME_BOMB` 按 `.it-name` 文本回退匹配、能量豆、棋盘格按 `canvas.getBoundingClientRect()` 实时换算，不用渲染器缓存尺寸）算出锚点矩形；再把能量豆槽、全部 `.species-tile`、全部 `.item-tile`、底部操作条 `panelEl`、`.battle-top-right .btn`、顶栏 `.battle-top`、提示条 `#battle-message`、棋盘 `#battle-canvas` 与锚点本身作为障碍物，在锚点四周、操作区四周和屏幕角落候选中选重叠面积最小且不越界的位置（`tutorialUnionRect` 取底部控件并集 `ctrl` 用于候选与停靠，顶栏 / 提示条 / 棋盘 / 锚点只作障碍不做停靠基准）。常规候选位全都有重叠时调用 `tutorialDockBox()` 进入停靠模式：浮窗加 `.tut-dock`（宽 `min(420px, 100vw - 16px)`），`#screen-battle` 加 `.tut-dock` 并写入 `--tut-board`（`TUT.dockMaxH` 记住本关最大浮窗高度，避免步骤间棋盘来回缩放）；先设竖屏 / 横屏的停靠底边（竖屏 `min(ctrl.top, board-col 底边) - 6`，横屏 `board-col 底边 - 6`），再循环 4 次按 `contentBottom() = max(棋盘底边, 提示条底边)` 与停靠顶边的差值压缩 `--tut-board`（下限 96px），浮窗放在停靠底边上方并与控件水平居中。CSS（`style.css`）：竖屏 `.board-col` 改为 `justify-content: flex-start`、`.board-wrap` 宽取 `--tut-board`；横屏 `.board-col` 改为 `flex-direction: column; justify-content: flex-start` 使棋盘 / 提示条贴顶、`.board-wrap` 高取 `--tut-board`。`tutorialSyncCanvasSize()` 在停靠 / 退出停靠后比较画布 CSS 尺寸与 `canvas.width`（按 dpr），不一致才调用 `renderer.resize()`，保证 `cellAtPoint` 命中换算与屏幕一致。浮窗隐藏 / 步骤变化同步定位，`setMessage` 引起提示条换行时也同步调用 `tutorialPositionBox()`；窗口 `resize` 时重置 `TUT.dockMaxH` 并在下一帧 `tutorialPositionSoon()` 重新定位；`tutorialHideBox` / `tutorialStop` 退出停靠并恢复棋盘。当前步骤的 `targetSpecies` / `targetItem` 在 `refreshSpecies` / `refreshItems` 里加 `.tutorial-target`（`style.css`：`@keyframes tilePulse` 金色脉冲描边；`refreshItems` 用 `(opts.item || opts.gate) === tutStep.targetItem`，因此仅门控的金币人+、贪婪之瞳、时空爆弹也会高亮），铲子步骤高亮 `.shovel`。
  - 输入分发：`tutorialSpeciesTapAdv` 处理能量 / 升级点击（首次点击进入确认态 `ui.energyConfirmKind`，`TUT.energyClicks` 计数并写入浮窗 `TUT.boxExtra`「（已点击 N 次）」，之后每点一次调 `U.buyEnergy`）、种植 / 放棋装填；`tutorialHandleTapAdv` 处理第 3–5 关棋盘点击（march 只能选兵 / 兵攻击 / 双击自动兵攻击；promote 走 `handleCellClick` 的升变流程；strike / chain 需点己方指定兵种再点目标或双击目标；`ack` / `tip` 提示点浮窗按钮）；`tutorialAttackAllowed` 对第 3 关 march（单个目标、攻击者为兵）、第 4/5 关 strike / chain（单个目标、兵种与目标格与步骤一致）做前置校验；`tutorialBeforeAttack`（`chain_d3` 触发伏兵）、`tutorialAfterAttack`（`strike_queen` 模拟时间暂停）。
  - 道具与能量豆门控：`tutorialAllowedItems()` = `step.items` 或第 2 关按 mode 推导（`shovel → SHOVEL`、`potion → SUPER_POTION`），其余步骤为空数组；`refreshItems` 用 `tutorialAllowsItem(gateId)` 禁用未放行的道具；`refreshBean` 只在第 1 关 `first_strike`（拖车先手）、第 2 关全程、第 3 关 `bean_queen` 显示能量豆，其余训练步骤隐藏。
  - 道具交互沿用通用逻辑：`onGainerTap`（金币人 / 金币人+ 共用一个 `ui.gainerArmed`，3 秒确认窗口）、`onSimpleItemTap`（贪婪之瞳 / 时空爆弹，`ui.itemArmed`）、`onQueenBarrageTap`（420ms 内双击或拖到后身上发动，`fireQueenBarrage` → `PROG.queenBarrageAction`）、`onCartX8Tap`（双击确认或拖到棋盘）。金币人+ 与金币人二选一由 `SH.goldGainerCount(state) >= ECONOMY.GOLD_GAINER_TOTAL_MAX` 统一判定。
  - 过关衔接 `handleWaveCleared` 的训练场分支：第 1、2 关锁定并提示等待点「完成训练」；第 3 关 `barrage` 分支先 `resumePlayerTurn()`、锁定并提示「弹幕清场！射线上的 11 只僵尸兵全部被清除。」，`setTimeout` 1000ms 后 `spawnTrainingWave(state, l3Press)`（每只加 `ring` 出场特效）、解锁、推进 `pawn_upgrade`，再提示「新的敌方小兵在 a8、b8、c8、d8 出现（共 4 只）！先补强：把【兵】升到 Lv4 并种下。」；其余清场（`march`）只提示继续推进；第 4 关推进 `tip`；第 5 关 `second_strike` 分支生成最后一波并推进 `last_wave`，`last_wave` 分支推进 `tip`。`finishPromotionTo` 在第 3 关升变完成后置 `TUT.promoted = true` 并恢复玩家回合（不触发僵尸回合）。
  - 训练场过关弹窗与返回选关：`openTrainingLessonModal` 在第 1–4 关渲染「返回选关」（`exitToTrainingSelect`）与「进入下一关」（`advanceTraining`），第 5 关只渲染「完成训练」，说明文字为「训练场 5 关全部完成！点『完成训练』查看毕业总结，之后可以回到选关重温任意一关，也可以前往『经典模式』第一章开始 20 天防线。」；`showTrainingResult`（「训练营结束！」）主按钮为「回到选关」（`exitToTrainingSelect`）与「重温训练」（`startTrainingLevel(1)`）；`showResult` 训练失败分支按钮为「重新开始本关」与「返回选关」（`exitToTrainingSelect`）。`exitToTrainingSelect()` 停掉教程、关弹窗、`hide()`、`onExit('chapters')` 后调用 `deps.onOpenTrainingSelect()`；`main.js` 创建战斗时传入 `onOpenTrainingSelect: function () { if (menus) menus.openTrainingLevels(); }`，`menus.js` 返回 `openTrainingLevels`。`advanceTraining` → `finishAdventure()` 负责写入 `meta.trainingDone = true` 并弹出「训练营结束！」。第一、二章 `handleWaveCleared` 的 950ms 自动 `advanceToNextLevel` 分支不变（章节内过关仍自动进入下一关）。
  - 教程 / 菜单与排队：`btnHelp`（`openHelpModal` 打开 4 页「玩法教程」，关掉后浮窗仍停在原步骤）与 `btnMenu`（`confirmExit`）不再被 `tutorialActive()` 拦截，训练场里随时可点；训练场 `confirmExit` 弹出「游戏菜单」：说明「训练场不使用存档槽，也不会影响正式进度。可以随时回到选关，重选任意一关从『刚进关』的局面重新开始。」，按钮「继续训练」（primary，`UI.closeModal`）与「返回选关」（`danger-ghost`，`exitToTrainingSelect`）。浮窗 `ack` 步骤的「继续」按钮在 `ui.locked || ui.transitioning` 时点击会记下 `TUT.tipPending = step` 并提示「训练官：好的，这一步结算完就继续。」，`tutorialSync` 在解锁后自动 `tutorialAdvanceTo(pend.next)`；`tutorialSetIndex` / `tutorialStart` / `tutorialStop` / `tutorialCompleteLesson` 等重建或结束处清空 `tipPending`。`resize` 时若教程激活会调用 `tutorialPositionSoon()` 重新定位浮窗。
  - 第 5 关文案（`tutorialBuildSteps5` / `tutorialSync5` / `tutorialAfterAttack`）：`place_scene` 场景说明使用界面显示值「e8 出现了一只僵尸后（9 血），我方 e2 就位一辆满级车（攻 7 / 血 7）」；`strike_queen` 浮窗「满级车沿 e 列开火，打掉僵尸后 7 点血量（它还剩 2）」；命中后提示「僵尸后还剩 2 血！通常这回合结束后它就会反击打死 e2 的车——训练官替你按下了『时间暂停』：僵尸暂停一回合，你可以连续行动两次。」，不再出现 70 / 20 / 90 等内部数值。
- 界面（`js/menus.js`、`css/style.css`）：`openTrainingLevels()` 选关弹窗（5 行 `.save-row`，无存档 / 回溯按钮）；`renderTrainingCard()` 渲染训练场卡（`已毕业 / 未完成` 状态、`进入训练 / 重温训练` 按钮）；`refreshChapters` 副标题「训练场：5 关新手教程，选关直入（无需存档） · 每章 3 个存档槽位 · 第二章可直接挑战 · 通关一章解锁下一章」。
- 存档（`js/storage.js`）：`startTrainingLevel` 不绑定槽位（`runSlot = null`），训练中不写 `ch0:slot:*`；仅 `meta.trainingDone` 写入元数据。`storage.js` 仍识别 `chapter 0` 数据（归一化、关卡上限 5），旧槽位数据不会导致报错。
- 其它系统：第二章专属的 Boss / 钢铁之臂等逻辑对 chapter 0 安全空转；第 1 关外训练场均使用第一章商店、升级与三选一规则。

## 9. 验证记录

自动化：

```bash
node --check js/*.js
node --test tests/*.test.cjs        # 82 项全过（第一章 31 + 第二章 25 + 新功能 10 + 训练场 16）
```

`tests/training.test.cjs`（16 项）覆盖：

1. 训练场配置：chapter 0 沿用第一章规则与 5 关教学；
2. 训练场创建：第 1 关等待脚本放王，补给 1 万金币；
3. 第 1 关脚本：王放 e1 后生成 a8/c5/d8/g8 四只一级兵；
4. 训练场 AI：僵尸只走正下方，正下方有植物才原地攻击；
5. 第 1 关脚本流程：车→后→马→象依次击杀并推进第 2 关；
6. 第 2 关 AI：同列叠罗汉逐格前进，脚本马 h7→g6→f4→d3；
7. 第 2 关布阵：能量豆换位、铲子半价、车象药水满级；
8. 第 2 关：满级象穿透三兵，满级车清 a 列，后吃 d3 过关；
9. 第 2 关：双击 b7 或 d5 会被后抢走攻击，只能杀一只；
10. 训练第 3 关入口快照：车象已 Lv4、后在 b3、11 只射线僵尸兵；能量豆 + 8 次购买升后 Lv2，弹幕清场；
11. 训练第 3 关压境兵：a8/b8/c8/d8 共 4 只，e 列留空（重复生成跳过已占用格）；
12. 训练场入口快照：直接进入第 2/4/5 关还原「刚进关」局面，第 4/5 关清掉除王外植物；
13. 训练第 4 关：Lv2 践踏落点、Lv3 连续击倒、Lv4 999 攻击秒后与象；
14. 训练第 5 关：金币人+ 与金币人二选一、70 攻打 90 血后（界面显示 7 / 9）、时空爆弹、最后一波与推车×8 免费清屏；
15. 训练场存档：chapter 0 保留、关卡上限 5、槽位可写可回溯（存储层兼容）；
16. 训练场第 5 关结束后总进度算通关。

无头 Edge 端到端（本地临时脚本 `training-e2e-v2.cjs`，820×1000 竖屏视口，CDP 真实指针事件；14 个阶段 219 项断言全部通过，0 回退、0 页面脚本错误；`tutOverlapReport()` 的遮挡检查同时纳入棋盘 `#battle-canvas` 与可见的提示条 `#battle-message`，即每一步的「浮窗不遮挡控件 / 目标格」断言也覆盖「不遮挡棋盘、不遮挡提示条」）：

1. 标题「经典模式」→ 章节页第一张卡为训练场：「5 关选关直入（无需存档）」「未完成」「进入训练」。
2. 选关弹窗：标题「训练场 · 新兵营 · 选关」，5 行标题依次为「第 1 关 · 实战演练 … 第 5 关 · 紧急时刻 · 道具」，说明含「无需存档」、不含「新建存档 / 槽位 / 回溯」；「返回章节」关闭弹窗。
3. 直接进入第 2 关：HUD 金币 10000、训练 2/5、僵尸 7、全兵种 Lv1、能量豆可见且无开战按钮、道具全部按步骤锁定；能量豆拖棋盘后出现「开战 · 第 2 关」。直接进入第 3 关：金币 10000、僵尸 11、象 / 车满级、后 / 兵 / 马 Lv1、道具全锁、浮窗指向【后】兵种卡。直接进入第 4 关：金币 7600、僵尸 0、马 Lv1、其余满级、无能量豆、道具全锁、马卡高亮。直接进入第 5 关：金币 6450、僵尸 0、全兵种满级、无能量豆、道具栏同时展示「金币人」与「金币人+」（无「金币+」残留），仅「金币人+」可点（二选一锁定）；直入 2–5 关后均未毕业。
4. 第 1 关：玩法教程（4 页）随时可打开，关闭后训练官浮窗仍在原步骤；菜单弹窗按钮恰为「继续训练 / 返回选关」，「继续训练」留在战斗，「返回选关」离开战斗并弹出 5 行选关弹窗；重进第 1 关状态正常。选兵【兵】→「训练失败：第一步必须先选择【王】」；选王后放 a1 →「训练失败：王必须放到 e1」；失败弹窗只有「重新开始本关」1 个按钮，重开会重新弹出开场剧情并可继续。放王 e1 → 生成 4 只僵尸 → 依次放车 / 马 / 象 / 后 / 兵 → 能量豆出现但点其他兵种卡被拦截 → 拖车 a1→a8 先手 → 双击 d7 → 马 / 象收尾（僵尸 0）→ 过关后不自动弹结算，点「完成训练」→ 第 1 关完成弹窗按钮恰为「返回选关 / 进入下一关」→ 点「返回选关」回到 5 行选关弹窗 → 直入第 2 关。
5. 第 2 关：每一步（铲马、药水车、药水象、开战、象 / 车 / 后攻击）断言浮窗不遮挡兵种卡 / 道具 / 能量豆 / 目标格，铲子与药水卡带 `.tutorial-target` 高亮；拖能量豆到棋盘调整站位 → 象 c1→h1、后 d1→b3 → 铲 b1 马（10125）→ 铲 h4 兵（10175）→ 药水点车（9275）、药水点象（8375）→ 点「开战」→ 僵尸先行动一步 → 拖象到 b7 一次穿透三只（僵尸 4）→ 拖车到 a4 清 a 列（僵尸 1）→ 拖后到 d3 吃尸马（僵尸 0）→「完成训练」→ 第 2 关完成弹窗 →「进入下一关」。
6. 第 3 关：全程断言浮窗不遮挡控件 / 目标格，后卡、铲子、后·弹幕、药水卡、兵种卡依次带教学高亮。拖能量豆到【后】卡 → 首击进入确认态（不扣金币，浮窗「已点击 1 次」）→ 再点 8 次（金币 9200，后 Lv2，自动先手）→ 铲 a1（9450）、铲 h1（9600）→ 双击【后·弹幕】（金币 9200）：弹幕先把 11 只射线兵全部清空（HUD 僵尸 0，提示「弹幕清场！射线上的 11 只僵尸兵全部被清除。」，清场瞬间教学仍停在弹幕步骤）→ 实测延迟 838ms 后场上只出现 4 只新兵（HUD 僵尸 4，提示新兵在 a8–d8）→ 药水点兵（8300，兵满级，浮窗「只需 1 个」）→ 只在 h2 种 1 个兵（8200，提示满级兵已就位）→ 行军浮窗说明 Lv4 首步可走 1 或 2 格 → 点兵走位 h2→h4（两格）→ h4→h5→h6→h7→h8 触发升变（僵尸保持 4、不推进僵尸回合）：升变条 4 个兵种，后因上限禁用，马 / 象 / 车可选 → 选车 → 点 h1 落子 → 浮窗讲解升变知识（金币 8200，僵尸仍 4）→「完成训练」→ 第 3 关完成弹窗按钮「返回选关 / 进入下一关」→「进入下一关」。
7. 第 4 关：无能量豆、道具全锁 → 首击马卡进入确认态（不扣金币）→ 再点 3 次升 Lv2（7300）→ 点 c3 种马（7050，出现 a2 / b5 / d4 三兵）→ 拖马 c3→a2（践踏，僵尸 2）→ 浮窗刚出现「继续」时立刻点击：浮窗仍停在「践踏状态」讲解（不跳步）并排队（消息记录含「训练官：好的，这一步结算完就继续。」），僵尸回合结束后自动推进到「连续击倒」讲解（无需再次点击）→ 再点 4 次升 Lv3（6750）→ 拖 a2→b4（额外回合，僵尸 1）→ 拖 b4→d3（伏兵出现：f4 兵 / g2 后 / h4 象）→ 再点 4 次升 Lv4（6450，马满级显示可移动）→ 拖 d3→f4（僵尸 2）→ 拖 f4→g2（999 秒后，僵尸 1）→ 拖 g2→h4（清场，提示「第 4 关目标完成」）→「完成训练」→ 第 4 关完成弹窗 →「进入下一关」。
8. 第 5 关：每一步（金币人+、贪婪之瞳、先手车击、时空爆弹、二击、最后一波推车×8）断言浮窗不遮挡道具 / 控件与 e8 目标格，金币人+ / 贪婪之瞳 / 时空爆弹 / 推车×8 均带 `.tutorial-target` 高亮。初始金币 6450、仅「金币人+」可点 → 双击「金币人+」（5650；两格都显示「已持」并锁定）→ 双击「贪婪之瞳」（4150；显示「已激活」；e8 僵尸后 + e2 满级车出现，场景说明为「9 血」「攻 7 / 血 7」，不含 70 / 90）→ 拖车 e2→e8（浮窗「打掉僵尸后 7 点血量（它还剩 2）」，僵尸后剩 2 血未死，金币 4150，时间暂停讲解「还剩 2 血」且不含 20 血 / 70）→ 此时道具栏仅「时空爆弹」可点 → 双击「时空爆弹」（3800，显示「已启动」）→ 拖车 e2→e8 击杀（僵尸 32，金币 3825，浮窗「场上还剩 32 只僵尸」）→「推车×8」显示「免费」→ 双击「推车×8」（僵尸 0，金币 3825）→「完成训练」→ 第 5/5 关完成弹窗：说明含「训练场 5 关全部完成！点『完成训练』查看毕业总结」「回到选关」「第一章」，唯一按钮「完成训练」→「训练营结束！」弹窗：副标题列出金币人 / 贪婪之瞳 / 时空爆弹 / 推车，说明可回到选关或前往第一章，按钮恰为「回到选关 / 重温训练」。
9. 存档与毕业：此时 `localStorage` 仅 `pvzchess-remake:meta`（`trainingDone === true`），没有任何 `ch0` 键；点「回到选关」回到章节页并直接弹出 5 行选关弹窗，训练场卡显示「已毕业」、按钮「重温训练」、仍标注「5 关选关直入（无需存档）」；「重温训练」再次打开 5 行选关弹窗（无「新建存档」）。

另有独立的浮窗重叠探针（临时脚本 `probe-ui.cjs`）在 1440×900 横屏与 820×1000 竖屏下遍历 9 个关键教学步骤（L3 能量豆→后卡 / 后卡能量点击 / 铲车 / 后·弹幕；L5 金币人+ / 贪婪之瞳 / 先手车击 / 时空爆弹 / 最后一波推车×8），浮窗与兵种卡、道具卡、能量豆、底部操作条、右上角按钮、目标道具的重叠面积均为 0（`hit=0`）。

v1.5 棋盘遮挡专项探针（临时脚本 `probe-occlusion.cjs`，无头 Edge 用 `Emulation.setDeviceMetricsOverride` 固定视口，真实指针事件走完第 2 / 3 关全流程，每一步记录浮窗、棋盘、提示条、操作条矩形与覆盖的棋盘格，并核对画布像素尺寸与 CSS 尺寸一致）：

| 视口 | 第 2 关（11 步） | 第 3 关（14 步） |
|---|---|---|
| 1440×900 桌面横屏 | 0 遮挡（常规定位，浮窗在棋盘右侧） | 0 遮挡（常规定位；含兵到 h7 / h8、升变、提示步骤） |
| 1280×720 桌面横屏 | — | 0 遮挡（常规定位） |
| 1024×768 平板横屏 | 0 遮挡（常规定位） | 0 遮挡（常规定位） |
| 844×390 手机横屏 | 0 遮挡（9 步停靠） | 0 遮挡（12 步停靠） |
| 768×1024 平板竖屏 | 0 遮挡（11 步停靠） | 0 遮挡（14 步停靠） |
| 414×896 手机竖屏 | — | 0 遮挡（14 步停靠） |
| 390×844 手机竖屏 | 0 遮挡（11 步停靠，含 `bishop_attack` / `rook_attack`） | 0 遮挡（14 步停靠，含 `queen_barrage`、`promote`） |
| 375×667 手机竖屏 | 0 遮挡（11 步停靠） | — |
| 360×640 小屏竖屏 | 0 遮挡（11 步停靠） | 0 遮挡（14 步停靠） |

每个步骤快照均满足：浮窗∩棋盘 = 0、浮窗∩提示条 = 0、浮窗∩底部控件（兵种卡 / 道具卡 / 能量豆 / 操作条）= 0、浮窗∩当前目标格 = 0、浮窗覆盖棋盘格数 = 0、画布 `canvas.width / dpr` 与压缩后的 CSS 尺寸一致（`tutorialSyncCanvasSize` 生效，停靠压缩棋盘后点击 / 拖拽命中正常）、页面脚本错误 0。
