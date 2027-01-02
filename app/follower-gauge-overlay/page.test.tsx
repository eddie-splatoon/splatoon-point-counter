import { render, screen } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getInitialStreamData } from '@/application/stream/testing';
import { getDefaultSidePanelSettings, SidePanelSettings } from '@/domain/sidePanel/settings';


import FollowerGaugeOverlayPage from './page';
import TikTokFollowerGaugeOverlayPage from './tiktok/page';
import VerticalFollowerGaugeOverlayPage from './vertical/page';

vi.mock('@/presentation/followers/InkTankGauge', () => ({
  default: ({ current, target, variant }: { current: number; target: number; variant: string }) => (
    <div data-testid="InkTankGauge" data-variant={variant}>{current} / {target}</div>
  ),
}));

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

const noTwitch = { followerTotal: null, goal: null, lastFollowAt: null, updatedAt: null, revision: 0 };
const twitch = { ...noTwitch, followerTotal: 10, updatedAt: 1, revision: 1 };

const noTikTok = { followerTotal: null, lastFollowAt: null, updatedAt: null, revision: 0 };
const tiktok = { ...noTikTok, followerTotal: 193, updatedAt: 1, revision: 1 };

const mockApis = (settings: SidePanelSettings, twitchData: object = noTwitch, failing: string[] = [], tiktokData: object = noTikTok) => {
  mockedAxios.get.mockImplementation(async (url: string) => {
    if (failing.includes(url)) throw new Error('500');
    if (url === '/api/side-panel') return { data: settings, status: 200 };
    if (url === '/api/stream-data') return { data: getInitialStreamData(), status: 200 };
    if (url === '/api/twitch') return { data: twitchData, status: 200 };
    if (url === '/api/tiktok') return { data: tiktokData, status: 200 };
    throw new Error(`unexpected ${url}`);
  });
};

// 何も出さないことを確かめる前に、すべての問い合わせが終わるのを待つ
const settled = () => vi.waitFor(() => expect(mockedAxios.get).toHaveBeenCalledTimes(3)).then(() => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('FollowerGaugeOverlayPage', () => {
  it('fits above the side panel', () => {
    mockedAxios.get.mockReturnValue(new Promise(() => {}));
    const { container } = render(<FollowerGaugeOverlayPage />);
    expect(container.firstChild).toHaveStyle({ width: '250px', height: '144px' });
  });

  it('shows the Twitch follower goal', async () => {
    mockApis({ ...getDefaultSidePanelSettings(), followerGoal: 50 }, { ...twitch, goal: { current: 12, target: 30 } });
    render(<FollowerGaugeOverlayPage />);

    expect(await screen.findByTestId('InkTankGauge')).toHaveTextContent('12 / 30');
  });

  it('uses the manual goal when Twitch has no follower goal', async () => {
    mockApis({ ...getDefaultSidePanelSettings(), followerGoal: 50 }, twitch);
    render(<FollowerGaugeOverlayPage />);

    expect(await screen.findByTestId('InkTankGauge')).toHaveTextContent('10 / 50');
  });

  it('shows the Twitch follower goal even when the settings cannot be fetched', async () => {
    mockApis(getDefaultSidePanelSettings(), { ...twitch, goal: { current: 12, target: 30 } }, ['/api/side-panel']);
    render(<FollowerGaugeOverlayPage />);

    expect(await screen.findByTestId('InkTankGauge')).toHaveTextContent('12 / 30');
  });

  it('is hidden without any goal', async () => {
    mockApis(getDefaultSidePanelSettings(), twitch);
    render(<FollowerGaugeOverlayPage />);

    await settled();
    expect(screen.queryByTestId('InkTankGauge')).not.toBeInTheDocument();
  });

  it('is hidden while the Twitch script is not running', async () => {
    mockApis({ ...getDefaultSidePanelSettings(), followerGoal: 50 });
    render(<FollowerGaugeOverlayPage />);

    await settled();
    expect(screen.queryByTestId('InkTankGauge')).not.toBeInTheDocument();
  });
});

describe('VerticalFollowerGaugeOverlayPage', () => {
  it('fits the column next to the vertical side panel', async () => {
    mockApis({ ...getDefaultSidePanelSettings(), followerGoal: 50 }, twitch);
    const { container } = render(<VerticalFollowerGaugeOverlayPage />);

    expect(container.firstChild).toHaveStyle({ width: '260px', height: '440px' });
    expect(await screen.findByTestId('InkTankGauge')).toHaveTextContent('10 / 50');
  });
});

describe('TikTokFollowerGaugeOverlayPage', () => {
  // Twitch の数・目標が混ざらないことも確かめる
  const settings = { ...getDefaultSidePanelSettings(), followerGoal: 50 };
  const twitchWithGoal = { ...twitch, goal: { current: 12, target: 30 } };

  it('counts up to the next hundred when no goal is set', async () => {
    mockApis(settings, twitchWithGoal, [], tiktok);
    const { container } = render(<TikTokFollowerGaugeOverlayPage />);

    expect(container.firstChild).toHaveStyle({ width: '260px', height: '440px' });
    const gauge = await screen.findByTestId('InkTankGauge');
    expect(gauge).toHaveTextContent('193 / 200');
    expect(gauge).toHaveAttribute('data-variant', 'tiktok');
  });

  it('uses the manual TikTok goal', async () => {
    mockApis({ ...settings, tiktokFollowerGoal: 1000 }, twitchWithGoal, [], tiktok);
    render(<TikTokFollowerGaugeOverlayPage />);

    expect(await screen.findByTestId('InkTankGauge')).toHaveTextContent('193 / 1000');
  });

  it('is hidden while the TikTok script is not running', async () => {
    mockApis({ ...settings, tiktokFollowerGoal: 1000 }, twitchWithGoal);
    render(<TikTokFollowerGaugeOverlayPage />);

    await settled();
    expect(screen.queryByTestId('InkTankGauge')).not.toBeInTheDocument();
  });

  it('waits for the settings so that the automatic goal does not flash before the manual one', async () => {
    mockApis(settings, twitchWithGoal, ['/api/side-panel'], tiktok);
    render(<TikTokFollowerGaugeOverlayPage />);

    await settled();
    expect(screen.queryByTestId('InkTankGauge')).not.toBeInTheDocument();
  });
});
