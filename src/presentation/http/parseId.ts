/** URL のパラメーターの id（1 以上の整数）。不正なら null */
export const parseId = (value: string | null): number | null => {
    if (value === null || !/^[1-9]\d*$/.test(value)) return null;
    return Number(value);
};
