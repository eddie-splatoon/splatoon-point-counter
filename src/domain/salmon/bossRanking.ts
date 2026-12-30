// オオモノごとの討伐数の並べ方
import {salmonBossOrder} from './bosses';
import {BossCount} from './job';

/** 自分の討伐数の多い順（同数ならオオモノの表示順） */
export const compareBossCounts = (a: BossCount, b: BossCount): number =>
    b.selfKills - a.selfKills || salmonBossOrder(a.boss) - salmonBossOrder(b.boss);

/** 自分の討伐数の多い順。0 体は除く */
export const rankBosses = (counts: BossCount[]): BossCount[] =>
    counts.filter((c) => c.selfKills > 0).sort(compareBossCounts);
