/**
 * 宠物系统的静态数据：种类、等级表、道具、文案
 *
 * 设计参考：
 *   - class-pet-garden（24 种宠物、8 级成长体系、每级换形象）
 *   - classroom-pet-system（生命/饱食/心情/清洁 四维状态、道具商店、随时间长大会掉状态）
 * 本插件把两者合成一套：宠物有四维状态（会随时间衰减），升级要经验，喂养/对战都要花硬币。
 * 这里不依赖任何图片资源，用 emoji 当形象，避免插件体积膨胀。
 */

export const RARITY_TEXT = { common: '普通', rare: '稀有', myth: '神兽' } as const;
export type Rarity = keyof typeof RARITY_TEXT;

export interface Species {
    key: string;
    name: string;
    /** 幼年形态（= stages[0]，商店里展示的就是它） */
    icon: string;
    rarity: Rarity;
    price: number;
    desc: string;
    /**
     * 四个成长阶段的形象：幼年 / 成长 / 成熟 / 传说。
     * 等级跨过阶段门槛（1 / 3 / 5 / 7）就会换成对应的样子 —— 这就是「升级角色也变样」。
     * 同族 emoji 不够用的时候会重复（比如兔子），这种情况下靠发光、皇冠、星光等装饰拉开差距。
     */
    stages: [string, string, string, string];
    /** 基础属性，等级越高乘的系数越大 */
    base: { hp: number, atk: number, def: number, spd: number };
}

export const SPECIES: Species[] = [
    // ---- 普通 ----
    {
        key: 'shiba', name: '柴犬', icon: '🐶', rarity: 'common', price: 20,
        desc: '元气满满的小柴，谁见了都想摸一把。',
        stages: ['🐶', '🐕', '🐕', '🐺'],
        base: { hp: 100, atk: 18, def: 12, spd: 16 },
    },
    {
        key: 'orange-cat', name: '橘猫', icon: '🐱', rarity: 'common', price: 20,
        desc: '吃得很多，但因为可爱所以没关系。',
        stages: ['🐱', '🐈', '🐈', '🦁'],
        base: { hp: 105, atk: 17, def: 13, spd: 15 },
    },
    {
        key: 'lop-rabbit', name: '垂耳兔', icon: '🐰', rarity: 'common', price: 25,
        desc: '耳朵软软的，跑起来一颠一颠。',
        stages: ['🐰', '🐇', '🐇', '🐉'],
        base: { hp: 95, atk: 16, def: 12, spd: 20 },
    },
    {
        key: 'call-duck', name: '柯尔鸭', icon: '🐣', rarity: 'common', price: 25,
        desc: '走到哪叫到哪，非常热闹。',
        stages: ['🐣', '🐥', '🦆', '🦢'],
        base: { hp: 98, atk: 17, def: 11, spd: 18 },
    },
    {
        key: 'hamster', name: '仓鼠', icon: '🐭', rarity: 'common', price: 30,
        desc: '腮帮子永远是满的。',
        stages: ['🐭', '🐹', '🐹', '🐻'],
        base: { hp: 90, atk: 19, def: 10, spd: 21 },
    },
    {
        key: 'red-panda', name: '小熊猫', icon: '🦝', rarity: 'common', price: 35,
        desc: '看起来凶，其实只想睡觉。',
        stages: ['🦝', '🦝', '🦊', '🐻'],
        base: { hp: 102, atk: 18, def: 14, spd: 16 },
    },
    // ---- 稀有 ----
    {
        key: 'ragdoll-cat', name: '布偶猫', icon: '🐱', rarity: 'rare', price: 80,
        desc: '安静优雅，被你抱住就整个人软下来。',
        stages: ['🐱', '🐈', '😻', '🦁'],
        base: { hp: 120, atk: 26, def: 20, spd: 20 },
    },
    {
        key: 'golden-retriever', name: '金毛', icon: '🐶', rarity: 'rare', price: 90,
        desc: '温柔的大暖男，尾巴摇成螺旋桨。',
        stages: ['🐶', '🐕', '🦮', '🐺'],
        base: { hp: 132, atk: 25, def: 22, spd: 18 },
    },
    {
        key: 'husky', name: '哈士奇', icon: '🐶', rarity: 'rare', price: 95,
        desc: '拆家小能手，攻击力全点在嘴上。',
        stages: ['🐶', '🐕', '🐺', '🐯'],
        base: { hp: 125, atk: 29, def: 18, spd: 22 },
    },
    {
        key: 'alpaca', name: '羊驼', icon: '🦙', rarity: 'rare', price: 110,
        desc: '情绪极其稳定，吐口水是唯一技能。',
        stages: ['🦙', '🦙', '🐪', '🐫'],
        base: { hp: 140, atk: 24, def: 24, spd: 15 },
    },
    {
        key: 'penguin', name: '企鹅', icon: '🐧', rarity: 'rare', price: 120,
        desc: '走路摇摇摆摆，防御力意外地高。',
        stages: ['🐣', '🐧', '🐧', '🦅'],
        base: { hp: 135, atk: 26, def: 26, spd: 14 },
    },
    {
        key: 'panda', name: '熊猫', icon: '🐼', rarity: 'rare', price: 140,
        desc: '吃竹子的功夫，谁也别想打扰。',
        stages: ['🐼', '🐼', '🐻', '🦁'],
        base: { hp: 150, atk: 27, def: 25, spd: 13 },
    },
    // ---- 神兽 ----
    {
        key: 'unicorn', name: '独角兽', icon: '🦄', rarity: 'myth', price: 300,
        desc: '只在相信童话的人面前现身。',
        stages: ['🐴', '🦄', '🦄', '🐉'],
        base: { hp: 170, atk: 40, def: 32, spd: 28 },
    },
    {
        key: 'baby-dragon', name: '幼龙', icon: '🐲', rarity: 'myth', price: 380,
        desc: '还在学飞，但已经会喷小火苗了。',
        stages: ['🥚', '🐲', '🐉', '🐉'],
        base: { hp: 185, atk: 45, def: 34, spd: 26 },
    },
    {
        key: 'vermilion-bird', name: '朱雀', icon: '🐦', rarity: 'myth', price: 460,
        desc: '羽翼掠过，空气都烫了一下。',
        stages: ['🥚', '🐦', '🦅', '🦅'],
        base: { hp: 175, atk: 48, def: 30, spd: 34 },
    },
    {
        key: 'pixiu', name: '貔貅', icon: '🦁', rarity: 'myth', price: 560,
        desc: '只进不出，据说能招财。',
        stages: ['🦁', '🐯', '🐯', '🐉'],
        base: { hp: 205, atk: 44, def: 40, spd: 24 },
    },
];

