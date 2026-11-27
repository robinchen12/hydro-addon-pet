import { db, ObjectId, SystemModel, UserModel } from 'hydrooj';
import {
    INIT_STATUS, ITEMS_BY_KEY, LEVEL_EXP, MAX_LEVEL, RARITY_EXP_FACTOR,
    SPECIES, SPECIES_BY_KEY, STAGES, nextStageLevel, stageIndex,
} from './data';

/**
 * 宠物系统的数据层与数值逻辑。
 *
 * 集合
 *   pet.pets     宠物实例（一个用户可养多只，其中一只是「出战」的）
 *   pet.battles  对战记录（含战斗日志，供回放）
 *
 * 数值都在这里算，Handler 只负责鉴权与渲染。
 */

export const PET_COLL = 'pet.pets';
export const BATTLE_COLL = 'pet.battles';

const collPet = db.collection(PET_COLL);
const collBattle = db.collection(BATTLE_COLL);

// ---------------------------------------------------------------- 系统设置

function cfgRaw(key: string) {
    try {
        return SystemModel.get(`pet.${key}`);
    } catch (e) {
        return undefined;
    }
}

export function cfgNum(key: string, def: number) {
    const v = cfgRaw(key);
    const n = Number(v);
    return Number.isFinite(n) && v !== undefined && v !== null && v !== '' ? n : def;
}

export function cfgBool(key: string, def: boolean) {
    const v = cfgRaw(key);
    if (v === undefined || v === null || v === '') return def;
    if (typeof v === 'boolean') return v;
    const s = String(v).trim().toLowerCase();
    if (['false', 'off', '0', 'no', 'none'].includes(s)) return false;
    if (['true', 'on', '1', 'yes'].includes(s)) return true;
    return def;
}

/** 宠物售价 = 基础价 × 倍率，取整到个位 */
export function priceOf(speciesKey: string) {
    const sp = SPECIES_BY_KEY[speciesKey];
    if (!sp) return 0;
    return Math.max(1, Math.round(sp.price * cfgNum('priceFactor', 1)));
}

/** 升到下一级所需经验（受稀有度影响：越稀有越慢） */
export function expToNext(level: number, speciesKey: string) {
    if (level >= MAX_LEVEL) return Infinity;
    const sp = SPECIES_BY_KEY[speciesKey];
    const factor = RARITY_EXP_FACTOR[sp ? sp.rarity : 'common'];
    return Math.round(LEVEL_EXP[level] * factor);
}

export function clampStatus(v: number) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(100, Math.round(v)));
}

// ------------------------------------------------------------------ 衰减

/**
 * 按「离上次结算过了多久」算四维变化。
 * 不写库，只返回新的四维；由 sync() 决定要不要落盘。
 */
export function decay(pet: any, now = Date.now()) {
    const last = pet.lastTickAt instanceof Date ? pet.lastTickAt.getTime() : (pet.lastTickAt ? new Date(pet.lastTickAt).getTime() : now);
    const hours = Math.max(0, (now - last) / 3600000);
    const next = {
        hunger: pet.hunger ?? INIT_STATUS.hunger,
        mood: pet.mood ?? INIT_STATUS.mood,
        clean: pet.clean ?? INIT_STATUS.clean,
        health: pet.health ?? INIT_STATUS.health,
    };
    if (hours <= 0) return { ...next, hours };

    next.hunger = clampStatus(next.hunger - hours * cfgNum('decayHunger', 5));
    next.mood = clampStatus(next.mood - hours * cfgNum('decayMood', 3));
    next.clean = clampStatus(next.clean - hours * cfgNum('decayClean', 4));
    // 饿着就掉血；吃饱了慢慢回血
    if (next.hunger <= 0) next.health = clampStatus(next.health - hours * cfgNum('decayHealth', 6));
    else if (next.hunger >= 40) next.health = clampStatus(next.health + hours * cfgNum('healHealth', 2));

    return { ...next, hours };
}

