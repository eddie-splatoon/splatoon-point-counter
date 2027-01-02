/** プロセスの中で共有する状態の置き場所（再起動で消えてよいもの） */
export interface StateRef<T> {
    get(): T;
    set(value: T): void;
}
