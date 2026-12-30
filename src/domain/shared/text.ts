// チャットから届いた文字列を整える（視聴者参加の受付・画面スタンプ・シャケみくじで使う）

// 配信画面に出す表示名の長さ
const MAX_DISPLAY_NAME_LENGTH = 25;

// ゼロ幅文字・方向制御文字（見た目を偽装するのに使われる）
const INVISIBLE_PATTERN = /[​-‏‪-‮⁦-⁩﻿]/g;

/** 前処理: NFKC（全角の英数字・記号・空白を半角に）→ ゼロ幅・方向制御文字の除去 → 小文字・カタカナをひらがな → 空白を 1 つに */
export function normalizeJoinText(text: string): string {
    return text
        .normalize('NFKC')
        .replace(INVISIBLE_PATTERN, '')
        .toLowerCase()
        .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
        .replace(/\s+/g, ' ')
        .trim();
}

/** 表示名を整える（制御文字・書式文字を除き、重ねた結合文字は 2 つまでにして、25 文字まで）。画面には textContent で出す */
export function sanitizeDisplayName(name: string): string {
    const cleaned = name
        .normalize('NFKC')
        .replace(/[\p{Cc}\p{Cf}]/gu, '')
        .replace(/(\p{M}{2})\p{M}+/gu, '$1')
        .replace(/\s+/g, ' ')
        .trim();
    return Array.from(cleaned).slice(0, MAX_DISPLAY_NAME_LENGTH).join('');
}
