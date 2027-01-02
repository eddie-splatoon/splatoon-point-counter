import FollowerGaugeOverlay from '@/presentation/followers/FollowerGaugeOverlay';

/** 縦型配信（1080x1920）用の Twitch のフォロワーゲージ（260x440）。設定は /follower-gauge-overlay と共通 */
export default function VerticalFollowerGaugeOverlayPage() {
    return <FollowerGaugeOverlay layout="portrait"/>;
}
