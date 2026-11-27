import {
    Context, Handler, ObjectId, PRIV, SettingModel, Types, ValidationError, param, query,
} from 'hydrooj';
import { HomeHandler } from 'hydrooj/src/handler/home';
import {
    ITEMS, ITEMS_BY_KEY, LEVEL_EXP, MAX_LEVEL, NAME_MAX, NAME_MIN,
    RARITY_TEXT, SPECIES, SPECIES_BY_KEY, STAGES,
} from './data';
import {
    BattleModel, PetModel, appearanceOf, cfgBool, cfgNum, coinModel, coinNow, decay, displayNameOf,
    effectiveStats, expToNext, isWeak, power, priceOf, simulate,
} from './model';

/**
 * 宠物系统
 *
 * 玩法（把两个参考项目合起来）：
 *   1. 花硬币在宠物商店买宠物（硬币 = coin 插件里那个货币）
 *   2. 宠物有「饱食 / 心情 / 清洁 / 生命」四维，会随真实时间衰减（离线也掉）
 *   3. 花硬币买道具喂养 / 洗澡 / 玩耍 / 吃药，涨经验、长等级（1~8 级）
 *   4. 宠物之间可以 PK：自动回合制，胜者有硬币奖励与经验，每天有次数上限防刷
 *   5. 排行榜按战力排
 *
 * 数值与数据全在 model.ts / data.ts，这里只做鉴权、收硬币、渲染。
 */

/** 展示用：给宠物补上模板需要的派生字段 */
function decorate(pet: any) {
    if (!pet) return null;
    const sp = SPECIES_BY_KEY[pet.species];
    const stats = effectiveStats(pet);
    const need = expToNext(pet.level || 1, pet.species);
    // 形象随等级变化：幼年(1-2) → 成长(3-4) → 成熟(5-6) → 传说(7-8)
    const ap = appearanceOf(pet.species, pet.level || 1);
    return {
        ...pet,
        speciesName: sp ? sp.name : pet.species,
        icon: ap.icon,
        rarity: sp ? sp.rarity : 'common',
        rarityText: RARITY_TEXT[sp ? sp.rarity : 'common'],
        stats,
        power: power(pet),
        weak: isWeak(pet),
        expNeed: Number.isFinite(need) ? need : null,
        expPercent: Number.isFinite(need) && need > 0
            ? Math.min(100, Math.round(((pet.exp || 0) / need) * 100))
            : 100,
        maxLevel: (pet.level || 1) >= MAX_LEVEL,
        // stageKey / stageName / stageBadge / stageColor / stageGlow / stageSoft /
        // isFinalStage / nextStageLevel / icon 都在这里
        ...ap,
    };
}

function checkName(raw: string) {
    const name = String(raw || '').trim();
    if (name.length < NAME_MIN || name.length > NAME_MAX) {
        throw new ValidationError('name', null, `名字请控制在 ${NAME_MIN}~${NAME_MAX} 个字`);
    }
    return name;
}

class PetMineHandler extends Handler {
    /** 刚喂完东西升级了会带 ?up=<新等级> 回来，用来放升级/进化横幅 */
    @query('up', Types.Int, true)
    async get(domainId: string, up?: number) {
        const uid = this.user._id;
        const pets = await PetModel.listByUid(uid);
        const synced = [];
        for (const p of pets) synced.push(await PetModel.sync(p));
        const decorated = synced.map(decorate);
        this.response.template = 'pet_mine.html';
        this.response.body = {
            pets: decorated,
            items: ITEMS,
            coin: await coinNow(uid),
            maxPets: cfgNum('maxPets', 6),
            upLevel: up && up > 1 ? up : 0,
        };
    }
}

class PetShopHandler extends Handler {
    async get() {
        const uid = this.user._id;
        this.response.template = 'pet_shop.html';
        this.response.body = {
            species: SPECIES.map((s) => ({
                ...s,
                price: priceOf(s.key),
                rarityText: RARITY_TEXT[s.rarity],
            })),
            // 商店里的「进化预览」要用：给每个阶段的名字与进化等级
            stages: STAGES,
            coin: await coinNow(uid),
            owned: await PetModel.count(uid),
            maxPets: cfgNum('maxPets', 6),
        };
    }

