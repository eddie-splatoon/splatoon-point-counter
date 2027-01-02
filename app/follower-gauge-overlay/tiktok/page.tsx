import FollowerGaugeOverlay from '@/presentation/followers/FollowerGaugeOverlay';

/** 縦型配信（1080x1920）用の TikTok のフォロワーゲージ（260x440）。TikTok LIVE 連携（pnpm tiktok）が送るフォロワー数を出す */
export default function TikTokFollowerGaugeOverlayPage() {
    return <FollowerGaugeOverlay layout="portrait" source="tiktok"/>;
}
