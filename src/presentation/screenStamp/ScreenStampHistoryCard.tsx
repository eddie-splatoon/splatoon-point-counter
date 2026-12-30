'use client';

import QueryStatsRoundedIcon from '@mui/icons-material/QueryStatsRounded';
import {Alert, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography} from '@mui/material';
import React, {useEffect, useState} from 'react';

import {SCREEN_STAMP_STATS_DAYS, ScreenStampWindowStats} from '@/domain/screenStamp/screenStamp';
import {getApi} from '@/presentation/api/client';
import SectionTitle from '@/presentation/controlPanel/SectionTitle';
import {formatDateTime, formatTime} from '@/presentation/shared/dateTime';

/** 振り返りの画面の「画面スタンプ」。配信ごとに、スタンプごとの表示回数と出した人の数（名前は残していない） */
const ScreenStampHistoryCard: React.FC = () => {
    const [windows, setWindows] = useState<ScreenStampWindowStats[] | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        getApi('/api/screen-stamp?view=stats').then(
            (stats) => setWindows(stats.windows),
            () => setError('画面スタンプの集計を読み込めませんでした。'),
        );
    }, []);

    return (
        <Paper sx={{mb: 4, p: 4}}>
            <SectionTitle icon={QueryStatsRoundedIcon}>画面スタンプ（{SCREEN_STAMP_STATS_DAYS} 日）</SectionTitle>
            {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
            <Typography variant="body2" sx={{mb: 1, color: 'text.secondary'}}>
                配信ごとに、出した回数と出した人の数だけを残します（誰が出したかは残しません）。配信の終了で区切ります。
            </Typography>
            {windows && (windows.length === 0 ? (
                <Typography variant="body2" sx={{color: 'text.secondary'}}>まだありません。</Typography>
            ) : (
                <Table size="small" aria-label="画面スタンプの集計">
                    <TableHead>
                        <TableRow>
                            <TableCell>配信</TableCell>
                            <TableCell>スタンプ</TableCell>
                            <TableCell align="right">回数</TableCell>
                            <TableCell align="right">人数</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {windows.flatMap((w) => [...w.stamps].sort((a, b) => b.shown - a.shown).map((s, i) => (
                            <TableRow key={`${w.startedAt}-${s.id}`}>
                                <TableCell>{i === 0 && `${formatDateTime(w.startedAt)}〜${w.endedAt === null ? '配信中' : formatTime(w.endedAt)}`}</TableCell>
                                <TableCell>{s.label}</TableCell>
                                <TableCell align="right">{s.shown}</TableCell>
                                <TableCell align="right">{s.users}</TableCell>
                            </TableRow>
                        )))}
                    </TableBody>
                </Table>
            ))}
        </Paper>
    );
};

export default ScreenStampHistoryCard;
