/** 時刻（例: 18:05） */
export const formatTime = (at: number) => new Date(at).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});

/** 日付と時刻（例: 12/31 18:05） */
export const formatDateTime = (at: number) => new Date(at).toLocaleString('ja-JP', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'});
