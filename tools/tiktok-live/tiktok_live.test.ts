// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

import { TIKTOK_ANCHOR_ID, WarnOnce, speakTikTokChat, toSpeechChatEvent } from './tiktok_live';

import type { ChatSpeechContext } from '../twitch-eventsub/twitch_eventsub.ts';

const viewerChat = (overrides: Record<string, unknown> = {}) => ({
  user: { id: '7012345678901234567', nickname: 'イカ太郎', displayId: 'ika_taro' },
  content: 'こんにちは',
  userIdentity: { isAnchor: false },
  ...overrides,
});

const newContext = (ignored: string[] = []): ChatSpeechContext => ({
  broadcasterId: TIKTOK_ANCHOR_ID,
  greeted: new Set(),
  ignoredLogins: new Set(ignored),
});

describe('toSpeechChatEvent', () => {
  it('視聴者の ID に tiktok: を付ける', () => {
    expect(toSpeechChatEvent(viewerChat())).toEqual({
      chatter_user_id: 'tiktok:7012345678901234567',
      chatter_user_login: 'ika_taro',
      chatter_user_name: 'イカ太郎',
      message: { text: 'こんにちは' },
    });
  });

  it('配信者自身は TIKTOK_ANCHOR_ID にする', () => {
    const event = toSpeechChatEvent(viewerChat({ userIdentity: { isAnchor: true } }));
    expect(event?.chatter_user_id).toBe(TIKTOK_ANCHOR_ID);
  });

  it('ID が無い・形が違うものは null', () => {
    expect(toSpeechChatEvent(viewerChat({ user: { nickname: 'x' } }))).toBeNull();
    expect(toSpeechChatEvent(null)).toBeNull();
    expect(toSpeechChatEvent('chat')).toBeNull();
  });
});

describe('speakTikTokChat', () => {
  it('視聴者は初めてのコメントだけ挨拶し、本文は読まない', async () => {
    const context = newContext();
    const send = vi.fn().mockResolvedValue(true);
    await speakTikTokChat(viewerChat(), context, send);
    await speakTikTokChat(viewerChat({ content: 'もう一回' }), context, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('イカ太郎さん、いらっしゃい！');
  });

  it('配信者のコメントは本文を読み、コマンド・URL は読まない', async () => {
    const context = newContext();
    const send = vi.fn().mockResolvedValue(true);
    const anchor = (content: string) => viewerChat({ content, userIdentity: { isAnchor: true } });
    await speakTikTokChat(anchor('いくよー'), context, send);
    await speakTikTokChat(anchor('!参加'), context, send);
    await speakTikTokChat(anchor('https://example.com'), context, send);
    expect(send.mock.calls).toEqual([['いくよー']]);
  });

  it('読み上げないアカウント（@ID）は挨拶しない', async () => {
    const send = vi.fn().mockResolvedValue(true);
    await speakTikTokChat(viewerChat(), newContext(['ika_taro']), send);
    expect(send).not.toHaveBeenCalled();
  });

  it('読み上げが無効で送れなかったら、次のコメントで挨拶し直す', async () => {
    const context = newContext();
    const send = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    await speakTikTokChat(viewerChat(), context, send);
    await speakTikTokChat(viewerChat(), context, send);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('名前が記号だけなら @ID で呼ぶ', async () => {
    const send = vi.fn().mockResolvedValue(true);
    await speakTikTokChat(viewerChat({ user: { id: '1', nickname: '​', displayId: 'ika_taro' } }), newContext(), send);
    expect(send).toHaveBeenCalledWith('ika_taroさん、いらっしゃい！');
  });
});

describe('WarnOnce', () => {
  it('同じ警告は ok まで 1 回だけ出す', () => {
    const log = vi.fn();
    const warnings = new WarnOnce(log);
    warnings.warn('speech', 'a');
    warnings.warn('speech', 'a');
    warnings.ok('speech');
    warnings.warn('speech', 'a');
    expect(log).toHaveBeenCalledTimes(2);
  });
});
