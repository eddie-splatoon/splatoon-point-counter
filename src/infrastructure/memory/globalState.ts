import {StateRef} from '@/application/shared/ports';

/** clear はテスト用（次の get で最初の値から作り直す） */
export interface GlobalStateRef<T> extends StateRef<T> {
    clear(): void;
}

/**
 * globalThis に置くメモリの状態。Next.js ではルートごとにモジュールが別に読み込まれるので、
 * モジュールの変数では共有できない。最初の値は、最初に get したときに作る（ID を起動時刻から振るものがあるため）
 */
export function globalState<T>(key: string, initial: () => T): GlobalStateRef<T> {
    const store = globalThis as unknown as Record<string, T | undefined>;
    return {
        get: () => (store[key] ??= initial()),
        set: (value) => {
            store[key] = value;
        },
        clear: () => {
            delete store[key];
        },
    };
}
