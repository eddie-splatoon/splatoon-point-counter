// ブキ埋めカード。埋まっているブキは「カード開始以降に記録したバイトのブキ」と「手動で埋めたブキ」を合わせたもの
import {SettingsStore} from '@/application/shared/ports';
import {WeaponCardState} from '@/domain/salmon/weaponCard';
import {SALMON_WEAPON_COUNT} from '@/domain/salmon/weapons';

import {ObtainedWeapon, WeaponCard} from './dto';
import {SalmonJobRepository} from './ports';

export type WeaponCardService = ReturnType<typeof createWeaponCardService>;

export function createWeaponCardService({card, jobs}: {card: SettingsStore<WeaponCardState>; jobs: Pick<SalmonJobRepository, 'listSuppliedWeapons'>}) {
    function getCard(): WeaponCard {
        const {startedAt, manual} = card.load();
        const obtained = new Map<string, ObtainedWeapon>();
        for (const {at, weapons} of jobs.listSuppliedWeapons(startedAt)) {
            for (const key of weapons) {
                if (!obtained.has(key)) obtained.set(key, {key, at, source: 'job'});
            }
        }
        // 手動で埋めたあとに記録でも埋まったものは、記録由来（手動では外せない）として最初に埋めた時刻を残す
        for (const {key, at} of manual) {
            const fromJob = obtained.get(key);
            obtained.set(key, fromJob ? {...fromJob, at: Math.min(fromJob.at, at)} : {key, at, source: 'manual'});
        }
        return {startedAt, total: SALMON_WEAPON_COUNT, obtained: [...obtained.values()].sort((a, b) => a.at - b.at)};
    }

    /** 手動で埋める / 手動で埋めたものを外す（記録から埋まったものは、記録を取り消さないと外れない） */
    function setManual(key: string, obtained: boolean, now = Date.now()): WeaponCard {
        const state = card.load();
        const manual = state.manual.filter((m) => m.key !== key);
        if (obtained) manual.push(state.manual.find((m) => m.key === key) ?? {key, at: now});
        card.save({...state, manual});
        return getCard();
    }

    /** 新しいカードを始める（これより前の記録と手動分は数えない） */
    function start(now = Date.now()): WeaponCard {
        card.save({startedAt: now, manual: []});
        return getCard();
    }

    return {getCard, setManual, start};
}
