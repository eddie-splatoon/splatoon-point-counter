// 配信画面（オーバーレイ）の設定・スコア表示・エフェクト。オーバーレイは /api/stream-data でまとめて受け取る。
// 設定は SQLite に保存する（以前はメモリだけに持っていて再起動で消えた）。エフェクトと revision はメモリだけ
import {SettingsStore, StateRef} from '@/application/shared/ports';
import {EventName} from '@/domain/stream/effect';
import {StreamSettings} from '@/domain/stream/settings';

import {StreamData} from './dto';
import {ScoreDisplayService} from './scoreDisplayService';

export type StreamState = Pick<StreamData, 'lastEvent' | 'revision'>;

export const createStreamState = (): StreamState => ({lastEvent: null, revision: 0});

export function createStreamService({state, settings, scoreDisplay}: {
    state: StateRef<StreamState>;
    settings: SettingsStore<StreamSettings>;
    scoreDisplay: Pick<ScoreDisplayService, 'get'>;
}) {
    function getData(): StreamData {
        const {scoreLabel, scoreValue} = scoreDisplay.get();
        const {lastEvent, revision} = state.get();
        return {...settings.load(), scoreLabel, scoreValue, lastEvent, revision, settingsStored: settings.isStored()};
    }

    /** 送られた項目だけを書き換えて保存する（検証は parseStreamSettingsUpdate で済ませておく） */
    function updateSettings(update: Partial<StreamSettings>): StreamData {
        settings.save({...settings.load(), ...update});
        const {lastEvent, revision} = state.get();
        state.set({lastEvent, revision: revision + 1});
        return getData();
    }

    /** エフェクトを出す。設定は変えない */
    function showEffect(name: EventName, now = Date.now()): StreamData {
        state.set({lastEvent: {name, timestamp: now}, revision: state.get().revision + 1});
        return getData();
    }

    return {getData, updateSettings, showEffect};
}
