# 植物大战僵尸国际象棋版（重制版）

国际象棋 × 植物大战僵尸的 PVE 塔防小游戏：白方（植物）守卫己方王，僵尸从棋盘上方进攻。
纯 HTML + CSS + 经典脚本（无 ES 模块、无构建、无 npm 依赖），**双击 `index.html` 即可游玩**，不需要任何启动器或本地服务器。

publisher: **cyzhou2**

## 快速开始

1. 双击打开 `index.html`（推荐 Edge / Chrome）。
2. 标题页点击「20 天模式」→ 选择第一章 → 「进入冒险」。
3. 在存档管理里新建一个存档（每章 3 个槽位；已有存档可打开 / 删除）→ 在白方 1–4 行任意空格放置国王，随后每波按提示三选一、购买植物、行动。

## 操作要点

- 商店点击一次只买一株植物，落子后自动退出购买状态。
- 铲子免费：点铲子再点植物，或把铲子拖到植物上即可铲除，返还半价金币。
- 放王 / 种植物 / 移动植物时棋盘格有落点虚影，指针跟随圆形虚影；使用道具与拖拽铲子同样有虚影提示。

## 当前内容

| 内容 | 状态 |
|---|---|
| 第一章 · 白天 · 前院草坪（20 天） | 可玩 |
| 第二章 ~ 第五章（黑夜/泳池/迷雾/屋顶） | 留白（解锁链已实现：通关上一章后解锁，进入后为「敬请期待」占位页） |
| 无尽模式 | 留白（占位页） |

## 目录结构

```
index.html          入口（按顺序加载 19 个经典脚本）
css/style.css       PvZ 95 版风格全部样式
js/data.js          数值与文案配置（PVZ.D）
js/board.js         棋盘坐标 / 寻路辅助
js/rules.js         攻击范围 / 目标计算
js/errors.js        错误码与文案
js/upgrades.js      升级与超能药水
js/promotion.js     兵升变
js/combat.js        伤害与击杀事件
js/ai.js            僵尸两态 AI
js/shop.js          商店 / 道具 / 能量购买
js/state.js         局内状态构造
js/progression.js   回合推进 / 波次 / 胜负 / 计分
js/storage.js       存档（localStorage，按章节分槽）
js/ui-kit.js        通用 UI（弹窗 / 元素构建）
js/audio.js         Web Audio 合成音效
js/render.js        Canvas 棋盘渲染与特效
js/replay.js        僵尸回合视觉回放
js/battle.js        战斗界面控制器
js/menus.js         标题 / 章节 / 存档管理 / 占位页
js/main.js          启动与屏幕切换
tests/core.test.cjs 领域规则回归测试（Node）
docs/               设计文档
```

## 存档

- localStorage 前缀 `pvzchess-remake:`，包含元数据 `meta` 与每章固定 3 个槽位 `ch{n}:slot:{1-3}`。
- 进入可玩章节先打开存档管理：空槽新建存档；已有存档可打开或删除；冒险自动写入当前槽位。
- 失败时保留最后一次自动存档，可从章节界面重新打开；标题页「重置进度」会清空全部存档与纪录。

## 开发与验证

```bash
# 语法检查（逐个文件）
node --check js/data.js

# 领域规则回归测试（29 项）
node --test tests/core.test.cjs
```

调试：战斗界面键入 `debug`（键盘依次按下 d-e-b-u-g）可开启调试面板（加金币 / 重置兵种等级 / 跳关），使用后本局存档会标记 debug。

## 规则

完整规则与数值见 `docs/01_game_design.md`。
