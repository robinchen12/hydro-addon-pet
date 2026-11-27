# 宠物乐园

> pet 0.2.0 · HydroOJ 插件

新版自研插件：宠物乐园。花硬币在商店领养宠物（16 种，普通/稀有/神兽），宠物有「饱食/心情/清洁/生命」四维并随真实时间衰减；用硬币买道具喂养、洗澡、玩耍、吃药来涨经验升级（1~8 级）；宠物之间可以 PK（回合制自动战斗，胜者有硬币与经验奖励，每天有次数上限）。

## 演示视频

> [观看中文配音介绍视频](https://github.com/robinchen12/hydro-addon-pet/releases/tag/video)（1280×720，约 1 分钟）

## 功能

- 花硬币在商店领养宠物（16 种，普通/稀有/神兽），宠物有「饱食/心情/清洁/生命」四维并随真实时间衰减
- 用硬币买道具喂养、洗澡、玩耍、吃药来涨经验升级（1~8 级）
- 宠物之间可以 PK（回合制自动战斗，胜者有硬币与经验奖励，每天有次数上限）

## 路由

`/pet`、`/pet/shop`、`/pet/pk`、`/pet/battle/:id`、`/pet/rank`；首页模块 `pet`

## 安装

```bash
# 1. 放进 Hydro 的 addons 目录
git clone https://github.com/robinchen12/hydro-addon-pet.git /root/.hydro/addons/pet

# 2. 登记到 /root/.hydro/addon.json 的 addons 数组
#    形如 "/root/.hydro/addons/pet"

# 3. 重启
pm2 restart hydrooj
```

## 配置

安装后在「控制面板 → 系统设置」中搜索 `pet` 对应的配置项。部分插件需要先安装同站点的其他插件（如宠物/课程依赖硬币系统），请按「功能」一节说明准备。

## 兼容

- HydroOJ 5.x Community
- Node.js 18+

## License

MIT，详见 [LICENSE](./LICENSE)
