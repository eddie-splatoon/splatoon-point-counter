// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

import {
  GIFT_SPEECH_REPEAT_MS,
  JOIN_SPEECH_REPEAT_MS,
  LikeMilestones,
  SpeechThrottle,
  TIKTOK_ANCHOR_ID,
  WarnOnce,
  deleteRequests,
  followersOnConnect,
  followersOnFollow,
  giftEffect,
  giftThanks,
  joinSpeechText,
  publishEffect,
  publishFollowers,
  sendTikTokFortune,
  sendTikTokJoin,
  sendTikTokStamp,
  speakTikTokChat,
  toSpeechChatEvent,
} from './tiktok_live';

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
      message_id: '',
    });
  });

  it('メッセージ ID に tiktok: を付ける（数でも）', () => {
    expect(toSpeechChatEvent(viewerChat({ common: { msgId: '7450000000000000001' } }))?.message_id).toBe('tiktok:7450000000000000001');
    expect(toSpeechChatEvent(viewerChat({ common: { msgId: 42 } }))?.message_id).toBe('tiktok:42');
  });

  it('配信者自身は TIKTOK_ANCHOR_ID にする', () => {
    const event = toSpeechChatEvent(viewerChat({ userIdentity: { isAnchor: true } }));
    expect(event?.chatter_user_id).toBe(TIKTOK_ANCHOR_ID);
  });

  it('ID が無い・形が違うものは null', () => {
    expect(toSpeechChatEvent(viewerChat({ user: { nickname: 'x' } }))).toBeNull();
    // protobuf の既定値（ID が無い）。別の人どうしが同じ人とみなされないように
    expect(toSpeechChatEvent(viewerChat({ user: { id: '0', nickname: 'x' } }))).toBeNull();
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

describe('sendTikTokStamp', () => {
  const stampUrl = 'http://localhost:3000/api/screen-stamp';
  const respond = (body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));

  it('言葉だけのコメントを tiktok: 付きの ID で送り、ログに ID・本文を出さない', async () => {
    const fetchFn = respond({ result: 'shown', stampId: 'nice' });
    const log = vi.fn();
    const outcome = await sendTikTokStamp(viewerChat({ content: 'ナイス！' }), stampUrl, newContext(), fetchFn, log);
    expect(outcome).toEqual({ result: 'shown', stampId: 'nice' });
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({
      action: 'chat',
      userId: 'tiktok:7012345678901234567',
      text: 'ナイス!',
      emotes: [],
    });
    expect(log).toHaveBeenCalledWith('画面スタンプ: nice → shown');
    expect(log.mock.calls.flat().join('\n')).not.toMatch(/7012345678901234567|イカ太郎|ナイス/);
  });

  it('配信者のコメントも送る', async () => {
    const fetchFn = respond({ result: 'shown', stampId: 'nice' });
    await sendTikTokStamp(viewerChat({ content: 'ナイス', userIdentity: { isAnchor: true } }), stampUrl, newContext(), fetchFn, vi.fn());
    expect(JSON.parse(fetchFn.mock.calls[0][1].body).userId).toBe(TIKTOK_ANCHOR_ID);
  });

  it('長いコメントは送らない', async () => {
    const fetchFn = respond({ result: 'none', stampId: null });
    const outcome = await sendTikTokStamp(viewerChat({ content: 'あ'.repeat(21) }), stampUrl, newContext(), fetchFn, vi.fn());
    expect(outcome).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('アプリの判定の結果（間隔の制限・該当なし）を返す', async () => {
    const throttled = await sendTikTokStamp(viewerChat({ content: 'ナイス' }), stampUrl, newContext(), respond({ result: 'throttled', stampId: 'nice' }), vi.fn());
    expect(throttled).toEqual({ result: 'throttled', stampId: 'nice' });
    const none = await sendTikTokStamp(viewerChat({ content: 'こんにちは' }), stampUrl, newContext(), respond({ result: 'none', stampId: null }), vi.fn());
    expect(none).toEqual({ result: 'none', stampId: null });
  });
});

describe('sendTikTokFortune', () => {
  const fortuneUrl = 'http://localhost:3000/api/salmon-fortune';

  it('「おみくじ」のコメントで、tiktok: 付きの ID で引く。ログには何も出さない', async () => {
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: 'queued', fortune: 'kichi' }), { status: 200 }));
    expect(await sendTikTokFortune(viewerChat({ content: 'おみくじ' }), fortuneUrl, newContext(), fetchFn)).toEqual({ result: 'queued', fortune: 'kichi' });
    expect(fetchFn.mock.calls[0][0]).toBe(fortuneUrl);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ action: 'draw', userId: 'tiktok:7012345678901234567', userName: 'イカ太郎' });
    expect(consoleLog).not.toHaveBeenCalled();
    consoleLog.mockRestore();
  });

  it('ほかのコメント・ID の無いコメントでは引かない', async () => {
    const fetchFn = vi.fn();
    expect(await sendTikTokFortune(viewerChat({ content: 'おみくじって何？' }), fortuneUrl, newContext(), fetchFn)).toBeNull();
    expect(await sendTikTokFortune(viewerChat({ content: 'おみくじ', user: { id: '0' } }), fortuneUrl, newContext(), fetchFn)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('giftEffect', () => {
  const gift = (name: string, diamondCount: number, extra: Record<string, unknown> = {}) => ({
    gift: { name, diamondCount, combo: false, type: 4 },
    repeatCount: 1,
    repeatEnd: 0,
    ...extra,
  });

  it('ハートを含むギフトは LOVE', () => {
    expect(giftEffect(gift('Heart Me', 1))?.effect).toBe('LOVE');
    expect(giftEffect(gift('ハートミー', 1))?.effect).toBe('LOVE');
  });

  it('ダイヤの合計が 100 以上なら FIREWORKS、それ未満は SHOOTING_STAR', () => {
    expect(giftEffect(gift('人気UP', 1))).toEqual({ effect: 'SHOOTING_STAR', name: '人気UP', count: 1, diamonds: 1 });
    expect(giftEffect(gift('Galaxy', 1000))?.effect).toBe('FIREWORKS');
    expect(giftEffect(gift('Rose', 1, { repeatCount: 100, repeatEnd: 1, gift: { name: 'Rose', diamondCount: 1, combo: true, type: 1 } }))).toEqual({
      effect: 'FIREWORKS',
      name: 'Rose',
      count: 100,
      diamonds: 100,
    });
  });

  it('ハートを含んでもダイヤの合計が 100 以上なら FIREWORKS', () => {
    expect(giftEffect(gift('Hand Heart', 100))?.effect).toBe('FIREWORKS');
    expect(giftEffect(gift('Heart Me', 1, { repeatCount: 100 }))?.effect).toBe('FIREWORKS');
  });

  it('type 1 の連続で送れるギフトは送り終わりのときだけ', () => {
    const gg = (repeatEnd: number) => ({ gift: { name: 'GG', diamondCount: 1, combo: true, type: 1 }, repeatCount: 3, repeatEnd });
    expect(giftEffect(gg(0))).toBeNull();
    expect(giftEffect(gg(1))?.count).toBe(3);
  });

  it('combo でも type 1 でなければ送り終わりを待たずにすぐ出す（Hand Heart は送り終わりが届かない）', () => {
    // 2026-12-22 の配信で届いた形。送り終わりを待っていたので、エフェクトが出なかった
    const handHeart = { gift: { name: 'Hand Heart', diamondCount: 100, combo: true, type: 2 }, repeatCount: 1, repeatEnd: 0 };
    expect(giftEffect(handHeart)).toEqual({ effect: 'FIREWORKS', name: 'Hand Heart', count: 1, diamonds: 100 });
  });

  it('type が無いときは combo で連続のギフトか判定する', () => {
    const rose = (repeatEnd: number) => ({ gift: { name: 'Rose', diamondCount: 1, combo: true }, repeatCount: 3, repeatEnd });
    expect(giftEffect(rose(0))).toBeNull();
    expect(giftEffect(rose(1))?.count).toBe(3);
  });

  it('形が違うものは null', () => {
    expect(giftEffect(null)).toBeNull();
  });
});

describe('giftThanks', () => {
  const giftEvent = (user: Record<string, unknown> = { id: '7012345678901234567', nickname: 'イカ太郎', displayId: 'ika_taro' }) => ({
    gift: { name: 'Heart Me', diamondCount: 1, combo: false, type: 4 },
    repeatCount: 1,
    repeatEnd: 0,
    user,
  });
  const effect = (name: string, count = 1) => ({ effect: 'LOVE' as const, name, count, diamonds: count });

  it('名前とギフトの読みでお礼を言う', () => {
    expect(giftThanks(giftEvent(), effect('Heart Me'), newContext())).toEqual({
      text: 'イカ太郎さん、ハートミーありがとう！',
      userId: 'tiktok:7012345678901234567',
      known: true,
    });
    expect(giftThanks(giftEvent(), effect('GG'), newContext())?.text).toBe('イカ太郎さん、ジージーありがとう！');
    expect(giftThanks(giftEvent(), effect('nice to meet u'), newContext())?.text).toBe('イカ太郎さん、ナイストゥーミーチューありがとう！');
  });

  it('読みが無いギフトは「ギフト」と読む', () => {
    expect(giftThanks(giftEvent(), effect('Galaxy'), newContext())).toMatchObject({ text: 'イカ太郎さん、ギフトありがとう！', known: false });
  });

  it('2 個以上なら個数を添える', () => {
    expect(giftThanks(giftEvent(), effect('Rose', 5), newContext())?.text).toBe('イカ太郎さん、バラ5個ありがとう！');
  });

  it('表示名が整えると空なら @ID で呼び、それも空なら名前なし', () => {
    expect(giftThanks(giftEvent({ id: '1', nickname: '\u200B', displayId: 'ika_taro' }), effect('GG'), newContext())?.text).toBe(
      'ika_taroさん、ジージーありがとう！',
    );
    expect(giftThanks(giftEvent({ id: '1', nickname: '', displayId: '' }), effect('GG'), newContext())?.text).toBe('ジージーありがとう！');
  });

  it('ID が無ければ名前で抑える', () => {
    expect(giftThanks(giftEvent({ id: '0', nickname: 'イカ太郎', displayId: 'ika_taro' }), effect('GG'), newContext())?.userId).toBe('イカ太郎');
  });

  it('読み上げないアカウントからのギフトは null', () => {
    // 読み上げないアカウントの一覧は小文字（parseIgnoredLogins）。@ID は大文字でも当てる
    expect(giftThanks(giftEvent({ id: '1', nickname: 'ボット', displayId: 'IKA_BOT' }), effect('GG'), newContext(['ika_bot']))).toBeNull();
    expect(giftThanks(null, effect('GG'), newContext())).toBeNull();
  });
});

describe('publishEffect', () => {
  it('PATCH /api/stream-data {event} を送る', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    await publishEffect('http://localhost:3000/api/stream-data', 'LOVE', fetchFn);
    expect(fetchFn.mock.calls[0][1]).toMatchObject({ method: 'PATCH', body: '{"event":"LOVE"}' });
  });

  it('失敗したら投げる', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('{}', { status: 400 }));
    await expect(publishEffect('http://x/api/stream-data', 'LOVE', fetchFn)).rejects.toThrow('400');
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

describe('LikeMilestones', () => {
  it('既定では 30 いいねごとに節目を返す', () => {
    const likes = new LikeMilestones();
    expect(likes.receive({ count: 15, total: 15 })).toBeNull();
    expect(likes.receive({ count: 15, total: 30 })).toBe(30);
    expect(likes.receive({ count: 15, total: 45 })).toBeNull();
    expect(likes.receive({ count: 15, total: 60 })).toBe(60);
  });

  it('合計が 100 の倍数を超えたときだけ節目を返す', () => {
    const likes = new LikeMilestones(100);
    expect(likes.receive({ count: 15, total: 15 })).toBeNull();
    expect(likes.receive({ count: 15, total: 90 })).toBeNull();
    expect(likes.receive({ count: 15, total: 105 })).toBe(100);
    expect(likes.receive({ count: 15, total: 120 })).toBeNull();
    expect(likes.receive({ count: 15, total: 200 })).toBe(200);
  });

  it('一度に 2 つ超えても 1 回（大きいほう）', () => {
    const likes = new LikeMilestones(100);
    likes.receive({ count: 1, total: 50 });
    expect(likes.receive({ count: 15, total: 260 })).toBe(200);
  });

  it('途中から起動しても、それまでの合計では出さない', () => {
    const likes = new LikeMilestones(100);
    expect(likes.receive({ count: 15, total: 350 })).toBeNull();
    expect(likes.receive({ count: 15, total: 395 })).toBeNull();
    expect(likes.receive({ count: 15, total: 410 })).toBe(400);
  });

  it('最初のイベントで節目をまたいだら出す', () => {
    expect(new LikeMilestones(100).receive({ count: 15, total: 105 })).toBe(100);
  });

  it('合計が無ければ件数を足して数える（likeCount / totalLikeCount の名前も読む）', () => {
    const likes = new LikeMilestones(100);
    expect(likes.receive({ likeCount: 60 })).toBeNull();
    expect(likes.receive({ likeCount: 50 })).toBe(100);
    expect(new LikeMilestones(100).receive({ likeCount: 15, totalLikeCount: '110' })).toBe(100);
  });

  it('合計が減ったら数え直す', () => {
    const likes = new LikeMilestones(100);
    likes.receive({ count: 15, total: 590 });
    expect(likes.receive({ count: 15, total: 15 })).toBeNull();
    expect(likes.receive({ count: 15, total: 100 })).toBe(100);
  });

  it('形が違うものは無視する', () => {
    const likes = new LikeMilestones(100);
    expect(likes.receive(null)).toBeNull();
    expect(likes.receive('like')).toBeNull();
  });
});

describe('sendTikTokJoin', () => {
  const respond = (body: unknown, status = 200) =>
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

  it('!参加 を tiktok: 付きの ID とメッセージ ID で送り、結果と番号を返す', async () => {
    const fetchFn = respond({ result: 'joined', position: 2, reply: 'x' });
    const outcome = await sendTikTokJoin(viewerChat({ content: '！参加 でんせつ820', common: { msgId: '99' } }), '/api/join-queue', newContext(), fetchFn);
    expect(outcome).toEqual({ kind: 'join', result: 'joined', position: 2, userId: 'tiktok:7012345678901234567', name: 'イカ太郎' });
    const body = JSON.parse(String(fetchFn.mock.calls[0][1]?.body));
    expect(body).toEqual({
      action: 'join',
      userId: 'tiktok:7012345678901234567',
      userName: 'イカ太郎',
      messageId: 'tiktok:99',
      args: 'でんせつ820',
      attached: false,
    });
  });

  it('!取消 は cancel を送る', async () => {
    const fetchFn = respond({ result: 'cancelled', position: null, reply: 'x' });
    const outcome = await sendTikTokJoin(viewerChat({ content: '!取消' }), '/api/join-queue', newContext(), fetchFn);
    expect(outcome?.kind).toBe('cancel');
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({ action: 'cancel', userId: 'tiktok:7012345678901234567' });
  });

  it('メッセージ ID が無ければ削除と照合できない ID で送る', async () => {
    const fetchFn = respond({ result: 'joined', position: 1 });
    await sendTikTokJoin(viewerChat({ content: '!参加' }), '/api/join-queue', newContext(), fetchFn, () => 1000);
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body)).messageId).toBe('tiktok:7012345678901234567:1000');
  });

  it('コマンドでないコメント・配信者自身・読み上げないアカウントは送らない', async () => {
    const fetchFn = respond({});
    expect(await sendTikTokJoin(viewerChat(), '/api/join-queue', newContext(), fetchFn)).toBeNull();
    expect(await sendTikTokJoin(viewerChat({ content: '!参加', userIdentity: { isAnchor: true } }), '/api/join-queue', newContext(), fetchFn)).toBeNull();
    expect(await sendTikTokJoin(viewerChat({ content: '!参加' }), '/api/join-queue', newContext(['ika_taro']), fetchFn)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('送れなければ例外', async () => {
    await expect(sendTikTokJoin(viewerChat({ content: '!参加' }), '/api/join-queue', newContext(), respond({}, 500))).rejects.toThrow('500');
  });
});

describe('joinSpeechText', () => {
  const outcome = (result: string, position: number | null = null, name = 'イカ太郎') => ({ kind: 'join' as const, result, position, userId: 'tiktok:1', name });

  it('受付・書き直し・取消・満員を読み上げる', () => {
    expect(joinSpeechText(outcome('joined', 3))).toBe('イカ太郎さん、受付しました。3番目です。');
    expect(joinSpeechText(outcome('updated', 1))).toBe('イカ太郎さん、受付しました。1番目です。');
    expect(joinSpeechText(outcome('cancelled'))).toBe('イカ太郎さん、受付を取り消しました。');
    expect(joinSpeechText(outcome('full'))).toBe('イカ太郎さん、ごめんなさい。受付がいっぱいです。');
  });

  it('受付していない・無視・列にいないときは読まない', () => {
    for (const result of ['closed', 'ignored', 'notFound', 'unknown']) expect(joinSpeechText(outcome(result))).toBeNull();
  });

  it('名前は挨拶と同じく整え、空なら名前を付けない', () => {
    expect(joinSpeechText(outcome('joined', 1, 'ーーーーーー'))).toBe('ーーさん、受付しました。1番目です。');
    expect(joinSpeechText(outcome('joined', 1, '\u200b'))).toBe('受付しました。1番目です。');
  });
});

describe('SpeechThrottle', () => {
  it('同じ人の同じ知らせは間をあけるまで読まない。送れなければ戻す', () => {
    let now = 0;
    const throttle = new SpeechThrottle(JOIN_SPEECH_REPEAT_MS, () => now);
    expect(throttle.tryAcquire('a', '受付しました')).not.toBeNull();
    expect(throttle.tryAcquire('a', '受付しました')).toBeNull();
    expect(throttle.tryAcquire('b', '受付しました')).not.toBeNull();
    expect(throttle.tryAcquire('a', '取り消しました')).not.toBeNull();
    now = JOIN_SPEECH_REPEAT_MS;
    const release = throttle.tryAcquire('a', '受付しました');
    expect(release).not.toBeNull();
    release?.();
    expect(throttle.tryAcquire('a', '受付しました')).not.toBeNull();
  });

  it('抑える時間は引数で決める', () => {
    let now = 0;
    const throttle = new SpeechThrottle(GIFT_SPEECH_REPEAT_MS, () => now);
    expect(throttle.tryAcquire('a', 'ジージーありがとう！')).not.toBeNull();
    now = GIFT_SPEECH_REPEAT_MS - 1;
    expect(throttle.tryAcquire('a', 'ジージーありがとう！')).toBeNull();
    now = GIFT_SPEECH_REPEAT_MS;
    expect(throttle.tryAcquire('a', 'ジージーありがとう！')).not.toBeNull();
  });
});

describe('deleteRequests', () => {
  it('削除されたコメントとユーザーを tiktok: 付きで外す依頼にする', () => {
    expect(deleteRequests({ deleteMsgIds: ['11', 12], deleteUserIds: ['7'] })).toEqual([
      { action: 'removeMessage', messageId: 'tiktok:11' },
      { action: 'removeMessage', messageId: 'tiktok:12' },
      { action: 'removeUser', userId: 'tiktok:7' },
    ]);
  });

  it('空・形が違うものは何もしない', () => {
    expect(deleteRequests({ deleteMsgIds: [], deleteUserIds: [''] })).toEqual([]);
    expect(deleteRequests(null)).toEqual([]);
  });
});

describe('フォロワーゲージの数', () => {
  const NOW = 1_800_000_000_000;
  const roomInfo = (count: unknown) => ({ data: { owner: { follow_info: { follower_count: count } } } });

  it('つながったときの部屋の情報の数にする。フォローの時刻は変えない', () => {
    expect(followersOnConnect({ followerTotal: null, lastFollowAt: null }, roomInfo(193))).toEqual({ followerTotal: 193, lastFollowAt: null });
    // つなぎ直したときは、減っていてもその数にする
    expect(followersOnConnect({ followerTotal: 195, lastFollowAt: NOW }, roomInfo(194))).toEqual({ followerTotal: 194, lastFollowAt: NOW });
  });

  it('部屋の情報から取れなければ前の値のまま', () => {
    expect(followersOnConnect({ followerTotal: 195, lastFollowAt: NOW }, null)).toEqual({ followerTotal: 195, lastFollowAt: NOW });
    expect(followersOnConnect({ followerTotal: null, lastFollowAt: null }, {})).toEqual({ followerTotal: null, lastFollowAt: null });
  });

  it('フォローで届いた総数にする（足し算はしない。文字列でも読む）', () => {
    expect(followersOnFollow({ followerTotal: 146, lastFollowAt: null }, { followCount: 148 }, NOW)).toEqual({ followerTotal: 148, lastFollowAt: NOW });
    expect(followersOnFollow({ followerTotal: null, lastFollowAt: null }, { followCount: '148' }, NOW)).toEqual({ followerTotal: 148, lastFollowAt: NOW });
  });

  it.each([[{}], [{ followCount: 0 }], [{ followCount: '0' }], [null]])('総数が届かなければ前の値に 1 を足す（%j）', (data) => {
    expect(followersOnFollow({ followerTotal: 193, lastFollowAt: null }, data, NOW)).toEqual({ followerTotal: 194, lastFollowAt: NOW });
    expect(followersOnFollow({ followerTotal: null, lastFollowAt: null }, data, NOW)).toEqual({ followerTotal: null, lastFollowAt: NOW });
  });

  it('アプリに数と時刻だけを送る', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 200 }));
    const url = 'http://localhost:3000/api/tiktok';
    expect(await publishFollowers(url, { followerTotal: 193, lastFollowAt: NOW }, fetchFn as unknown as typeof fetch)).toBe(true);
    const [calledUrl, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe(url);
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(JSON.parse(init.body as string)).toEqual({ followerTotal: 193, lastFollowAt: NOW });
  });

  it('数がまだ分からなければ送らず、送れなければエラーにする', async () => {
    const fetchFn = vi.fn(async () => new Response('', { status: 500 }));
    const url = 'http://localhost:3000/api/tiktok';
    expect(await publishFollowers(url, { followerTotal: null, lastFollowAt: NOW }, fetchFn as unknown as typeof fetch)).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    await expect(publishFollowers(url, { followerTotal: 193, lastFollowAt: null }, fetchFn as unknown as typeof fetch)).rejects.toThrow('500');
  });
});
