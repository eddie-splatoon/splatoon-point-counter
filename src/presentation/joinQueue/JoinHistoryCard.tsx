'use client';

import QueryStatsRoundedIcon from '@mui/icons-material/QueryStatsRounded';
import {Alert, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography} from '@mui/material';
import React from 'react';

import {JOIN_STATS_DAYS} from '@/domain/joinQueue/queue';
import SectionTitle from '@/presentation/controlPanel/SectionTitle';
import {formatDateTime, formatTime} from '@/presentation/shared/dateTime';

import {useJoinQueue} from './useJoinQueue';

/** 振り返りの画面の、これまでの受付（枠ごとの人数だけ。誰が来たかは残さない） */
const JoinHistoryCard: React.FC = () => {
    const {queue, error} = useJoinQueue();
    return (
        <Paper sx={{mb: 4, p: 4}}>
            <SectionTitle icon={QueryStatsRoundedIcon}>これまでの受付（{JOIN_STATS_DAYS} 日）</SectionTitle>
            {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
            <Typography variant="body2" sx={{mb: 1, color: 'text.secondary'}}>
                受付終了（配信の終了でも）のたびに人数だけを残します（誰が来たかは残しません）。
            </Typography>
            {queue && (queue.history.length === 0 ? (
                <Typography variant="body2" sx={{color: 'text.secondary'}}>まだありません。</Typography>
            ) : (
                <Table size="small" aria-label="これまでの受付">
                    <TableHead>
                        <TableRow>
                            <TableCell>受付開始</TableCell>
                            <TableCell align="right">並んだ人</TableCell>
                            <TableCell align="right">呼んだ人</TableCell>
                            <TableCell align="right">2 回以上</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {queue.history.map((w) => (
                            <TableRow key={`${w.openedAt}-${w.closedAt}`}>
                                <TableCell>{formatDateTime(w.openedAt)}〜{formatTime(w.closedAt)}</TableCell>
                                <TableCell align="right">{w.joined}</TableCell>
                                <TableCell align="right">{w.called}</TableCell>
                                <TableCell align="right">{w.repeated}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            ))}
        </Paper>
    );
};

export default JoinHistoryCard;