export const SPECIES_BY_KEY: Record<string, Species> = Object.fromEntries(
    SPECIES.map((s) => [s.key, s]),
);

/**
 * 成长阶段：等级跨过 minLevel 就进入下一阶段，形象随之改变。
 * 表里的 minLevel 就是「进化等级」，要改进化节奏只改这里。
 */
export const STAGES = [
    { key: 'baby', name: '幼年', minLevel: 1, badge: '🌱', color: '#5b9dff', glow: 'rgba(91, 157, 255, .55)', soft: 'rgba(91, 157, 255, .22)' },
    { key: 'grow', name: '成长', minLevel: 3, badge: '🌿', color: '#22b573', glow: 'rgba(34, 181, 115, .55)', soft: 'rgba(34, 181, 115, .20)' },
    { key: 'mature', name: '成熟', minLevel: 5, badge: '💎', color: '#8b5cf6', glow: 'rgba(139, 92, 246, .58)', soft: 'rgba(139, 92, 246, .20)' },
    { key: 'legend', name: '传说', minLevel: 7, badge: '👑', color: '#e8a300', glow: 'rgba(255, 183, 0, .70)', soft: 'rgba(255, 183, 0, .22)' },
];

/** 等级 → 阶段下标 0~3 */
export function stageIndex(level: number) {
    const lv = Math.max(1, Math.min(MAX_LEVEL, Math.round(Number(level) || 1)));
    let idx = 0;
    for (let i = 0; i < STAGES.length; i++) {
        if (lv >= STAGES[i].minLevel) idx = i;
    }
    return idx;
}

/** 下一阶段的进化等级；已是最终形态返回 null */
export function nextStageLevel(level: number) {
    const lv = Math.max(1, Math.round(Number(level) || 1));
    for (const st of STAGES) {
        if (lv < st.minLevel) return st.minLevel;
    }
    return null;
}

/** 升级所需经验：索引 = 等级-1，值 = 升到下一级累计所需经验 */
export const LEVEL_EXP = [0, 40, 100, 180, 280, 400, 540, 700];
export const MAX_LEVEL = LEVEL_EXP.length;

/** 不同稀有度的成长系数：越稀有，升级越慢 */
export const RARITY_EXP_FACTOR: Record<Rarity, number> = {
    common: 1,
    rare: 1.25,
    myth: 1.6,
};

export interface Item {
    key: string;
    name: string;
    icon: string;
    price: number;
    desc: string;
    hunger?: number;
    mood?: number;
    clean?: number;
    health?: number;
    exp?: number;
}

export const ITEMS: Item[] = [
    { key: 'food_basic', name: '普通饲料', icon: '🥕', price: 2, desc: '管饱，但没什么惊喜。', hunger: 15, mood: 3, exp: 5 },
    { key: 'food_good', name: '营养餐', icon: '🍖', price: 6, desc: '宠物吃完会打个饱嗝。', hunger: 35, mood: 10, clean: -5, exp: 15 },
    { key: 'food_deluxe', name: '豪华大餐', icon: '🍰', price: 15, desc: '过节才吃，心情大涨。', hunger: 60, mood: 25, clean: -10, exp: 40 },
    { key: 'bath', name: '洗个澡', icon: '🛁', price: 3, desc: '香喷喷的，谁都想抱。', clean: 40, mood: 5, exp: 5 },
    { key: 'toy', name: '玩具球', icon: '🎾', price: 4, desc: '追着跑一下午。', mood: 25, exp: 8 },
    { key: 'medicine', name: '药品', icon: '💊', price: 8, desc: '身体不舒服时来一份。', health: 40, exp: 5 },
];

export const ITEMS_BY_KEY: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.key, i]));

/** 四维初始值 */
export const INIT_STATUS = { hunger: 80, mood: 80, clean: 80, health: 100 };

/** 宠物名字长度限制 */
export const NAME_MIN = 1;
export const NAME_MAX = 12;