/** 宠物当前是否「虚弱」：饿到掉血了，战力会打折 */
export function isWeak(pet: any) {
    return (pet.health ?? 100) <= 0 || (pet.hunger ?? 100) <= 0;
}

/** 出战时的实际属性：等级、状态都会影响 */
export function effectiveStats(pet: any) {
    const sp = SPECIES_BY_KEY[pet.species];
    if (!sp) return { hp: 1, atk: 1, def: 1, spd: 1 };
    const lv = 1 + Math.max(0, (pet.level || 1) - 1) * 0.16;
    const hunger = pet.hunger ?? INIT_STATUS.hunger;
    const mood = pet.mood ?? INIT_STATUS.mood;
    const health = pet.health ?? INIT_STATUS.health;
    const worst = Math.max(0, Math.min(hunger, mood, health)) / 100;
    const f = 0.55 + 0.45 * worst;
    return {
        hp: Math.max(1, Math.round(sp.base.hp * lv * f)),
        atk: Math.max(1, Math.round(sp.base.atk * lv * f)),
        def: Math.max(0, Math.round(sp.base.def * lv * f)),
        spd: Math.max(1, Math.round(sp.base.spd * (0.85 + 0.15 * worst))),
    };
}

/** 展示用的「战力」，排行榜用 */
export function power(pet: any) {
    const s = effectiveStats(pet);
    return Math.round(s.hp * 0.4 + s.atk * 2 + s.def * 1.5 + s.spd);
}

/**
 * 形象：等级决定「阶段」，阶段决定 emoji 和配色。
 *   幼年（1-2）🌱 → 成长（3-4）🌿 → 成熟（5-6）💎 → 传说（7-8）👑
 * 这就是「升级之后角色会变样」的实现点；展示层统一走这个函数，别直接读 species.icon。
 * 排行榜插件也会 require 这个函数（跨插件取形象），所以签名保持 (species, level) 两个参数。
 */
export function appearanceOf(speciesKey: string, level: number) {
    const sp = SPECIES_BY_KEY[speciesKey];
    const idx = stageIndex(level);
    const st = STAGES[idx] || STAGES[0];
    const stages = (sp && (sp as any).stages) || [];
    return {
        stageIndex: idx,
        stageKey: st.key,
        stageName: st.name,
        stageBadge: st.badge,
        stageColor: st.color,
        stageGlow: st.glow,
        stageSoft: st.soft,
        isFinalStage: idx === STAGES.length - 1,
        /** 再升到几级会进化；已是最终形态为 null */
        nextStageLevel: nextStageLevel(level),
        icon: stages[idx] || (sp ? sp.icon : '❓'),
    };
}

// -------------------------------------------------------------- 宠物 CRUD

class PetModel {
    static coll = collPet;
    static battleColl = collBattle;

    static async listByUid(uid: number) {
        return collPet.find({ uid }).sort({ lastTickAt: -1, _id: 1 }).toArray();
    }

    static async get(id: ObjectId | string) {
        return collPet.findOne({ _id: new ObjectId(String(id)) });
    }

    /** 取某人的出战宠物（没有就返回第一只） */
    static async getActive(uid: number) {
        const active = await collPet.findOne({ uid, active: true });
        if (active) return active;
        return collPet.findOne({ uid }, { sort: { _id: 1 } });
    }

    static async count(uid: number) {
        return collPet.countDocuments({ uid });
    }

    static async create(uid: number, speciesKey: string, name: string) {
        const first = (await PetModel.count(uid)) === 0;
        const now = new Date();
        const doc = {
            uid,
            species: speciesKey,
            name,
            level: 1,
            exp: 0,
            ...INIT_STATUS,
            active: first,
            wins: 0,
            losses: 0,
            draws: 0,
            createdAt: now,
            lastTickAt: now,
        };
        const res = await collPet.insertOne(doc as any);
        return { ...doc, _id: res.insertedId };
    }

    static async setActive(uid: number, id: ObjectId) {
        await collPet.updateMany({ uid }, { $set: { active: false } });
        await collPet.updateOne({ _id: id, uid }, { $set: { active: true } });
    }

