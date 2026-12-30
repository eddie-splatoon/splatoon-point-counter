// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';

import { breakService, speechService } from '@/composition/container';
import { resetForTest } from '@/composition/testing';
import { BREAK_REMINDER_COOLDOWN_MS, BREAK_REMINDER_TEXT, BREAK_VOICE_GRACE_MS } from '@/domain/break/break';
import { getDefaultVoiceSettings } from '@/domain/speech/voice';

const { getState, start, end, heardVoice } = breakService;
const START = 1_700_000_000_000;
const afterGrace = START + BREAK_VOICE_GRACE_MS;

beforeEach(() => {
  resetForTest();
  speechService.saveSettings({ ...getDefaultVoiceSettings(), enabled: true, speakerId: 3, speakerName: 'ずんだもん' });
});

const spoken = () => speechService.list(afterGrace).map((item) => item.text);

describe('break state', () => {
  it('starts and ends a break', () => {
    expect(getState(START)).toEqual({ active: false, startedAt: null, voiceHeardAt: null, serverTime: START });
    expect(start(START)).toEqual({ active: true, startedAt: START, voiceHeardAt: null, serverTime: START });
    expect(end(START + 1000)).toEqual({ active: false, startedAt: null, voiceHeardAt: null, serverTime: START + 1000 });
  });

  it('keeps the start time when started again', () => {
    start(START);
    expect(start(START + 5000).startedAt).toBe(START);
  });
});

describe('heardVoice', () => {
  it('does nothing when not on a break', () => {
    expect(heardVoice(true, START).result).toBe('idle');
    expect(heardVoice(false, START).result).toBe('idle');
    expect(spoken()).toEqual([]);
  });

  it('ends the break on a resume phrase, even right after starting', () => {
    start(START);
    const { result, state } = heardVoice(true, START + 1000);
    expect(result).toBe('ended');
    expect(state.active).toBe(false);
  });

  it('ignores speech right after starting the break', () => {
    start(START);
    const { result, state } = heardVoice(false, afterGrace - 1);
    expect(result).toBe('grace');
    expect(state.voiceHeardAt).toBeNull();
    expect(spoken()).toEqual([]);
  });

  it('reminds by speech once per cooldown and records when the voice was heard', () => {
    start(START);
    expect(heardVoice(false, afterGrace).result).toBe('reminded');
    expect(spoken()).toEqual([BREAK_REMINDER_TEXT]);

    const { result, state } = heardVoice(false, afterGrace + 1000);
    expect(result).toBe('noted');
    expect(state.voiceHeardAt).toBe(afterGrace + 1000);
    expect(spoken()).toHaveLength(1);

    expect(heardVoice(false, afterGrace + BREAK_REMINDER_COOLDOWN_MS).result).toBe('reminded');
  });

  it('clears the warning when the break ends', () => {
    start(START);
    heardVoice(false, afterGrace);
    end(afterGrace);
    expect(start(afterGrace + 1000).voiceHeardAt).toBeNull();
  });
});
