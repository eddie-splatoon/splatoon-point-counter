// 字幕。直近の数行だけをインメモリで持つ
import {StateRef} from '@/application/shared/ports';
import {MAX_CAPTION_LENGTH, MAX_CAPTION_LINES} from '@/domain/stream/caption';

import {CaptionData} from './dto';

export const createCaptionData = (): CaptionData => ({lines: [], revision: 0});

export function createCaptionService({captions}: {captions: StateRef<CaptionData>}) {
    /** 字幕を 1 行足す（古い行から捨てる） */
    function add(text: string, now = Date.now()): CaptionData {
        const {lines, revision} = captions.get();
        const id = revision + 1;
        captions.set({
            lines: [...lines, {id, text: text.trim().slice(0, MAX_CAPTION_LENGTH), timestamp: now}].slice(-MAX_CAPTION_LINES),
            revision: id,
        });
        return captions.get();
    }

    function clear(): CaptionData {
        captions.set({lines: [], revision: captions.get().revision + 1});
        return captions.get();
    }

    return {getData: captions.get, add, clear};
}