    @param('species', Types.String)
    @param('name', Types.String, true)
    async post(domainId: string, species: string, name?: string) {
        const uid = this.user._id;
        const sp = SPECIES_BY_KEY[species];
        if (!sp) throw new ValidationError('species', null, '没有这种宠物');
        const maxPets = cfgNum('maxPets', 6);
        if (await PetModel.count(uid) >= maxPets) {
            throw new ValidationError('species', null, `最多只能养 ${maxPets} 只宠物，先放生一只吧`);
        }
        const price = priceOf(species);
        const coin = coinModel();
        const ok = await coin.decr(uid, uid, price, `购买宠物：${sp.name}`);
        if (!ok) throw new ValidationError('species', null, `硬币不够，还差 ${price - await coinNow(uid)} 枚`);
        await PetModel.create(uid, species, checkName(name || sp.name));
        this.response.redirect = this.url('pet_mine');
    }
}

/** 喂养 / 洗澡 / 玩耍 / 吃药：都是「花硬币买道具立刻使用」 */
class PetFeedHandler extends Handler {
    @param('id', Types.ObjectId)
    @param('item', Types.String)
    async post(domainId: string, id: ObjectId, item: string) {
        const uid = this.user._id;
        const pet = await PetModel.get(id);
        if (!pet || pet.uid !== uid) throw new ValidationError('id', null, '这不是你的宠物');
        const it = ITEMS_BY_KEY[item];
        if (!it) throw new ValidationError('item', null, '没有这种道具');
        const coin = coinModel();
        const ok = await coin.decr(uid, uid, it.price, `宠物道具：${it.name}`);
        if (!ok) throw new ValidationError('item', null, `硬币不够，${it.name} 需要 ${it.price} 枚`);
        const synced = await PetModel.sync(pet);
        const r = await PetModel.useItem(synced, item);
        // 升级了就带上新等级跳回去，宠物页会弹「升级 / 进化」横幅（小朋友最在意这个反馈）
        this.response.redirect = this.url('pet_mine', r.levelUp ? { up: r.pet.level } : {});
    }
}

class PetRenameHandler extends Handler {
    @param('id', Types.ObjectId)
    @param('name', Types.String)
    async post(domainId: string, id: ObjectId, name: string) {
        const pet = await PetModel.get(id);
        if (!pet || pet.uid !== this.user._id) throw new ValidationError('id', null, '这不是你的宠物');
        await PetModel.update(id, { name: checkName(name) });
        this.response.redirect = this.url('pet_mine');
    }
}

class PetActiveHandler extends Handler {
    @param('id', Types.ObjectId)
    async post(domainId: string, id: ObjectId) {
        const pet = await PetModel.get(id);
        if (!pet || pet.uid !== this.user._id) throw new ValidationError('id', null, '这不是你的宠物');
        await PetModel.setActive(this.user._id, id);
        this.response.redirect = this.url('pet_mine');
    }
}

class PetReleaseHandler extends Handler {
    @param('id', Types.ObjectId)
    async post(domainId: string, id: ObjectId) {
        const pet = await PetModel.get(id);
        if (!pet || pet.uid !== this.user._id) throw new ValidationError('id', null, '这不是你的宠物');
        await PetModel.remove(this.user._id, id);
        this.response.redirect = this.url('pet_mine');
    }
}

class PetPkHandler extends Handler {
    @query('uid', Types.PositiveInt, true)
    async get(domainId: string, uid?: number) {
        const me = this.user._id;
        const mine = await PetModel.sync(await PetModel.getActive(me));
        // 对手候选：别人养的宠物，按等级与胜场粗排，取前 40 个
        const targets = await PetModel.coll.find({ uid: { $ne: me } })
            .sort({ level: -1, wins: -1 }).limit(40).toArray();
        const synced = [];
        for (const t of targets) synced.push(await PetModel.sync(t));
        const decorated = synced.map(decorate)
            .filter((p) => p)
            .sort((a, b) => b.power - a.power);
        const used = await BattleModel.countToday(me);
        const limit = cfgNum('pkDailyLimit', 10);
        this.response.template = 'pet_pk.html';
        this.response.body = {
            mine: decorate(mine),
            targets: decorated,
            recent: (await BattleModel.recent(12)).map((b) => ({
                _id: b._id,
                at: b.at,
                a: b.a, b: b.b, winner: b.winner, reward: b.reward,
            })),
            used,
            limit,
            left: Math.max(0, limit - used),
            reward: cfgNum('pkReward', 5),
            focusUid: uid || null,
        };
    }

