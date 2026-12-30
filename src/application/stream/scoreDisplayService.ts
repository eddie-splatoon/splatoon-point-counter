// スコア表示（/obs-overlay の scoreLabel / scoreValue）と、リザルトの取り込みからの自動更新。
// 配信画面の設定（POST /api/stream-data）とは別に保存し、取り込みで入れた値をコントロールパネルの保存で上書きしない
import {SalmonJobRepository, SalmonScheduleProvider} from '@/application/salmon/ports';
import {SettingsStore} from '@/application/shared/ports';
import {ImportedJob} from '@/domain/salmon/importResult';
import {computeScoreDisplay, usesHighScore} from '@/domain/stream/importedScore';
import {ScoreDisplaySettings} from '@/domain/stream/scoreDisplay';

export type ScoreDisplayService = ReturnType<typeof createScoreDisplayService>;

export function createScoreDisplayService({settings, jobs, schedule}: {
    settings: SettingsStore<ScoreDisplaySettings>;
    jobs: Pick<SalmonJobRepository, 'listTeamScores'>;
    schedule: Pick<SalmonScheduleProvider, 'get'>;
}) {
    /** 送られた項目（undefined 以外）だけを書き換えて保存する */
    function update(changes: Partial<ScoreDisplaySettings>): ScoreDisplaySettings {
        const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
        const next = {...settings.load(), ...defined};
        settings.save(next);
        return next;
    }

    /**
     * リザルトの取り込みで記録したあとに呼ぶ。最新のバイト（imported の最後）に合わせてスコア表示を書き換える。
     * 自動更新が OFF・値を決められないときは何もせず null。スケジュールはビッグラン・バイトチームコンテストのシフトの区切りにだけ使う
     */
    async function updateFromImport(imported: ImportedJob[]): Promise<ScoreDisplaySettings | null> {
        const latest = imported[imported.length - 1];
        if (!latest || !settings.load().autoUpdate) return null;
        const {job: {jobKind}, playedAt, details} = latest;
        const highScore = usesHighScore(jobKind);
        const shifts = highScore ? await schedule.get() : null;
        const display = computeScoreDisplay({jobKind, playedAt, details}, shifts, highScore ? jobs.listTeamScores(jobKind) : []);
        return display === null ? null : update(display);
    }

    return {get: settings.load, update, updateFromImport};
}