    static async remove(uid: number, id: ObjectId) {
        const res = await collPet.deleteOne({ _id: id, uid });
        if (res.deletedCount) {
            // 放生了出战的那只，就自动换一只出战
            const rest = await collPet.findOne({ uid }, { sort: { _id: 1 } });
            if (rest && !await collPet.findOne({ uid, active: true })) {
                await collPet.updateOne({ _id: rest._id }, { $set: { active: true } });
            }
            return true;
        }
        return false;
    }

    static async update(id: ObjectId, patch: Record<string, any>) {
        await collPet.updateOne({ _id: id }, { $set: patch });
    }

    /**
     * 结算衰减并落盘。
     * 每次读到宠物都调用一次，保证「哪怕不登录也在慢慢变饿」。
     */
    static async sync(pet: any) {
        if (!pet) return pet;
        const next = decay(pet);
        const changed = next.hunger !== pet.hunger
            || next.mood !== pet.mood
            || next.clean !== pet.clean
            || next.health !== pet.health;
        // 变化太小就不用每次读都写库了
        if (!changed || next.hours < 1 / 60) return pet;
        const patch = {
            hunger: next.hunger, mood: next.mood, clean: next.clean,
            health: next.health, lastTickAt: new Date(),
        };
        await collPet.updateOne({ _id: pet._id }, { $set: patch });
        return { ...pet, ...patch };
    }

    /** 发经验；返回 { pet, levelUp } */
    static async addExp(pet: any, exp: number) {
        if (!exp || exp <= 0) return { pet, levelUp: 0 };
        let level = pet.level || 1;
        let cur = (pet.exp || 0) + exp;
        let levelUp = 0;
        while (level < MAX_LEVEL) {
            const need = expToNext(level, pet.species);
            if (!Number.isFinite(need) || cur < need) break;
            cur -= need;
            level += 1;
            levelUp += 1;
        }
        if (level >= MAX_LEVEL) cur = 0; // 满级不再累计
        const patch = { level, exp: cur };
        await collPet.updateOne({ _id: pet._id }, { $set: patch });
        return { pet: { ...pet, ...patch }, levelUp };
    }

    /** 用道具喂养 / 清洁 / 玩耍 / 治疗；属性做 0~100 截断 */
    static async useItem(pet: any, itemKey: string) {
        const item = ITEMS_BY_KEY[itemKey];
        if (!item) throw new Error('没有这种道具');
        const cur = {
            hunger: pet.hunger ?? INIT_STATUS.hunger,
            mood: pet.mood ?? INIT_STATUS.mood,
            clean: pet.clean ?? INIT_STATUS.clean,
            health: pet.health ?? INIT_STATUS.health,
        };
        const patch = {
            hunger: clampStatus(cur.hunger + (item.hunger || 0)),
            mood: clampStatus(cur.mood + (item.mood || 0)),
            clean: clampStatus(cur.clean + (item.clean || 0)),
            health: clampStatus(cur.health + (item.health || 0)),
            lastTickAt: new Date(),
        };
        await collPet.updateOne({ _id: pet._id }, { $set: patch });
        let next = { ...pet, ...patch };
        let levelUp = 0;
        if (item.exp) {
            const r = await PetModel.addExp(next, item.exp);
            next = r.pet;
            levelUp = r.levelUp;
        }
        return { pet: next, levelUp, item };
    }
}

// ------------------------------------------------------------------ 对战

export interface BattleSide {
    uid: number;
    uname: string;
    petId: ObjectId;
    petName: string;
    species: string;
    icon: string;
    level: number;
    stats: { hp: number, atk: number, def: number, spd: number };
}

function damage(atk: number, def: number) {
    const raw = atk * (0.85 + Math.random() * 0.3) - def * 0.45;
    return Math.max(1, Math.round(raw));
}