    @param('petId', Types.ObjectId)
    async post(domainId: string, petId: ObjectId) {
        const me = this.user._id;
        const myPet = await PetModel.sync(await PetModel.getActive(me));
        if (!myPet) throw new ValidationError('petId', null, '你还没有宠物，先去宠物商店领一只吧');

        const foePet = await PetModel.get(petId);
        if (!foePet) throw new ValidationError('petId', null, '找不到这只宠物');
        if (foePet.uid === me) throw new ValidationError('petId', null, '不能挑战自己的宠物');

        const limit = cfgNum('pkDailyLimit', 10);
        const used = await BattleModel.countToday(me);
        if (used >= limit) throw new ValidationError('petId', null, `今天已经打了 ${used} 场，明天再来吧`);

        const [myName, foeName] = await Promise.all([
            displayNameOf(me),
            displayNameOf(foePet.uid),
        ]);

        const apA = appearanceOf(myPet.species, myPet.level || 1);
        const apB = appearanceOf(foePet.species, foePet.level || 1);
        const sideA = {
            uid: me,
            uname: myName,
            petId: myPet._id,
            petName: myPet.name,
            species: myPet.species,
            icon: apA.icon,
            stageName: apA.stageName,
            stageKey: apA.stageKey,
            level: myPet.level || 1,
            stats: effectiveStats(myPet),
        };
        const sideB = {
            uid: foePet.uid,
            uname: foeName,
            petId: foePet._id,
            petName: foePet.name,
            species: foePet.species,
            icon: apB.icon,
            stageName: apB.stageName,
            stageKey: apB.stageKey,
            level: foePet.level || 1,
            stats: effectiveStats(foePet),
        };

        const rounds = Math.max(1, Math.round(cfgNum('battleRounds', 30)));
        const result = simulate(sideA, sideB, rounds, (s) => `${s.icon} ${s.petName}`);
        const reward = result.winner === 'draw' ? 0 : Math.max(0, Math.round(cfgNum('pkReward', 5)));

        const battleId = await BattleModel.save({
            at: new Date(),
            a: sideA,
            b: sideB,
            winner: result.winner,
            log: result.log,
            rounds: result.rounds,
            reward,
        });

        // 结算：胜负面、经验、硬币
        const winExp = Math.max(0, Math.round(cfgNum('pkWinExp', 20)));
        const loseExp = Math.max(0, Math.round(cfgNum('pkLoseExp', 6)));
        const patchA: any = {};
        const patchB: any = {};
        if (result.winner === 'a') {
            patchA.wins = (myPet.wins || 0) + 1;
            patchB.losses = (foePet.losses || 0) + 1;
        } else if (result.winner === 'b') {
            patchB.wins = (foePet.wins || 0) + 1;
            patchA.losses = (myPet.losses || 0) + 1;
        } else {
            patchA.draws = (myPet.draws || 0) + 1;
            patchB.draws = (foePet.draws || 0) + 1;
        }
        // 打一场也要掉点状态，避免「无限刷」
        const drain = cfgNum('pkDrain', 8);
        patchA.hunger = Math.max(0, (myPet.hunger ?? 80) - drain);
        patchA.mood = Math.max(0, (myPet.mood ?? 80) - drain / 2);
        patchB.hunger = Math.max(0, (foePet.hunger ?? 80) - drain);
        patchB.mood = Math.max(0, (foePet.mood ?? 80) - drain / 2);
        await Promise.all([
            PetModel.update(myPet._id, patchA),
            PetModel.update(foePet._id, patchB),
            PetModel.addExp(myPet, result.winner === 'a' ? winExp : loseExp),
            PetModel.addExp(foePet, result.winner === 'b' ? winExp : loseExp),
        ]);
        if (reward > 0 && result.winner !== 'draw') {
            // 奖励发给「赢的那一方」，不是发起挑战的人
            const winnerSide = result.winner === 'a' ? sideA : sideB;
            const coin = coinModel();
            await coin.inc(winnerSide.uid, winnerSide.uid, reward, `宠物对战胜利奖励（${winnerSide.petName}）`);
        }

        this.response.redirect = this.url('pet_battle', { id: battleId });
    }
}

class PetBattleHandler extends Handler {
    @param('id', Types.ObjectId)
    async get(domainId: string, id: ObjectId) {
        const battle = await BattleModel.get(String(id));
        if (!battle) throw new ValidationError('id', null, '找不到这场对战');
        this.response.template = 'pet_battle.html';
        this.response.body = { battle };
    }
}

