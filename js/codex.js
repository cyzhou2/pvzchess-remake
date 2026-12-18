// codex.js — 图鉴：常驻「章节 / 类别（植物·僵尸·道具·生存日记）」两行标签，记住上次浏览位置
(function (global) {
  'use strict';

  var PVZ = global.PVZ || {};
  var D = PVZ.D;
  var UI = PVZ.ui;
  var KIND = D.KIND;

  var CN = { 1: '一', 2: '二', 3: '三', 4: '四', 5: '五' };
  var CATS = [
    { id: 'plant', label: '植物', icon: '♙', sub: '走法 · 费用 · 升级所需能量 · 每级数值与功能' },
    { id: 'zombie', label: '僵尸', icon: '♟', sub: '走法 · 每级数值 · 行动逻辑' },
    { id: 'item', label: '道具', icon: '✚', sub: '价格 · 用途' },
    { id: 'diary', label: '生存日记', icon: '☰', sub: '20 天内每天出场的僵尸一览' }
  ];

  // ══════════════════════════════ 文案数据 ══════════════════════════════
  // 植物：note 为本章公共规则，levels 按等级顺序写「功能解锁」
  var PLANT_TEXT = {
    PAWN: {
      blurb: { 1: '最便宜的前排，逐级铺开攻击方向，满级才能前进并冲线升变。', 2: '开局就能扫到前方三格的前排，成长集中在目标数与血量。' },
      attack: {
        1: '近战 1 格：Lv1 打左前、右前；Lv2 起加正前；Lv3 起再加正左、正右（共 5 格）。',
        2: '近战 1 格：始终覆盖左前、正前、右前三格（Lv3 起再加正左、正右）。'
      },
      move: {
        1: 'Lv1–Lv3 不能移动；Lv4 起可向前 1 格（身处第 2 行且正前方两格皆空时可一次走 2 格）。',
        2: 'Lv1–Lv3 不能移动；Lv4 起可向前 1 格（身处第 2 行且正前方两格皆空时可一次走 2 格）。'
      },
      levels: {
        1: [
          '左前 / 右前两格近战，最多命中 1 个目标',
          '增加正前方；最多同时命中 2 个目标',
          '增加正左 / 正右；最多同时命中 3 个目标',
          '可向前移动；抵达第 8 行触发升变'
        ],
        2: [
          '左前 / 正前 / 右前三格近战，最多命中 1 个目标',
          '血量 1 → 2；最多同时命中 2 个目标',
          '攻击 1 → 1.5、血量 2 → 4；最多同时命中 3 个目标',
          '可向前移动；抵达第 8 行触发升变'
        ]
      },
      contrast: '第一章兵靠逐级解锁攻击方向，第二章兵一开始就打三格、靠目标数与血量成长。',
      note: {
        1: [
          '兵是唯一只能种在第 2 行的兵种。',
          '升变：兵抵达第 8 行后，可选一个尚未满额的马 / 象 / 车 / 后，落回白方 1–4 行的空格并继承该兵种的全局等级；升变算作本次行动。四种兵种全部满额时，兵不能踏入第 8 行。'
        ],
        2: [
          '兵是唯一只能种在第 2 行的兵种。',
          '升变：兵抵达第 8 行后，可选一个尚未满额的马 / 象 / 车 / 后，落回白方 1–4 行的空格并继承该兵种的全局等级；升变算作本次行动。四种兵种全部满额时，兵不能踏入第 8 行。',
          '第二章兵更硬（Lv3 起血量 4），适合在甲板上顶住船员近战。'
        ]
      }
    },
    KNIGHT: {
      blurb: { 1: '跳「日」字近战，满级践踏能一击秒杀后与王。', 2: '机制与第一章一致，但升级更贵（每级 4 点能量）。' },
      attack: {
        1: '走「日」字（国际象棋马步）：8 个日字格上有僵尸即可攻击，单目标，可越过棋盘上的任意棋子。',
        2: '走「日」字（国际象棋马步）：8 个日字格上有僵尸即可攻击，单目标，可越过棋盘上的任意棋子。'
      },
      move: {
        1: 'Lv2 起可按「日」字移动，落点须在白方 1–4 行的空格（可越子）。',
        2: 'Lv2 起可按「日」字移动，落点须在白方 1–4 行的空格（可越子）。'
      },
      levels: {
        1: [
          '日字近战，单目标',
          '解锁移动；击杀 1–4 行的僵尸后立刻落到该僵尸的格子（「践踏他们！」）',
          '解锁践踏连击：践踏后获得额外回合，只能继续用这匹马攻击（商店仍可打开），点「结束连击」或铲掉它即交出回合',
          '践踏后本回合（含连击期间）攻击力临时变为 999，可一击带走尸后 / 尸王，也能无视二级僵尸的免死'
        ],
        2: [
          '日字近战，单目标',
          '解锁移动；击杀 1–4 行的僵尸后立刻落到该僵尸的格子（「践踏他们！」）',
          '解锁践踏连击：践踏后获得额外回合，只能继续用这匹马攻击（商店仍可打开），点「结束连击」或铲掉它即交出回合',
          '践踏后本回合（含连击期间）攻击力临时变为 999，可一击带走水手长 / 船长，也能无视二级僵尸的免死'
        ]
      },
      contrast: '两章的马数值、机制完全一致，只是第二章每级升级需要 4 点能量（第一章 3 点）。',
      note: {
        1: ['践踏只在被击杀的僵尸位于 1–4 行时触发；铲掉正在连击的马会立刻结束连击。'],
        2: ['践踏只在被击杀的僵尸位于 1–4 行时触发；铲掉正在连击的马会立刻结束连击。', '给马装备「钢铁之臂」后它不再践踏，也就拿不到连击回合。']
      }
    },
    BISHOP: {
      blurb: { 1: '斜线远程狙击手，射程不限、逐级增加穿透目标数。', 2: '整条斜线无限穿透，但每次开火都要向后撤 1 格，操作不当会坠海。' },
      attack: {
        1: '斜线远程：选定一个斜线方向，穿透该方向最近的若干僵尸（空格跳过，遇到己方植物停止）。',
        2: '斜线远程：点击斜线上的一个僵尸，整条斜线全部穿透（不限目标数，空格跳过，遇己方植物停止）；Lv2 起可改打上 / 下 / 左 / 右相邻的 1 个僵尸（近战，不触发后撤）；Lv3 起可用行动条上的「四向齐射」。'
      },
      move: {
        1: 'Lv4 起可沿斜线滑行，遇任意棋子挡路，落点限白方 1–4 行的空格。',
        2: 'Lv4 起可沿斜线滑行，遇任意棋子挡路，落点限白方 1–4 行的空格。'
      },
      levels: {
        1: [
          '每条斜线最多命中 1 个目标（射程不限）',
          '穿透同方向前 2 个目标',
          '穿透同方向前 3 个目标',
          '可沿斜线移动'
        ],
        2: [
          '斜线整条无限穿透；每次开火后向反方向后撤 1 格——后撤格是空格就落过去，被任意棋子挡住则原地不动，出棋盘则象直接坠海阵亡',
          '攻击 4 → 4.5；新增上下左右相邻近战（单目标、不后撤）',
          '血量 4 → 5；解锁「四向齐射」：向 4 条斜线各打最近的 1 个僵尸（不穿透、不后撤）',
          '攻击 4.5 → 5；可沿斜线移动'
        ]
      },
      contrast: '第一章的象是安全的远程穿透；第二章改成无限穿透 + 后撤风险，输出更高但需要留意站位。',
      note: {
        1: ['升级只加攻击 / 血量与可穿透的目标数，斜线射程本身始终是贯通的。'],
        2: ['后撤是双刃剑：在第 1 行向斜前（行号增大的方向）开火、或贴着 a / h 列向边线外开火，都会退到棋盘外而坠海阵亡。',
            '装备「钢铁之臂」的象不再后撤，也就绝对安全。']
      }
    },
    ROOK: {
      blurb: { 1: '直线远程炮台，一条线打穿半个棋盘。', 2: '从单发狙击进化成穿透子弹 + 冲撞，是第二章的清场主力。' },
      attack: {
        1: '直线远程（上 / 下 / 左 / 右）：穿透选定方向最近的若干僵尸（空格跳过，遇到己方植物停止）。',
        2: '直线远程（上 / 下 / 左 / 右）：Lv1 打该方向最近的 1 个僵尸；Lv2 起改为穿透子弹；Lv3 起还能选择「冲撞」。'
      },
      move: {
        1: 'Lv4 起可沿直线滑行，遇任意棋子挡路，落点限白方 1–4 行的空格。',
        2: 'Lv4 起可沿直线滑行，遇任意棋子挡路，落点限白方 1–4 行的空格。'
      },
      levels: {
        1: [
          '该方向最近的 1 个目标（射程不限）',
          '穿透同方向前 2 个目标',
          '穿透同方向前 3 个目标',
          '可沿直线移动'
        ],
        2: [
          '直线单目标射击（该方向最近的 1 个僵尸）',
          '攻击 5 → 7：改为穿透子弹，沿该方向一路打到棋盘边缘（或己方植物前），路径上每个僵尸受 1 倍攻击',
          '攻击 7 → 8、血量 5 → 6：解锁「冲撞」——车沿直线冲出再折返（自身位置不变），路径上除终点外的僵尸受 2 倍攻击、终点格僵尸受 1 倍攻击，每个僵尸只结算一次',
          '攻击 8 → 8.5、血量 6 → 7.5：可沿直线移动'
        ]
      },
      contrast: '第一章的车是稳定的多目标穿透；第二章的车前两级只有单发 / 穿透二选一，但 Lv3 的冲撞爆发更高。',
      note: {
        1: ['己方植物会挡在直线中间，把车架在后排可以让射线更长。'],
        2: ['己方植物同样会挡住子弹与冲撞路径。', '「钢铁之臂」不影响车的冲撞，装甲车照样能撞。']
      }
    },
    QUEEN: {
      blurb: { 1: '八方向远程，场上唯二的稀缺火力，满费重注。', 2: '攻 9 / 血 10 的海上杀器，Lv2 解锁「处决」与弹幕。' },
      attack: {
        1: '八方向远程（横、竖、斜）：每个方向取最近的 1 个僵尸，一次攻击最多命中 1 个目标。',
        2: '八方向远程（横、竖、斜）：每个方向取最近的 1 个僵尸；Lv2 起最多同时命中 2 个目标，并能「处决」正前方两格内的僵尸。'
      },
      move: {
        1: 'Lv2 起可沿八方向滑行，遇任意棋子挡路，落点限白方 1–4 行的空格。',
        2: 'Lv3 起可沿八方向滑行，遇任意棋子挡路，落点限白方 1–4 行的空格。'
      },
      levels: {
        1: [
          '八方向射线，每方向最近 1 个目标（单次攻击 1 个）',
          '解锁移动；解锁道具「后·弹幕」（400 金，消耗本次行动）'
        ],
        2: [
          '八方向射线，每方向最近 1 个目标（单次攻击 1 个）',
          '解锁「处决」：点选正前方第 1 或第 2 格的僵尸，直接清空这两格内的所有僵尸，无视血量与二级免死；最多同时攻击 2 个目标；解锁「后·弹幕」',
          '攻击 9 → 12、血量 9 → 10：解锁八方向移动'
        ]
      },
      contrast: '第一章的 Lv2 解锁移动；第二章的移动推迟到 Lv3，但 Lv2 的处决可以直接抹掉二级僵尸。',
      note: {
        1: ['场上同时最多 1 株后；后·弹幕需要 Lv2+ 的后才能发动。'],
        2: ['场上同时最多 1 株后；后不能被装备「钢铁之臂」。',
            '处决的判定是「同列 + 行号大 1 或 2」，所以把后摆在纵列后方就能秒掉贴脸的两个二级僵尸；第 20 天对水手长同样生效。']
      }
    },
    KING: {
      blurb: { 1: '不能攻击也不能移动，被打一下就输。', 2: '从靶子变成近战单位：Lv1 就能打身边，Lv4 可以走位。' },
      attack: {
        1: '不能攻击。',
        2: '近战 1 格：攻击周围 8 格内的 1 个僵尸，Lv1 起就能出手。'
      },
      move: {
        1: '不能移动。',
        2: 'Lv1–Lv3 不能移动；Lv4 起可向周围 8 格移动 1 步，落点限白方 1–4 行的空格。'
      },
      levels: {
        1: ['镇守白方半场：开局放在 1–4 行的任意空格；不可攻击、不可移动、不可铲除，也无法升级。'],
        2: [
          '镇守白方半场：开局放在 1–4 行的任意空格；不可铲除；周围 8 格近战，单目标。',
          '攻击 2 → 3、血量 1 → 2',
          '攻击 3 → 5、血量 2 → 3',
          '可向周围 8 格移动 1 步（血量仍为 3）'
        ]
      },
      contrast: '第一章的王是纯血量 0 的失败判定；第二章给了王攻 2 / 血 1 起手和完整升级线，能自己清贴身的小兵。',
      note: {
        1: ['王阵亡即本关失败；它的血量按 0 计，任何一次僵尸攻击都会带走它。',
            '第一章的三选一与超能药水都不能作用在王身上。'],
        2: ['王阵亡同样直接判负，但 Lv1 血量 1 能扛住一次普通船员点射。',
            '第二章的王可以升级（每级 2 点能量），也能用「满级药水」瞬间拉到 Lv4。',
            '王不能被铲子铲除，不能被装备「钢铁之臂」，金铲也无法强杀它。']
      }
    }
  };

  var PLANT_NOTE = [
    '兵只能种在第 2 行；其余兵种（含王）限白方 1–4 行的空格。',
    '同类兵种有场上数量上限：兵 8、王 1、马 / 象 / 车 / 后各 2。',
    '植物等级是「全局兵种等级」，本章节所有同名植物共享，跨天保留。',
    '升级三条途径：① 花 100 金买 1 点升级能量，再点该兵种卡确认；② 把右上角能量豆拖到该兵种卡（每回合 1 次，免费）；③ 买药水让兵种瞬间满级。',
    '到达满级后不再需要能量，该兵种剩余能量会清零。'
  ];

  // 生存日记表尾注（Boss 日 / 特殊日）
  var DIARY_NOTES = {
    1: '第 20 天是 Boss 日：8 只尸兵 + 尸后 + 尸王。尸王不会普通攻击，但每走一步都会强杀落点 3×3 范围内的所有植物（详见「僵尸 › 尸王」）。',
    2: '第 10 天是水手长唯一出场的一天；第 20 天只有僵尸船长——甲板清空时它会召唤一波船员，血量归零（或召唤波数耗尽）后变身死战（详见「僵尸 › 僵尸船长」）。'
  };

  var MOVE_LABEL = {
    pawn: '前进 / 左右 1 格',
    knight: '日字跳（可越子）',
    bishop: '斜线滑行',
    rook: '直线滑行',
    queen: '八方向滑行',
    king_cn: '每回合 3 步（十字）',
    none: '不移动'
  };

  var ZOMBIE_LEGEND = {
    1: [
      '行动顺序：尸兵 → 二级尸兵 → 尸马 → 尸象 → 尸车 → 尸后 → 尸王。',
      '上线概率 = 自身基础智商 + 场上存活、威望更高的僵尸提供的威望智商，上限 95%。上线时走「最靠近白方王」的最优解，离线时随机移动。',
      '每个僵尸每回合：能攻击就先攻击（单目标，优先打血量最低的植物，白方王视为血量最低），不能攻击才移动，两者都不行则原地不动。',
      '二级僵尸免疫一级伤害：受到 ≤10 点（即 1 倍血量）的攻击不会死，而是被击退 1 格（连同身后一串僵尸一起被推，推出棋盘即溺亡）并退化成一级的样子。',
      '出场节奏：第 1–8 天为 1 → 8 只尸兵；第 9–12 天是 4 只尸兵 + 2 只重僵尸（马 / 象 / 车 / 后）；第 13–16 天换成 3 只二级尸兵 + 2 只重僵尸；第 17–19 天纯重僵尸混编；第 20 天为 8 只尸兵 + 尸后 + 尸王。'
    ],
    2: [
      '行动顺序：普通船员 → 普通船员·2 → 刀手警卫 → 刀手警卫·2 → 枪手 → 枪手·2 → 特种警卫 → 特种警卫·2 → 水手长 → 僵尸船长。',
      '上线概率 = 自身基础智商 + 场上存活、威望更高的僵尸提供的威望智商，上限 95%。上线时走「最靠近白方王」的最优解，离线时随机移动。',
      '能攻击就先攻击（单目标，优先血量最低的植物，白方王视为血量最低），不能攻击才移动。',
      '二级僵尸免疫一级伤害：受到 ≤10 点（即 1 倍血量）的攻击不会死，而是被击退 1 格（连同身后一串僵尸一起被推，推出棋盘即落海）并退化成一级的样子。',
      '出场节奏：第 1–4 天每天 2×天数 只普通船员；第 5–10 天固定 8 只船员压在第 7 行，再逐日加入刀手 / 枪手 / 特种警卫，第 10 天出现水手长；第 11–19 天同样的编制全部换成二级版本；第 20 天只有僵尸船长。'
    ]
  };

  var ZOMBIE_GROUPS = {
    1: [
      {
        id: 'pawn', name: '尸兵', kind: KIND.ZOMBIE_PAWN, style: '兵形推进',
        tiers: [
          { label: 'Lv1 尸兵', kind: KIND.ZOMBIE_PAWN, trait: '最基础的僵尸' },
          { label: 'Lv2 二级尸兵', kind: KIND.ZOMBIE_PAWN2, trait: '免疫一级伤害并被击退，退化后按 Lv1 行动' }
        ],
        move: '向白方方向（行号减小）前进 1 格，或向左、向右 1 格；不走斜线、不后退，落点须为空。',
        attack: '远程点射正前、左、右、左前、右前共 5 格内的植物，单目标。',
        logic: '上线时优先攻击可命中的植物，否则挑曼哈顿距离最接近白方王的格子推进。第 1–16 天的主力，第 20 天再随尸王压一次。'
      },
      {
        id: 'knight', name: '尸马', kind: KIND.ZOMBIE_KNIGHT, style: '日字跳',
        tiers: [{ label: 'Lv1', kind: KIND.ZOMBIE_KNIGHT, trait: '攻 3 / 血 3.5' }],
        move: '走「日」字（国际象棋马步），可越子，落点须为空格。',
        attack: '8 个日字格内的植物，单目标；能跳进白方第 1 行偷袭后排。',
        logic: '第 9 天首次登场（d8、e8 两只），之后与象 / 车 / 后轮换。智商 30，威望只低于尸后与尸王。'
      },
      {
        id: 'bishop', name: '尸象', kind: KIND.ZOMBIE_BISHOP, style: '斜线远程',
        tiers: [{ label: 'Lv1', kind: KIND.ZOMBIE_BISHOP, trait: '攻 3.5 / 血 4' }],
        move: '沿斜线滑行，遇任意棋子挡路，落点须为空。',
        attack: '斜线方向最近的 1 个植物（单目标，射程不限）。',
        logic: '第 10 天登场，专门点射斜线上的后排；用己方植物挡住斜线可以减伤。'
      },
      {
        id: 'rook', name: '尸车', kind: KIND.ZOMBIE_ROOK, style: '直线远程',
        tiers: [{ label: 'Lv1', kind: KIND.ZOMBIE_ROOK, trait: '攻 5 / 血 5' }],
        move: '沿上 / 下 / 左 / 右直线滑行，遇任意棋子挡路，落点须为空。',
        attack: '直线方向最近的 1 个植物（单目标，射程不限）。',
        logic: '第 11 天登场，整条纵列都是它的射界——不要把兵孤零零顶在它前面。'
      },
      {
        id: 'queen', name: '尸后', kind: KIND.ZOMBIE_QUEEN, style: '八方向远程',
        tiers: [{ label: 'Lv1', kind: KIND.ZOMBIE_QUEEN, trait: '攻 10 / 血 9，威望最高' }],
        move: '沿横、竖、斜八个方向滑行，遇任意棋子挡路，落点须为空。',
        attack: '八方向中每个方向最近的 1 个植物（单目标，射程不限），攻 10 一下就能带走大多数植物。',
        logic: '第 12 天登场，第 20 天与尸王同行。智商 80 几乎每回合都上线，是第一章最危险的单位。'
      },
      {
        id: 'king', name: '尸王', kind: KIND.ZOMBIE_KING, style: '3×3 强杀',
        tiers: [{ label: 'Lv1', kind: KIND.ZOMBIE_KING, trait: '攻 0（仅展示）/ 血 40' }],
        move: '每回合连续行动最多 3 步，每步只走上 / 下 / 左 / 右相邻的空格（不走斜线、不越子），上线时朝白方王逼近。',
        attack: '不进行普通射击——每走完一步就强杀脚下 3×3 范围内的所有植物（无视血量，护不住）。',
        logic: '只在第 20 天出现。硬打要打很多下（血 40），用 Lv4 马的践踏（攻击 999）或 Lv2 后的处决可以一击带走；把它挡在 3×3 之外是唯一的安全距离。',
        notes: ['击杀尸王同样吃「贪婪之瞳」的 25 金币掉落。']
      }
    ],
    2: [
      {
        id: 'crew', name: '普通船员', kind: KIND.ZOMBIE_CREW, style: '兵形推进',
        tiers: [
          { label: 'Lv1 普通船员', kind: KIND.ZOMBIE_CREW, trait: '最基础的僵尸' },
          { label: 'Lv2 普通船员·2', kind: KIND.ZOMBIE_CREW2, trait: '免疫一级伤害并被击退，退化后按 Lv1 行动' }
        ],
        move: '向白方方向（行号减小）前进 1 格，或向左、向右 1 格；不走斜线、不后退，落点须为空。',
        attack: '远程点射正前、左、右、左前、右前共 5 格内的植物，单目标。',
        logic: '第 1 天起铺满甲板，第 5 天起每天固定 8 只在第 7 行；第 11 天起全部换成二级版本，且是船长召唤的主要兵力。'
      },
      {
        id: 'saber', name: '刀手警卫', kind: KIND.ZOMBIE_SABER, style: '日字跳',
        tiers: [
          { label: 'Lv1 刀手警卫', kind: KIND.ZOMBIE_SABER, trait: '攻 3 / 血 3.5' },
          { label: 'Lv2 刀手警卫·2', kind: KIND.ZOMBIE_SABER2, trait: '攻 4 / 血 4.5，免疫一级伤害' }
        ],
        move: '走「日」字（国际象棋马步），可越子，落点须为空格。',
        attack: '8 个日字格内的植物，单目标。',
        logic: '第 5 天登场 1 只，第 6 天起成对出现；船长变身后的残兵里也有 1 只二级刀手。'
      },
      {
        id: 'gunner', name: '枪手', kind: KIND.ZOMBIE_GUNNER, style: '斜线远程',
        tiers: [
          { label: 'Lv1 枪手', kind: KIND.ZOMBIE_GUNNER, trait: '攻 3.5 / 血 4' },
          { label: 'Lv2 枪手·2', kind: KIND.ZOMBIE_GUNNER2, trait: '攻 5 / 血 5，免疫一级伤害' }
        ],
        move: '沿斜线滑行，遇任意棋子挡路，落点须为空。',
        attack: '斜线方向最近的 1 个植物（单目标，射程不限）。',
        logic: '特殊：能开枪就开枪；已上线却没有目标时选择原地不动（不推进），离线时才移动 1 步。所以它会卡在斜线上，靠走位躲不掉，只能用别的僵尸当盾或先手点掉。'
      },
      {
        id: 'guard', name: '特种警卫', kind: KIND.ZOMBIE_GUARD, style: '直线远程',
        tiers: [
          { label: 'Lv1 特种警卫', kind: KIND.ZOMBIE_GUARD, trait: '攻 5 / 血 4.5' },
          { label: 'Lv2 特种警卫·2', kind: KIND.ZOMBIE_GUARD2, trait: '攻 7 / 血 6，免疫一级伤害' }
        ],
        move: '沿上 / 下 / 左 / 右直线滑行，遇任意棋子挡路，落点须为空。',
        attack: '直线方向最近的 1 个植物（单目标，射程不限）。',
        logic: '特殊：能开枪就开枪；已上线且无目标时可以连续移动最多 2 步（每一步都可能踩中陷阱），离线时只移动 1 步。第 9 天登场，是跑得最快的远程僵尸。'
      },
      {
        id: 'qm', name: '水手长', kind: KIND.ZOMBIE_QM, style: '八方向远程',
        tiers: [{ label: 'Lv1', kind: KIND.ZOMBIE_QM, trait: '攻 13 / 血 11，场上限 1 只' }],
        move: '沿横、竖、斜八个方向滑行，遇任意棋子挡路，落点须为空。',
        attack: '八方向中每个方向最近的 1 个植物（单目标，射程不限），攻 13 足以一枪带走满级车 / 象。',
        logic: '第 10 天出场。特殊机制「潜水」：当她是场上最后一只僵尸时会自动潜入水中，当日直接算过关，第二天以满血随机回到 6–8 行的空格（铲子 / 推车 / 金铲都拿她没办法）。',
        notes: ['只有第 10 天那只水手长会潜水；第 20 天船长召唤出来的水手长不会潜水。', '金铲的强杀、Lv4 马的践踏、Lv2 后的处决可以越过她的血量硬吃；用后·弹幕清场时要记得她可能还剩最后一格血。']
      },
      {
        id: 'captain', name: '僵尸船长（Boss）', kind: KIND.ZOMBIE_CAPTAIN, style: '召唤',
        tiers: [{ label: 'Lv1', kind: KIND.ZOMBIE_CAPTAIN, trait: '血 90（血条按 900 计）' }],
        move: '不移动：固定在 e8（第 8 行第 5 列），全程待在原地。',
        attack: '不对植物发动攻击（面板攻 20 仅作展示）。',
        logic: '第 20 天唯一的敌人。当甲板上没有其他僵尸时开一波召唤：从卡池（8 普通船员·2 / 2 刀手·2 / 2 枪手·2 / 2 特种警卫·2 / 1 水手长）随机抽 6 只放进 6–8 行空格，每波消耗自身 1/6 最大生命（15 血），最多 6 波；当前波未清空不会召唤下一波。血量归零或召唤耗尽后「船长的遗志」发动，变身为 8 普通船员·2 + 1 刀手警卫·2 + 1 枪手·2 死战到底。',
        notes: ['陷阱对船长造成 30 点伤害（1/3 最大生命；普通僵尸是即死）。船长固定在 e8，当天不能把陷阱埋在它脚下——但陷阱可以跨天保留：第 1–19 天先把陷阱放在 e8，第 20 天船长现身时即触发。',
            '第 20 天禁用单列小推车；「小推车 ×8」会清掉所有召唤物并把船长血量压到 0，直接逼出变身。',
            '击杀召唤出来的僵尸吃「贪婪之瞳」掉落；船长本身只在被击杀/结算时算一次。']
      }
    ]
  };

  var ITEM_TEXT = {
    SUPER_POTION: {
      glyph: '✚', type: '主动 · 选兵种',
      use: {
        1: '点药水再点一张兵种卡（或把药水直接拖到卡上）：该兵种的全局等级瞬间拉满，之后本章节每一天都以满级上场。',
        2: '点药水再点一张兵种卡（或把药水直接拖到卡上）：该兵种的全局等级瞬间拉满，之后本章节每一天都以满级上场。'
      },
      notes: {
        1: ['第一章的药水不能对王使用（第一章王不可升级）。', '兵种已经满级时无法购买。'],
        2: ['第二章的药水可以对王使用（王最高 Lv4）。', '兵种已经满级时无法购买。']
      }
    },
    GOLD_GAINER: {
      glyph: '◉', type: '被动 · 持续',
      use: {
        1: '买下后每波（每天）结束固定 +50 金币，是本关之后几关的经济基础。',
        2: '买下后每波（每天）结束固定 +50 金币，是本关之后几关的经济基础。'
      },
      notes: ['金币人与金币人+ 合计只能持有 1 个。', '点击需二次确认（再点一次），也可以直接拖到空位放下。']
    },
    GOLD_GAINER_PLUS: {
      glyph: '◉', type: '被动 · 持续',
      use: {
        1: '金币人的升级版：每波（每天）结束固定 +100 金币。',
        2: '金币人的升级版：每波（每天）结束固定 +100 金币。'
      },
      notes: ['与金币人共占同 1 个名额，先买金币人再买 + 号不会叠加。', '点击需二次确认。']
    },
    CART: {
      glyph: '☄', type: '主动 · 选一列',
      use: {
        1: '购买后点一列（或把推车拖到该列）：清空这一列的所有僵尸。',
        2: '购买后点一列（或把推车拖到该列）：清空这一列的所有僵尸。'
      },
      notes: {
        1: ['无视二级僵尸的免死免疫，直接移除。', '推车击杀不计入「贪婪之瞳」的金币掉落。'],
        2: ['无视二级僵尸的免死免疫，直接移除。', '推车击杀不计入「贪婪之瞳」的金币掉落。', '第 20 天（船长甲板）禁止使用小推车，只能用推车 ×8。']
      }
    },
    CART_X8: {
      glyph: '☄☄', type: '主动 · 全屏',
      use: {
        1: '一次性清空全屏所有僵尸，通常直接结算过关。',
        2: '一次性清空全屏所有僵尸。第 20 天的效果改为：清掉船长的召唤物并把船长血量压到 0，逼出变身。'
      },
      notes: ['每局开局赠送一次免费购买（之后按 1000 金计）。', '点击需二次确认，也可以直接拖到棋盘上触发。']
    },
    SHOVEL: {
      glyph: '⛏', type: '工具 · 免费',
      use: { 1: '点击铲子进入铲除模式，再点植物（或把铲子拖到植物上）铲除它，返还该兵种种植价的一半金币。', 2: '' },
      notes: ['第一章的铲子不要钱、不限量。', '王不能被铲除。', '铲除不消耗本回合的行动，但铲掉正在践踏连击的马会结束连击。']
    },
    SHOVEL_WOOD: {
      glyph: '⛏', type: '工具 · 4 次',
      use: { 2: '买下一把木铲：最多铲除 4 个植物，每个返还该兵种种植价的一半金币。' },
      notes: ['第二章的铲子要买，且一次只能持有 1 把（用完或换购前不能再买）。', '王不能被铲除；铲掉正在践踏连击的马会结束连击。']
    },
    SHOVEL_IRON: {
      glyph: '⛏', type: '工具 · 8 次',
      use: { 2: '买下一把铁铲：最多铲除 8 个植物，每个返还该兵种种植价的一半金币。' },
      notes: ['一次只能持有 1 把铲子；已持有木铲时不能直接买铁铲（先用完）。', '王不能被铲除。']
    },
    SHOVEL_GOLD: {
      glyph: '⛏', type: '工具 · 无限 + 强杀 2 次',
      use: { 2: '买下一把金铲：无限次铲除植物（半价返还），此外可以选择 2 只僵尸直接强杀。' },
      notes: ['强杀无视血量与二级免死，但不能杀水手长与船长。', '强杀计入击杀数，也吃「贪婪之瞳」的 25 金币掉落。', '铲除正在践踏连击的马会结束连击。']
    },
    TRAP: {
      glyph: '⌗', type: '主动 · 埋伏',
      use: { 2: '点道具再点棋盘空格（或直接把道具拖到空格上）布置：只能选没有僵尸也没有植物的空格，全盘 1–8 行任意格；普通僵尸踩中（或正好在陷阱格出生）即死。' },
      notes: ['场上同时只能有 1 个陷阱，触发后才能再买；未触发可跨天保留。',
        '友伤：己方植物移动踩到陷阱格（兵前进、象后坐等）同样会被处决，陷阱消耗；布置阶段不能把植物种 / 移到陷阱格上，也不能升变落在陷阱格。',
        '对僵尸船长造成 30 点伤害（1/3 最大生命），不会即死。',
        '特种警卫一次走 2 步，两步都可能踩雷。']
    },
    STEEL_ARM: {
      glyph: '⛨', type: '主动 · 装备',
      use: { 2: '点道具再点一个植物（或把它拖到植物上）：该植物本关免疫所有僵尸伤害。' },
      notes: ['代价：被保护的植物不能移动；象不再后撤、马不再践踏（也就没有连击），车的冲撞仍然可用。',
        '场上最多 2 个，只在当天有效；铲除被保护的植物不退还 250 金装备费。',
        '王与后不能装备。']
    },
    GREEDY_EYE: {
      glyph: '◎', type: '被动 · 一次性',
      use: { 1: '购买即激活，本局永久生效：凡是植物击杀（非推车）每杀 1 只僵尸额外掉 25 金币，包含尸王。', 2: '购买即激活，本局永久生效：凡是植物击杀（非推车）每杀 1 只僵尸额外掉 25 金币，包含船长召唤的水兵。' },
      notes: ['只需买一次，已激活时不可重复购买。', '点击需二次确认。', '推车击杀不掉落；金铲强杀算作掉落来源。']
    },
    TIME_BOMB: {
      glyph: '◷', type: '主动 · 额外回合',
      use: { 1: '购买即启动：本次行动结束后僵尸时间暂停一回合，你可以再行动一次。', 2: '购买即启动：本次行动结束后僵尸时间暂停一回合，你可以再行动一次。' },
      notes: ['每关限用一次。', '若这一击直接把当天僵尸清空，未触发的爆弹会被吞掉（不退钱）。', '点击需二次确认；铲子等不消耗回合的操作不会触发它。']
    },
    QUEEN_BARRAGE: {
      glyph: '✹', type: '技能 · 需 Lv2+ 后',
      use: { 1: '双击道具（或把它拖到场上的后身上）发动：向八个方向发射无限穿透弹幕，无视友军阻挡，沿途每个僵尸各受 1 次后的攻击力伤害。', 2: '双击道具（或把它拖到场上的后身上）发动：向八个方向发射无限穿透弹幕，无视友军阻挡，沿途每个僵尸各受 1 次后的攻击力伤害。' },
      notes: ['需要场上有一株 Lv2 或更高的后（第一章 Lv2 解锁，第二章 Lv2 解锁）。', '消耗 400 金与本次回合行动；射程内没有僵尸时也可以空放（照样扣金币与行动）；践踏连击期间或非玩家回合时无法发动。']
    }
  };

  // ══════════════════════════════ 工具函数 ══════════════════════════════
  function fmt(v) {
    if (v === null || v === undefined) return '—';
    if (!isFinite(v)) return '∞';
    return v % 10 === 0 ? String(v / 10) : (v / 10).toFixed(1);
  }
  function fmtTargets(n) {
    if (n === null || n === undefined || !n) return '—';
    if (n >= 99) return '∞';
    return String(n);
  }
  function h(tag, cls, text) {
    var node = document.createElement(tag || 'div');
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function chip(cls, text) { return h('span', 'codex-chip ' + cls, text); }
  function lineBox(cls, arr) {
    var box = h('div', cls);
    (arr || []).forEach(function (t) { box.appendChild(h('p', cls + '-item', t)); });
    return box;
  }
  function section(title, cls, arr) {
    if (!arr || !arr.length) return null;
    var sec = h('section', 'cd-section ' + cls);
    sec.appendChild(h('h3', 'cs-title', title));
    sec.appendChild(lineBox('cs-lines', arr));
    return sec;
  }
  function pickByChapter(map, ch) {
    if (!map) return null;
    var v = map[ch];
    return (v === undefined || v === '') ? null : v;
  }
  // 文案既可按章节分写（{1:…, 2:…}），也可两章共用（数组 / 字符串）
  function chapterText(v, ch) { return Array.isArray(v) ? v : pickByChapter(v, ch); }
  function asArr(v) { return Array.isArray(v) ? v : (v ? [v] : []); }
  function levelRow(ch, kind, lv) {
    var table = D.PLANT_LEVELS[D.chapterOf(ch)];
    var row = table ? table[kind] : null;
    if (!row || !row.attack) return { attack: 0, hp: 0 };
    var idx = Math.max(0, Math.min(lv - 1, row.attack.length - 1));
    return { attack: row.attack[idx], hp: row.hp ? row.hp[idx] : 0 };
  }

  // ══════════════════════════════ 构建模块 ══════════════════════════════
  function createCodex(deps) {
    deps = deps || {};
    var audio = deps.audio || null;
    var showScreen = deps.showScreen || function () {};
    var bodyEl = document.getElementById('codex-body');
    var subEl = document.getElementById('codex-sub');
    var chapterTabsEl = document.getElementById('codex-chapter-tabs');
    var catTabsEl = document.getElementById('codex-cat-tabs');
    var backBtn = document.getElementById('btn-codex-back');
    var STORE = PVZ.storage || null;
    var PREF_KEY = ((STORE && STORE.PREFIX) || 'pvzchess-remake:') + 'codex';
    var DEFAULT_STATE = { chapter: 1, cat: 'plant', view: 'list', entry: '' };
    var state = { chapter: DEFAULT_STATE.chapter, cat: DEFAULT_STATE.cat, view: DEFAULT_STATE.view, entry: '' };

    function sfx(name) { if (audio && audio.play) { try { audio.play(name); } catch (e) { /* 音效失败不影响浏览 */ } } }

    // —— 条目集合 ——
    function plantKinds() { return [KIND.PAWN, KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN, KIND.KING]; }

    function entriesOf(cat, ch) {
      ch = ch || state.chapter;
      if (cat === 'plant') {
        return plantKinds().map(function (kind) {
          var txt = PLANT_TEXT[kind];
          return { id: kind, kind: kind, glyph: D.GLYPH ? D.GLYPH[kind] : '♙', name: UI.kindLabel(kind), hint: chapterText(txt.blurb, ch) || '' };
        });
      }
      if (cat === 'zombie') {
        return (ZOMBIE_GROUPS[ch] || []).map(function (g) {
          return { id: g.id, group: g, glyph: D.GLYPH ? D.GLYPH[g.kind] : '♟', name: g.name, hint: g.style };
        });
      }
      // 吸血书是旧版无尽模式道具，经典 20 天的商店不会出现，不收录进图鉴
      return Object.keys(D.itemsForChapter(ch)).filter(function (id) { return id !== 'VAMPIRE_BOOK'; }).map(function (id) {
        var spec = D.itemSpec(ch, id);
        var txt = ITEM_TEXT[id] || {};
        return { id: id, spec: spec, glyph: txt.glyph || '❔', name: spec.name, hint: spec.desc };
      });
    }

    // —— 顶部两行常驻切换：章节（第一章 / 第二章） + 类别（植物 / 僵尸 / 道具 / 生存日记） ——
    function renderTabs() {
      UI.clear(chapterTabsEl);
      [1, 2].forEach(function (ch) {
        var active = ch === state.chapter;
        var b = h('button', 'codex-tab' + (active ? ' active' : ''));
        b.type = 'button';
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        b.appendChild(document.createTextNode('第' + CN[ch] + '章'));
        b.appendChild(h('span', 'tab-theme', ' · ' + chapterTheme(ch)));
        b.addEventListener('click', function () {
          if (active && state.view !== 'detail') return;
          sfx('click');
          go({ chapter: ch, view: state.cat === 'diary' ? 'table' : 'list', entry: '' });
        });
        chapterTabsEl.appendChild(b);
      });
      UI.clear(catTabsEl);
      CATS.forEach(function (cat) {
        var active = cat.id === state.cat;
        var b = h('button', 'codex-tab' + (active ? ' active' : ''), cat.label);
        b.type = 'button';
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        b.addEventListener('click', function () {
          if (active && state.view !== 'detail') return;
          sfx('click');
          go({ cat: cat.id, view: cat.id === 'diary' ? 'table' : 'list', entry: '' });
        });
        catTabsEl.appendChild(b);
      });
    }

    function currentEntryName() {
      if (state.cat === 'plant') return UI.kindLabel(state.entry);
      if (state.cat === 'zombie') {
        var g = (ZOMBIE_GROUPS[state.chapter] || []).filter(function (x) { return x.id === state.entry; })[0];
        return g ? g.name : state.entry;
      }
      var spec = D.itemSpec(state.chapter, state.entry);
      return spec ? spec.name : state.entry;
    }

    function setSub(text) {
      if (!subEl) return;
      subEl.textContent = text || '';
      subEl.style.display = text ? '' : 'none';
    }

    function chapterCfg(ch) {
      return D.CHAPTERS.filter(function (c) { return c.id === ch; })[0] || null;
    }
    function chapterTheme(ch) {
      var cfg = chapterCfg(ch);
      return cfg ? cfg.theme : '';
    }

    // —— 条目列表 ——
    function renderList() {
      UI.clear(bodyEl);
      var meta = CATS.filter(function (c) { return c.id === state.cat; })[0];
      var list = entriesOf(state.cat);
      var grid = h('div', 'codex-grid entries');
      list.forEach(function (e) {
        var card = h('button', 'codex-tile codex-entry cat-' + state.cat);
        card.type = 'button';
        card.appendChild(h('span', 'ct-glyph', e.glyph));
        var box = h('span', 'ct-body');
        box.appendChild(h('strong', 'ct-title', e.name));
        box.appendChild(h('span', 'ct-desc', e.hint));
        box.appendChild(entryMeta(e));
        card.appendChild(box);
        card.addEventListener('click', function () { sfx('click'); go({ view: 'detail', entry: e.id }); });
        grid.appendChild(card);
      });
      bodyEl.appendChild(grid);
      var legend = legendFor(state.cat);
      if (legend) bodyEl.appendChild(legend);
      setSub('第' + CN[state.chapter] + '章 · ' + meta.label + '（' + list.length + ' 条）：' + meta.sub);
    }

    function entryMeta(e) {
      var row = h('span', 'ct-meta');
      if (state.cat === 'plant') {
        var spec = D.plantSpec(state.chapter, e.kind);
        row.appendChild(chip('m-cost', spec.cost ? spec.cost + ' 金' : '免费登场'));
        row.appendChild(chip('m-max', '场上 ≤ ' + spec.maxCount));
        row.appendChild(chip('m-lv', 'Lv1–' + spec.maxLevel));
      } else if (state.cat === 'zombie') {
        var first = D.ZOMBIES[e.group.tiers[0].kind];
        row.appendChild(chip('m-stat', '攻 ' + fmt(first.attack) + ' / 血 ' + fmt(first.hp) + ' 起'));
        if (e.group.tiers.length > 1) row.appendChild(chip('m-tier', '含二级'));
      } else {
        row.appendChild(chip('m-cost', e.spec.cost ? e.spec.cost + ' 金' : '免费'));
        row.appendChild(chip('m-type', (ITEM_TEXT[e.id] || {}).type || '道具'));
      }
      return row;
    }

    function legendFor(cat) {
      var arr = cat === 'plant' ? PLANT_NOTE : cat === 'zombie' ? ZOMBIE_LEGEND[state.chapter] : null;
      if (!arr) return null;
      var box = h('div', 'cd-legend');
      box.appendChild(h('h4', 'cl-title', cat === 'plant' ? '本章植物通用规则' : '本章僵尸共同行动规则'));
      box.appendChild(lineBox('cl-lines', arr));
      return box;
    }

    // —— 条目详情 ——
    function renderDetail() {
      UI.clear(bodyEl);
      var meta = CATS.filter(function (c) { return c.id === state.cat; })[0];
      var head = h('header', 'cd-head');
      var back = h('button', 'codex-backlist', '← 返回' + meta.label + '列表');
      back.type = 'button';
      back.addEventListener('click', function () { sfx('click'); go({ view: 'list', entry: '' }); });
      head.appendChild(back);
      head.appendChild(h('h2', 'cd-title', currentEntryName()));
      var panel;
      if (state.cat === 'plant') panel = plantDetail();
      else if (state.cat === 'zombie') panel = zombieDetail();
      else panel = itemDetail();
      bodyEl.appendChild(head);
      bodyEl.appendChild(panel);
      setSub('第' + CN[state.chapter] + '章 · ' + meta.label + ' · ' + currentEntryName());
    }

    // 植物详情：两章同种版本并列，高级与低级同类在同一页
    function plantDetail() {
      var kind = state.entry;
      var txt = PLANT_TEXT[kind] || {};
      var panel = h('div', 'codex-panel plant-detail');
      if (txt.contrast) panel.appendChild(h('p', 'cd-contrast', txt.contrast));
      [1, 2].forEach(function (ch) { panel.appendChild(plantVariant(kind, ch, ch === state.chapter)); });
      var note = section('备注 · 机制细节', 'cd-notes', asArr(chapterText(txt.note, state.chapter)));
      if (note) panel.appendChild(note);
      return panel;
    }

    function plantVariant(kind, ch, current) {
      var txt = PLANT_TEXT[kind] || {};
      var spec = D.plantSpec(ch, kind);
      var counts = D.targetCounts(ch, kind) || [];
      var wrap = h('div', 'cd-variant' + (current ? ' current' : ' other'));
      var bar = h('div', 'cv-bar');
      bar.appendChild(h('span', 'cv-chapter', '第' + CN[ch] + '章'));
      bar.appendChild(h('strong', 'cv-name', UI.kindLabel(kind) + '（' + D.GLYPH[kind] + '）'));
      if (current) bar.appendChild(chip('cv-flag', '当前章节'));
      bar.appendChild(chip('m-cost', '费用 ' + (spec.cost ? spec.cost + ' 金' : '免费登场')));
      bar.appendChild(chip('m-max', '场上 ≤ ' + spec.maxCount));
      bar.appendChild(chip('m-lv', '满级 Lv' + spec.maxLevel));
      var energy = spec.upgradeEnergy || [];
      var eco = D.economyForChapter(ch);
      bar.appendChild(chip('m-energy', energy.length
        ? '每级能量 ' + energy.join(' / ') + '（1 点 = ' + eco.ENERGY_PRICE_FLAT + ' 金）'
        : '不可升级'));
      wrap.appendChild(bar);

      var facts = h('div', 'cv-facts');
      [['走法', chapterText(txt.move, ch) || '—'],
       ['攻击', chapterText(txt.attack, ch) || '—']].forEach(function (kv) {
        var row = h('p', 'cv-fact');
        row.appendChild(h('b', null, kv[0]));
        row.appendChild(h('span', null, kv[1]));
        facts.appendChild(row);
      });
      wrap.appendChild(facts);

      var table = h('div', 'cd-table');
      var head = h('div', 'cdt-row cdt-head');
      ['等级', '攻击', '血量', '目标数', '本级新增 / 功能'].forEach(function (t) { head.appendChild(h('span', 'cdt-cell', t)); });
      table.appendChild(head);
      for (var lv = 1; lv <= spec.maxLevel; lv += 1) {
        var st = levelRow(ch, kind, lv);
        var row = h('div', 'cdt-row');
        row.appendChild(h('span', 'cdt-cell cdt-lv', 'Lv' + lv));
        row.appendChild(h('span', 'cdt-cell cdt-stat c-atk', fmt(st.attack)));
        row.appendChild(h('span', 'cdt-cell cdt-stat c-hp', fmt(st.hp)));
        var tIdx = counts.length ? Math.min(lv, counts.length) - 1 : -1;
        row.appendChild(h('span', 'cdt-cell cdt-stat c-tgt', fmtTargets(tIdx >= 0 ? counts[tIdx] : null)));
        var func = asArr(chapterText(txt.levels, ch))[lv - 1] || '';
        row.appendChild(h('span', 'cdt-cell cdt-func c-func', func || '数值成长'));
        table.appendChild(row);
      }
      wrap.appendChild(table);
      return wrap;
    }

    function zombieDetail() {
      var g = (ZOMBIE_GROUPS[state.chapter] || []).filter(function (x) { return x.id === state.entry; })[0];
      var panel = h('div', 'codex-panel zombie-detail');
      if (!g) return panel;
      var chips = h('div', 'cd-chips');
      chips.appendChild(chip('m-style', g.style));
      chips.appendChild(chip('m-tier', g.tiers.length > 1 ? '本页含 ' + g.tiers.length + ' 个等级形态' : '单一形态'));
      panel.appendChild(chips);

      var table = h('div', 'cd-table');
      var head = h('div', 'cdt-row cdt-head');
      ['形态', '攻击', '血量', '上线 / 威望', '行动方式', '特性'].forEach(function (t) { head.appendChild(h('span', 'cdt-cell', t)); });
      table.appendChild(head);
      g.tiers.forEach(function (t) {
        var z = D.ZOMBIES[t.kind];
        if (!z) return;
        var row = h('div', 'cdt-row');
        row.appendChild(h('span', 'cdt-cell cdt-lv', t.label));
        row.appendChild(h('span', 'cdt-cell cdt-stat c-atk', fmt(z.attack)));
        row.appendChild(h('span', 'cdt-cell cdt-stat c-hp', fmt(z.hp)));
        row.appendChild(h('span', 'cdt-cell cdt-stat c-iq', (z.iqBase || 0) + '% / ' + (z.iqPrestige || 0) + '%'));
        row.appendChild(h('span', 'cdt-cell c-move', MOVE_LABEL[z.move] || z.move || '—'));
        row.appendChild(h('span', 'cdt-cell cdt-func c-trait', t.trait));
        table.appendChild(row);
      });
      panel.appendChild(table);

      [['走法 · 移动', g.move], ['攻击 · 射程', g.attack], ['行动逻辑', g.logic]].forEach(function (kv) {
        var sec = h('section', 'cd-section cd-block');
        sec.appendChild(h('h3', 'cs-title', kv[0]));
        sec.appendChild(h('p', 'cs-lines cs-lines-one', kv[1]));
        panel.appendChild(sec);
      });
      var notes = section('备注', 'cd-notes', (g.notes || []).concat(sharedZombieNote(g)));
      if (notes) panel.appendChild(notes);
      return panel;
    }

    function sharedZombieNote(g) {
      var out = [];
      var has2 = g.tiers.some(function (t) { return t.kind && /2$/.test(t.kind); });
      if (has2) out.push('二级形态免疫一级伤害：受到 ≤10 点的攻击不会死，会被击退 1 格（沿途僵尸一起被推，推出棋盘即亡）并退化；打更高的伤害可直接越过免疫。');
      if (state.chapter === 1) out.push('白方王在僵尸眼里算「血量最低」的目标，能凑近就会优先撞王。');
      return out;
    }

    function itemDetail() {
      var id = state.entry;
      var spec = D.itemSpec(state.chapter, id);
      var txt = ITEM_TEXT[id] || {};
      var panel = h('div', 'codex-panel item-detail');
      var bar = h('div', 'cv-bar');
      bar.appendChild(h('span', 'cv-glyph', txt.glyph || '❔'));
      bar.appendChild(h('strong', 'cv-name', spec.name));
      bar.appendChild(chip('m-cost', spec.cost ? spec.cost + ' 金' : '免费'));
      if (txt.type) bar.appendChild(chip('m-type', txt.type));
      if (spec.uses && isFinite(spec.uses)) bar.appendChild(chip('m-max', '可用 ' + spec.uses + ' 次'));
      if (spec.uses && !isFinite(spec.uses)) bar.appendChild(chip('m-max', '次数无限'));
      panel.appendChild(bar);

      var use = chapterText(txt.use, state.chapter);
      var useSec = h('section', 'cd-section cd-block');
      useSec.appendChild(h('h3', 'cs-title', '用途'));
      useSec.appendChild(h('p', 'cs-lines cs-lines-one', use || spec.desc));
      panel.appendChild(useSec);

      var notes = asArr(chapterText(txt.notes, state.chapter));
      var cross = crossChapterNote(id);
      var sec = section('说明', 'cd-notes', notes.concat(cross ? [cross] : []));
      if (sec) panel.appendChild(sec);
      return panel;
    }

    // 同名道具跨章节对照（自动比较名称与价格）
    function crossChapterNote(id) {
      var other = state.chapter === 1 ? 2 : 1;
      var a = D.itemSpec(state.chapter, id);
      var b = D.itemSpec(other, id);
      if (!a || !b) return '';
      var parts = [];
      if (a.name !== b.name) parts.push('名称改为「' + b.name + '」');
      if (a.cost !== b.cost) parts.push('价格 ' + b.cost + ' 金（' + (b.cost > a.cost ? '更贵' : '更便宜') + '）');
      if (!parts.length) parts.push('名称与价格相同');
      return '对照第' + CN[other] + '章：' + parts.join('、') + '，用途也不同（可点上方章节标签切换查看）。';
    }

    // —— 上次浏览位置：按「章节 + 类别 + 列表/详情 + 条目」记进 localStorage，下次进入直接恢复 ——
    function store() {
      if (!STORE || !STORE.getStore) return null;
      try { return STORE.getStore(); } catch (e) { return null; }
    }
    function savePrefs() {
      var s = store();
      if (!s) return;
      try {
        s.setItem(PREF_KEY, JSON.stringify({ chapter: state.chapter, cat: state.cat, view: state.view, entry: state.entry }));
      } catch (e) { /* 存不下只影响下次进入的定位 */ }
    }
    function loadPrefs() {
      var next = { chapter: DEFAULT_STATE.chapter, cat: DEFAULT_STATE.cat, view: DEFAULT_STATE.view, entry: '' };
      var s = store();
      var data = null;
      if (s) {
        try { data = JSON.parse(s.getItem(PREF_KEY) || 'null'); } catch (e) { data = null; }
      }
      if (!data || typeof data !== 'object') return next;
      if (data.chapter === 1 || data.chapter === 2) next.chapter = data.chapter;
      if (CATS.some(function (c) { return c.id === data.cat; })) next.cat = data.cat;
      if (next.cat === 'diary') { next.view = 'table'; next.entry = ''; return next; }
      next.view = 'list';
      if (data.view === 'detail' && data.entry &&
          entriesOf(next.cat, next.chapter).some(function (e) { return e.id === data.entry; })) {
        next.view = 'detail';
        next.entry = data.entry;
      }
      return next;
    }

    // —— 路由 ——
    function go(patch) {
      patch = patch || {};
      var next = {
        chapter: patch.chapter !== undefined ? patch.chapter : state.chapter,
        cat: patch.cat !== undefined ? patch.cat : state.cat,
        view: patch.view !== undefined ? patch.view : state.view,
        entry: patch.entry !== undefined ? patch.entry : ''
      };
      if (next.cat === 'diary') { next.view = 'table'; next.entry = ''; }
      else if (next.view === 'table') next.view = 'list';
      if (next.view === 'detail') {
        next.entry = patch.entry || '';
        if (!next.entry) next.view = 'list';
      } else {
        next.entry = '';
      }
      state = next;
      savePrefs();
      render();
      if (bodyEl) bodyEl.scrollTop = 0;
    }

    function render() {
      if (!bodyEl) return;
      renderTabs();
      if (state.cat === 'diary') renderDiary();
      else if (state.view === 'detail') renderDetail();
      else renderList();
    }

    // —— 生存日记：一章一张表，20 天逐日列出敌人种类与数量（不再分层） ——
    function isBossKind(kind) { return kind === KIND.ZOMBIE_KING || kind === KIND.ZOMBIE_CAPTAIN; }

    function renderDiary() {
      UI.clear(bodyEl);
      var cfg = chapterCfg(state.chapter);
      var days = cfg && cfg.days ? cfg.days : 20;
      bodyEl.appendChild(h('p', 'cd-contrast diary-intro',
        '第' + CN[state.chapter] + '章 · ' + chapterTheme(state.chapter) + '：20 天里每天出场的僵尸按种类和数量列成一张表（个别天数的站位是随机的，不影响种类与数量）。'));
      var panel = h('div', 'codex-panel diary-panel');
      var table = h('div', 'diary-table');
      var head = h('div', 'diary-row diary-head');
      head.appendChild(h('span', 'diary-day', '天数'));
      head.appendChild(h('span', 'diary-enemies', '当天敌人'));
      table.appendChild(head);
      for (var day = 1; day <= days; day += 1) {
        var layout = D.buildLevel(state.chapter, day, function () { return 0; });
        var order = [];
        var counts = {};
        layout.forEach(function (u) {
          if (!counts[u.kind]) { counts[u.kind] = 0; order.push(u.kind); }
          counts[u.kind] += 1;
        });
        var row = h('div', 'diary-row');
        row.appendChild(h('span', 'diary-day', '第 ' + day + ' 天'));
        var enemies = h('span', 'diary-enemies');
        order.forEach(function (kind) {
          var unit = h('span', 'diary-unit' + (isBossKind(kind) ? ' boss' : ''));
          unit.appendChild(h('i', 'du-glyph', (D.GLYPH && D.GLYPH[kind]) || '♟'));
          unit.appendChild(h('span', 'du-name', UI.kindLabel(kind)));
          unit.appendChild(h('b', 'du-count', '×' + counts[kind]));
          enemies.appendChild(unit);
        });
        row.appendChild(enemies);
        table.appendChild(row);
      }
      panel.appendChild(table);
      var note = pickByChapter(DIARY_NOTES, state.chapter);
      if (note) panel.appendChild(h('p', 'diary-note', note));
      bodyEl.appendChild(panel);
      setSub('第' + CN[state.chapter] + '章 · 生存日记：' + days + ' 天敌人一览');
    }

    if (backBtn) backBtn.addEventListener('click', function () { sfx('click2'); showScreen('title'); });

    return { open: function () { state = loadPrefs(); render(); } };
  }

  PVZ.createCodex = createCodex;
}(typeof window !== 'undefined' ? window : globalThis));
