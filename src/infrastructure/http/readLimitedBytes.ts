/** 外部の API の応答の本文を読む。全体をメモリに載せる前に、バイト数が上限を超えた時点で読むのをやめる。name はエラーに出す名前 */
export async function readLimitedBytes(res: Response, maxBytes: number, name: string): Promise<Uint8Array> {
    const tooLarge = () => new Error(`${name} returned too large a response`);
    if (Number(res.headers.get('content-length')) > maxBytes) throw tooLarge();
    if (!res.body) return new Uint8Array();
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
            await reader.cancel();
            throw tooLarge();
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
}
