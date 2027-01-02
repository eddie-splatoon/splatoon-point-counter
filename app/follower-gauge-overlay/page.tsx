import FollowerGaugeOverlay from '@/presentation/followers/FollowerGaugeOverlay';

/** Twitch のフォロワーゲージ（250x144）。配信画面右側のサイドパネル（250x440）の上に置く */
export default function FollowerGaugeOverlayPage() {
    return <FollowerGaugeOverlay layout="landscape"/>;
}
