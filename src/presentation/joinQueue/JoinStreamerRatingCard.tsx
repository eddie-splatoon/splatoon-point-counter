'use client';

import StarRateRoundedIcon from '@mui/icons-material/StarRateRounded';
import {Alert, Box, Button, Chip, TextField, Typography} from '@mui/material';
import React, {useState} from 'react';

import {isStaleRating} from '@/domain/joinQueue/hazard';
import {JOIN_ARGS_MAX_LENGTH, formatJoinRating} from '@/domain/joinQueue/rating';
import LiveCard from '@/presentation/controlPanel/LiveCard';

import {STALE_TEXT} from './RatingText';
import {useJoinQueue} from './useJoinQueue';

/** 準備の画面の「参加型の準備」。配信者の評価（部屋の推定キケン度に使う）。ふだんは取り込んだ記録の値で、「手で入れる」で入力する */
const JoinStreamerRatingCard: React.FC = () => {
    const {queue, error, send} = useJoinQueue();
    const [editing, setEditing] = useState(false);
    const [input, setInput] = useState('');

    const handleSet = async () => {
        if (await send({action: 'streamer', rating: input}, '配信者の評価を読めませんでした（例: でんせつ820）。')) {
            setInput('');
            setEditing(false);
        }
    };

    return (
        <LiveCard icon={StarRateRoundedIcon} title="参加型の準備">
            <Typography variant="caption" sx={{display: 'block', mb: 2.5}}>
                部屋の推定キケン度に使います。ふだんは取り込んだ記録の評価が入ります。
            </Typography>
            {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
            {queue && (
                <Box sx={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2}}>
                    <Typography variant="body2">配信者</Typography>
                    {queue.streamer ? (
                        <>
                            <Typography component="strong" sx={{fontWeight: 700}}>{formatJoinRating(queue.streamer.rating)}</Typography>
                            <Chip size="small" label={queue.streamer.source === 'manual' ? '手入力' : '取り込んだ記録'}/>
                            {isStaleRating(queue.streamer.ratedAt, queue.shiftStart) && (
                                <Typography component="span" variant="caption" sx={{color: 'warning.main'}}>{STALE_TEXT}</Typography>
                            )}
                            {queue.streamer.rating?.note && <Typography component="span" variant="caption">{queue.streamer.rating.note}</Typography>}
                        </>
                    ) : (
                        <Typography variant="body2" sx={{color: 'text.secondary'}}>不明（取り込んだ記録に評価がありません）</Typography>
                    )}
                    <Box sx={{flex: 1}}/>
                    {queue.streamer?.source === 'manual' && (
                        <Button size="small" onClick={() => send({action: 'streamer', rating: null}, '取り込んだ記録に戻せませんでした。')}>取り込んだ記録に戻す</Button>
                    )}
                    {!editing && <Button size="small" variant="outlined" onClick={() => setEditing(true)}>手で入れる</Button>}
                </Box>
            )}
            {editing && (
                <Box sx={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mt: 3}}>
                    <TextField
                        size="small"
                        label="配信者の評価"
                        placeholder="でんせつ820"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing && input.trim() !== '') void handleSet();
                        }}
                        slotProps={{htmlInput: {maxLength: JOIN_ARGS_MAX_LENGTH}}}
                        autoFocus
                    />
                    <Button variant="outlined" onClick={handleSet} disabled={input.trim() === ''}>入れる</Button>
                    <Button onClick={() => setEditing(false)}>やめる</Button>
                    <Typography variant="caption" sx={{flexBasis: '100%'}}>
                        入れた評価は、それより後のバイトを取り込むまで使います（サーバーを再起動すると消えます）。
                    </Typography>
                </Box>
            )}
        </LiveCard>
    );
};

export default JoinStreamerRatingCard;
