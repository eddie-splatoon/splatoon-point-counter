import SidePanelOverlay from '@/presentation/sidePanel/SidePanelOverlay';

/** 縦型配信（1080x1920）の上部の横長の枠（990x440）に置くサイドパネル。設定は /side-panel-overlay と共通 */
export default function VerticalSidePanelOverlayPage() {
    return <SidePanelOverlay layout="vertical"/>;
}
