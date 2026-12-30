/** プロセスの中で共有する状態の置き場所（再起動で消えてよいもの） */
export interface StateRef<T> {
    get(): T;
    set(value: T): void;
}

/** 設定など、1 つの値を丸ごと保存する場所。未保存・壊れているときの値は、保存先を組み立てるときに渡す読み方（domain の parseStored…）が決める */
export interface SettingsStore<T> {
    load(): T;
    save(value: T): void;
}