function sideOf(uid: number, uname: string, pet: any): BattleSide {
    const ap = appearanceOf(pet.species, pet.level || 1);
    return {
        uid,
        uname,
        petId: pet._id,
        petName: pet.name,
        species: pet.species,
        icon: ap.icon,
        level: pet.level || 1,
        stats: effectiveStats(pet),
    };
}

/**
 * 回合制模拟：速度决定先手，最多 rounds 回合。
 * 只算，不写库，方便先预览再落盘。
 */
export function simulate(a: BattleSide, b: BattleSide, rounds: number, nameOf: (s: BattleSide) => string) {
    let hpA = a.stats.hp;
    let hpB = b.stats.hp;
    const log: string[] = [];
    let round = 0;

    const attack = (fromA: boolean) => {
        const attacker = fromA ? a : b;
        const defender = fromA ? b : a;
        const dmg = damage(attacker.stats.atk, defender.stats.def);
        if (fromA) hpB = Math.max(0, hpB - dmg);
        else hpA = Math.max(0, hpA - dmg);
        log.push(`${nameOf(attacker)} 攻击 ${nameOf(defender)}，造成 ${dmg} 点伤害（对方剩 ${fromA ? hpB : hpA}）`);
    };

    while (round < rounds && hpA > 0 && hpB > 0) {
        round += 1;
        // 速度快的先出手；一样快就随机
        const aFirst = a.stats.spd > b.stats.spd
            ? true
            : (a.stats.spd < b.stats.spd ? false : Math.random() < 0.5);
        attack(aFirst);
        if (hpA > 0 && hpB > 0) attack(!aFirst);
    }

    let winner: 'a' | 'b' | 'draw' = 'draw';
    if (hpA > 0 && hpB <= 0) winner = 'a';
    else if (hpB > 0 && hpA <= 0) winner = 'b';
    else if (hpA !== hpB) winner = hpA > hpB ? 'a' : 'b';
    return { winner, log, rounds: round, hpA, hpB };
}

class BattleModel {
    static coll = collBattle;

    static async save(doc: any) {
        const res = await collBattle.insertOne(doc);
        return res.insertedId;
    }

    static async get(id: string) {
        return collBattle.findOne({ _id: new ObjectId(String(id)) });
    }

    /** 最近的对战（给对战大厅当动态流） */
    static async recent(limit = 20) {
        return collBattle.find({}).sort({ at: -1 }).limit(limit).toArray();
    }

    /** 某人今天的对战次数（两侧都算），用于每日上限 */
    static async countToday(uid: number) {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        return collBattle.countDocuments({
            at: { $gte: start },
            $or: [{ 'a.uid': uid }, { 'b.uid': uid }],
        });
    }

    /** 胜场榜 */
    static async topPets(limit = 30) {
        return collPet.find({}).sort({ wins: -1, level: -1 }).limit(limit).toArray();
    }
}

/** 取用户硬币余额（直接读用户文档，避免依赖 User 类的字段暴露） */
export async function coinNow(uid: number): Promise<number> {
    const doc: any = await UserModel.coll.findOne({ _id: uid }, { projection: { coin_now: 1 } });
    return (doc && Number(doc.coin_now)) || 0;
}

/** 取用户展示名（昵称优先，其次用户名） */
export async function displayNameOf(uid: number): Promise<string> {
    const doc: any = await UserModel.coll.findOne(
        { _id: uid }, { projection: { uname: 1, displayName: 1 } },
    );
    if (!doc) return `UID ${uid}`;
    return doc.displayName || doc.uname || `UID ${uid}`;
}

/**
 * 拿硬币模型的句柄。
 * 硬币是 coin 插件提供的（挂在 global.Hydro.model.coin 上），这里按需取，
 * 取不到就明确报错，避免「宠物买了但没扣钱」这种事。
 */
export function coinModel(): any {
    const m = (global as any).Hydro?.model?.coin;
    if (!m || typeof m.inc !== 'function' || typeof m.decr !== 'function') {
        throw new Error('硬币插件（coin）未安装或未加载，宠物系统无法收费');
    }
    return m;
}

export { PetModel, BattleModel, SPECIES };