class PetRankHandler extends Handler {
    async get() {
        const pets = await BattleModel.topPets(300);
        const decorated = [];
        for (const p of pets) decorated.push(decorate(await PetModel.sync(p)));
        decorated.sort((a, b) => b.power - a.power || (b.level - a.level) || (b.wins - a.wins));
        const uids = Array.from(new Set(decorated.map((p) => p.uid)));
        const udict: any = {};
        for (const uid of uids.slice(0, 100)) {
            udict[uid] = `@${await displayNameOf(uid)}`;
        }
        this.response.template = 'pet_rank.html';
        this.response.body = { pets: decorated.slice(0, 50), udict, myUid: this.user._id };
    }
}

export async function apply(ctx: Context) {
    ctx.inject(['setting'], (c) => {
        c.setting.SystemSetting(
            SettingModel.Setting('pet', 'pet.priceFactor', 1, 'float', '宠物价格倍率', '商店里所有宠物的价格 × 这个数；想让孩子更容易买到就调小'),
            SettingModel.Setting('pet', 'pet.maxPets', 6, 'number', '每人最多养几只', '达到上限后要先放生才能再买'),
            SettingModel.Setting('pet', 'pet.pkReward', 5, 'number', '对战胜利奖励（硬币）', '打赢一场给多少硬币；填 0 表示不给硬币奖励'),
            SettingModel.Setting('pet', 'pet.pkDailyLimit', 10, 'number', '每日对战上限（场）', '每人每天最多打几场，防止刷奖励'),
            SettingModel.Setting('pet', 'pet.pkWinExp', 20, 'number', '胜利获得经验', ''),
            SettingModel.Setting('pet', 'pet.pkLoseExp', 6, 'number', '失败获得经验', '输的一方也能拿一点，鼓励再来'),
            SettingModel.Setting('pet', 'pet.battleRounds', 30, 'number', '对战最多回合数', '超过回合数还没分出胜负就按剩余血量判定'),
            SettingModel.Setting('pet', 'pet.pkDrain', 8, 'number', '对战消耗饱食度', '每打一场掉多少饱食，避免无脑刷'),
            SettingModel.Setting('pet', 'pet.decayHunger', 5, 'number', '饱食度每小时下降', '离线也会掉，所以记得回来喂'),
            SettingModel.Setting('pet', 'pet.decayMood', 3, 'number', '心情每小时下降', ''),
            SettingModel.Setting('pet', 'pet.decayClean', 4, 'number', '清洁每小时下降', ''),
            SettingModel.Setting('pet', 'pet.decayHealth', 6, 'number', '饿肚子时每小时掉血', '饱食度归零后开始掉生命'),
            SettingModel.Setting('pet', 'pet.healHealth', 2, 'number', '吃饱时每小时回血', '饱食度 ≥ 40 时慢慢回血'),
        );
    });

    ctx.Route('pet_mine', '/pet', PetMineHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_shop', '/pet/shop', PetShopHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_feed', '/pet/:id/feed', PetFeedHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_rename', '/pet/:id/rename', PetRenameHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_active', '/pet/:id/active', PetActiveHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_release', '/pet/:id/release', PetReleaseHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_pk', '/pet/pk', PetPkHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_battle', '/pet/battle/:id', PetBattleHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('pet_rank', '/pet/rank', PetRankHandler);

    ctx.injectUI('ControlPanel', 'pet_rank', { icon: 'heart' });

    // 首页模块：让孩子的宠物出现在首页
    (HomeHandler.prototype as any).getPet = async function getPet(domainId: string, payload: any) {
        const uid = (this.user && this.user.hasPriv(PRIV.PRIV_USER_PROFILE)) ? this.user._id : 0;
        const pet = uid ? await PetModel.sync(await PetModel.getActive(uid)) : null;
        return {
            pet: decorate(pet),
            loggedIn: !!uid,
            title: (payload && payload.title) || '我的宠物',
        };
    };

    ctx.i18n.load('zh', {
        pet: '宠物乐园',
        pet_mine: '我的宠物',
        pet_shop: '宠物商店',
        pet_pk: '宠物对战',
        pet_battle: '对战详情',
        pet_rank: '宠物排行',
        pet_feed: '喂养',
        pet_rename: '改名',
        pet_active: '出战',
        pet_release: '放生',
    });
}
