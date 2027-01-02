// サイドパネルのスロットの選び方・高さの目安・縦型配信用の拡大率
import {SidePanelSettings, SidePanelSlot} from './settings';

/**
 * ローテーション枠でいま表示するスロット。rotationIndex 番目から1つずつ回す。
 * 表示するものが無いスロット（お題が0個・データ未取得など）は飛ばす（空白の時間を作らない）。表示できるものが無ければ null
 */
export function pickRotationSlot(settings: SidePanelSettings, rotationIndex: number, canShow: (slot: SidePanelSlot) => boolean = () => true): SidePanelSlot | null {
    const slots = settings.rotationSlots.filter(canShow);
    return slots.length === 0 ? null : slots[rotationIndex % slots.length];
}

// ---- 下段の高さの目安（コントロールパネルの警告用） ----

// サイドパネル（横長）の高さ。フォロワーゲージは別のオーバーレイ（/follower-gauge-overlay、250x144）にしたので、その下に置く
export const SLOT_AREA_HEIGHT = 440;
const SLOT_GAP = 12;

/** スロットの高さの目安（px）。お題は個数で変わり、0 個なら何も表示しない。バーンダウンは読める最低限の高さ */
export function estimateSlotHeight(slot: SidePanelSlot, challengeCount: number): number {
    switch (slot) {
        case 'schedule':
            return 222; // 見出しが 2 行になるバイトチームコンテストの高さ
        case 'salmon':
            return 200;
        case 'bossRanking':
            return 180; // 前回・本日とも 3 体ずつ出たときの高さ（約 172px）に余裕を持たせた値
        case 'weaponCard':
            return 180;
        case 'challenges':
            return challengeCount === 0 ? 0 : 50 + 50 * challengeCount;
        case 'burndown':
            return 300;
    }
}

/** 固定枠と、ローテーション枠で一番高いスロットを合わせて、下段に収まらない見込みか */
export function exceedsSlotArea(settings: Pick<SidePanelSettings, 'fixedSlots' | 'rotationSlots' | 'challenges'>): boolean {
    const heights = (slots: SidePanelSlot[]) => slots.map((slot) => estimateSlotHeight(slot, settings.challenges.length)).filter((h) => h > 0);
    const fixed = heights(settings.fixedSlots);
    const rotation = Math.max(0, ...heights(settings.rotationSlots));
    const parts = rotation > 0 ? [...fixed, rotation] : fixed;
    const total = parts.reduce((sum, h) => sum + h, 0) + SLOT_GAP * Math.max(0, parts.length - 1);
    return total > SLOT_AREA_HEIGHT;
}

// ---- 縦型配信用のレイアウト（1080x1920 のキャンバス上部の横長の枠） ----

export const VERTICAL_PANEL_WIDTH = 990;
export const VERTICAL_PANEL_HEIGHT = 440;
// 枠の端に付かないようにする余白
export const VERTICAL_PANEL_PADDING = 16;
// スロットのカードの幅（サイドパネルの幅）と、拡大の上限（スロットが少ないときに大きくなりすぎないように）
const SLOT_WIDTH = 250;
const MAX_VERTICAL_SCALE = 1.5;

/** 縦型レイアウトでスロットを並べる領域の大きさ（px） */
export function verticalSlotArea(): {width: number; height: number} {
    return {
        width: VERTICAL_PANEL_WIDTH - VERTICAL_PANEL_PADDING * 2,
        height: VERTICAL_PANEL_HEIGHT - VERTICAL_PANEL_PADDING * 2,
    };
}

/**
 * 縦型レイアウトでスロットのカードを拡大する倍率。固定枠を左から横に並べ、ローテーション枠を最後の列に置いたとき、
 * 領域に収まる最大の倍率（上限 MAX_VERTICAL_SCALE）。ローテーション枠は一番高いスロットに合わせる（切り替えのたびに大きさが変わらないように）。
 * 表示するものが無いスロット（データ未取得など。canShow が false）は、オーバーレイで列を作らないので数えない
 */
export function verticalSlotScale(
    settings: Pick<SidePanelSettings, 'fixedSlots' | 'rotationSlots' | 'challenges'>,
    canShow: (slot: SidePanelSlot) => boolean = () => true,
): number {
    const heights = (slots: SidePanelSlot[]) => slots.filter(canShow).map((slot) => estimateSlotHeight(slot, settings.challenges.length)).filter((h) => h > 0);
    const fixed = heights(settings.fixedSlots);
    const rotation = Math.max(0, ...heights(settings.rotationSlots));
    const columns = rotation > 0 ? [...fixed, rotation] : fixed;
    if (columns.length === 0) return 1;
    const area = verticalSlotArea();
    const width = SLOT_WIDTH * columns.length + SLOT_GAP * (columns.length - 1);
    return Math.min(MAX_VERTICAL_SCALE, area.width / width, area.height / Math.max(...columns));
}
