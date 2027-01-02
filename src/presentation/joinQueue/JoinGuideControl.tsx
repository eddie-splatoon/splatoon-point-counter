import {Box, Button, TextField, Typography} from '@mui/material';
import React, {useState} from 'react';

import {JoinQueuePanelView} from '@/application/joinQueue/dto';

import {JoinQueueState} from './useJoinQueue';

/**
 * 合流のしかたの説明（/join-guide-overlay。縦型配信の画面に被せる）を出す・消すボタンと、説明に出す部屋のパスワード。
 * 説明は JOIN_GUIDE_DURATION_MS で自動で消える
 */
const JoinGuideControl: React.FC<{queue: JoinQueuePanelView; send: JoinQueueState['send']}> = ({queue, send}) => {
    const [password, setPassword] = useState('');
    const showing = queue.guideRemainingMs !== null;

    const handlePassword = async () => {
        if (await send({action: 'password', password}, 'パスワードは 1〜8 桁の数字で入れてください。')) setPassword('');
    };

    return (
        <Box sx={{mt: 2.5, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5}}>
            <Button
                variant={showing ? 'contained' : 'outlined'}
                size="small"
                onClick={() => send({action: 'guide', show: !showing}, '合流のしかたを出せませんでした。')}
            >
                {showing ? `合流のしかたを消す（あと ${Math.ceil((queue.guideRemainingMs ?? 0) / 1000)} 秒）` : '合流のしかたを出す'}
            </Button>
            <Typography variant="body2" sx={{color: 'text.secondary'}}>パスワード <strong>{queue.password}</strong></Typography>
            <Box component="form" onSubmit={(e) => { e.preventDefault(); void handlePassword(); }} sx={{display: 'flex', gap: 1}}>
                <TextField
                    size="small"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="新しいパスワード"
                    slotProps={{htmlInput: {'aria-label': '部屋のパスワード', inputMode: 'numeric', maxLength: 8}}}
                    sx={{width: 150}}
                />
                <Button type="submit" size="small" disabled={password.trim() === ''}>変える</Button>
            </Box>
        </Box>
    );
};

export default JoinGuideControl;
