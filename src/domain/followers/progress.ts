// フォロワーゲージに出す値

export const FOLLOWER_MILESTONE_STEP = 100; // TikTok の目標が未設定のとき、この人数きざみで次の目標を決める

export interface FollowerProgress {
    current: number;
    target: number;
}

/**
 * フォロワーゲージに出す値。Twitch のクリエイターゴール（フォロワー型）を優先し、
 * 無ければ手入力の目標とフォロワー総数を使う。どちらも無ければ null（ゲージを出さない）
 */
export function getFollowerProgress(
    twitch: {followerTotal: number | null; goal: {current: number; target: number} | null},
    followerGoal: number | null,
): FollowerProgress | null {
    if (twitch.goal) return twitch.goal;
    if (twitch.followerTotal === null || followerGoal === null) return null;
    return {current: twitch.followerTotal, target: followerGoal};
}

/**
 * TikTok のフォロワーゲージに出す値。目標は手入力のものを使い、無ければ次の FOLLOWER_MILESTONE_STEP 人きざみにする
 * （193 人なら 200、200 人に届いたら 300）。フォロワー数を受け取っていなければ null（ゲージを出さない）
 */
export function getTikTokFollowerProgress(followerTotal: number | null, tiktokFollowerGoal: number | null): FollowerProgress | null {
    if (followerTotal === null) return null;
    const nextMilestone = (Math.floor(followerTotal / FOLLOWER_MILESTONE_STEP) + 1) * FOLLOWER_MILESTONE_STEP;
    return {current: followerTotal, target: tiktokFollowerGoal ?? nextMilestone};
}
