// シャケみくじの効果音。音声ファイルは使わず、Web Audio API で合成する（クライアント専用）
import {FORTUNE_SHAKE_MS, FortuneId} from '@/domain/fortune/fortune';

interface Note {
    /** 音の高さ（Hz） */
    freq: number;
    /** 結果を見せる瞬間からの時間（秒） */
    at: number;
    duration: number;
    /** 音量（0〜1） */
    gain: number;
    type: OscillatorType;
    /** 鳴り終わりの高さ（下がる・上がる音にするとき） */
    slideTo?: number;
}

const C4 = 261.63, DS4 = 311.13, E4 = 329.63, FS4 = 369.99, G4 = 392, A4 = 440;
const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.51, G6 = 1567.98;

/** 高さの違う同じ長さの音を、step 秒ずつずらして並べる */
const arpeggio = (freqs: number[], step: number, duration: number, gain: number, type: OscillatorType = 'triangle', start = 0): Note[] =>
    freqs.map((freq, i) => ({freq, at: start + i * step, duration, gain, type}));

/** 結果を見せるときの音（運勢ごと）。良いほど明るく長く、悪いほど低く下がる */
export const FORTUNE_NOTES: Record<FortuneId, Note[]> = {
    // ファンファーレ + 和音 + キラキラ
    daikichi: [
        ...arpeggio([G4, C5, E5], 0.12, 0.14, 0.35, 'square'),
        ...[C5, E5, G5, C6].map((freq): Note => ({freq, at: 0.4, duration: 1.4, gain: 0.25, type: 'square'})),
        ...arpeggio([C6, E6, G6, E6, C6, E6, G6], 0.09, 0.3, 0.18, 'sine', 0.6),
    ],
    kichi: arpeggio([C5, E5, G5, C6], 0.11, 0.5, 0.45),
    chukichi: arpeggio([E5, G5, C6], 0.12, 0.45, 0.4),
    shokichi: arpeggio([C5, E5, G5], 0.12, 0.45, 0.4),
    suekichi: arpeggio([G4, C5], 0.18, 0.5, 0.4),
    // とぼけた感じに下がる
    kyo: [...arpeggio([A4, FS4], 0.22, 0.22, 0.35), {freq: DS4, at: 0.44, duration: 0.8, gain: 0.35, type: 'triangle', slideTo: DS4 * 0.8}],
    // 低い「ガーン」+ 下がっていく音
    daikyo: [
        {freq: 65, at: 0, duration: 1.8, gain: 0.8, type: 'sine', slideTo: 45},
        {freq: C4, at: 0, duration: 1.1, gain: 0.2, type: 'sawtooth', slideTo: C4 / 2},
        {freq: FS4, at: 0, duration: 1.1, gain: 0.2, type: 'sawtooth', slideTo: FS4 / 2},
        {freq: E4 / 2, at: 1, duration: 1, gain: 0.25, type: 'triangle', slideTo: E4 / 4},
    ],
};

function playNote(ctx: AudioContext, destination: AudioNode, note: Note, base: number): void {
    const start = base + note.at;
    const end = start + note.duration;
    const oscillator = ctx.createOscillator();
    oscillator.type = note.type;
    oscillator.frequency.setValueAtTime(note.freq, start);
    if (note.slideTo) oscillator.frequency.exponentialRampToValueAtTime(note.slideTo, end);
    const gain = ctx.createGain();
    // 立ち上がりを少しだけ付けて、鳴り始めの「プツッ」を防ぐ
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(note.gain, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain).connect(destination);
    oscillator.start(start);
    oscillator.stop(end);
}

/** 箱の中の棒が当たる音（短いノイズ + 木の音） */
function playRattle(ctx: AudioContext, destination: AudioNode, noise: AudioBuffer, at: number, strength: number): void {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(strength, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
    source.connect(filter).connect(gain).connect(destination);
    source.start(at);
    source.stop(at + 0.08);
    playNote(ctx, destination, {freq: 720, at: 0, duration: 0.05, gain: strength * 0.5, type: 'triangle', slideTo: 420}, at);
}

// 箱を振るリズム（秒）。オーバーレイの箱の動き（1 往復 0.4 秒）に合わせ、行きと帰りで鳴らす
const RATTLE_INTERVAL = 0.2;
// 振り終わって棒が飛び出してから、結果を見せるまで（秒。オーバーレイの棒の動きと同じ）
const STICK_LEAD = 0.4;

/** 1 回分の効果音（箱を振る音 → 札が出る音 → 運勢ごとの音）を予約する。startTime は AudioContext の時計（秒） */
export function playFortuneSound(ctx: AudioContext, fortune: FortuneId, volume: number, startTime: number): void {
    const master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);

    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.1), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    const reveal = startTime + FORTUNE_SHAKE_MS / 1000;
    for (let i = 0; startTime + 0.2 + i * RATTLE_INTERVAL < reveal - STICK_LEAD - 0.01; i++) {
        const at = startTime + 0.2 + i * RATTLE_INTERVAL;
        playRattle(ctx, master, noise, at, i % 2 === 0 ? 0.9 : 0.6);
        playRattle(ctx, master, noise, at + 0.06, 0.35);
    }
    // 棒が飛び出す「ポン」。この後は音を止めて、結果の前に間を作る
    playNote(ctx, master, {freq: 300, at: -STICK_LEAD, duration: 0.14, gain: 0.6, type: 'sine', slideTo: 900}, reveal);
    for (const note of FORTUNE_NOTES[fortune]) playNote(ctx, master, note, reveal);
}
