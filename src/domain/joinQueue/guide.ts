// 合流のしかたの説明（/join-guide-overlay）

// ゲーム内のチャンネル機能のチャンネル名
export const JOIN_CHANNEL_NAME = 'エディch';
// 通知リストに出る配信者のゲーム内のなまえ（ここに「合流可能」と出たら合流してもらう）
export const JOIN_HOST_NAME = 'エディ©ついっち';
// 部屋のパスワードの既定値。配信のたびに声とチャットで伝えている公開の値なので、コードに置く（変えた値はメモリだけ）
export const JOIN_DEFAULT_PASSWORD = '1111';
// 説明を出しておく時間（出しっぱなしでゲーム画面を隠さないように、自動で消す）
export const JOIN_GUIDE_DURATION_MS = 90_000;
const JOIN_PASSWORD_PATTERN = /^[0-9]{1,8}$/;

/** パスワードの入力を半角の数字にそろえる（1〜8 桁の数字でなければ null） */
export function normalizeJoinPassword(value: string): string | null {
    const normalized = value.normalize('NFKC').trim();
    return JOIN_PASSWORD_PATTERN.test(normalized) ? normalized : null;
}
