import {Typography} from '@mui/material';
import React from 'react';

import {JoinRating, formatJoinRating} from '@/domain/joinQueue/rating';

export const STALE_TEXT = 'シフトが替わる前の評価（古い）';

/** 評価と注記（手元だけに出す） */
export default function RatingText({rating, unreadable, stale = false}: {rating: JoinRating | null; unreadable: boolean; stale?: boolean}) {
    return (
        <>
            <Typography component="span" variant="body2" sx={{color: 'text.secondary'}}>{formatJoinRating(rating)}</Typography>
            {stale && rating && <Typography component="span" variant="caption" sx={{color: 'warning.main'}}>{STALE_TEXT}</Typography>}
            {unreadable && <Typography component="span" variant="caption" sx={{color: 'warning.main'}}>読めなかったので書き方を返しました</Typography>}
            {rating?.note && <Typography component="span" variant="caption" sx={{color: 'text.secondary'}}>{rating.note}</Typography>}
        </>
    );
}
