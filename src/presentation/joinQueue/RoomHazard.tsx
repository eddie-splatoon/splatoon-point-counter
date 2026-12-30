import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import {Alert, Box, ButtonBase, Typography} from '@mui/material';
import React, {useState} from 'react';

import {JoinQueuePanelView} from '@/application/joinQueue/dto';
import {roundHazard} from '@/domain/joinQueue/hazard';
import {formatHazardWithRating} from '@/domain/joinQueue/messages';
import {tokens} from '@/presentation/theme/controlPanelTheme';

/** 部屋の推定キケン度。1 行の要約で、押すと内訳（計算に入れた人数・おすすめ・低い称号の注意）を開く */
const RoomHazard: React.FC<{queue: JoinQueuePanelView}> = ({queue}) => {
    const [open, setOpen] = useState(false);
    const {room, recommended} = queue;
    return (
        <Box sx={{mt: 2.5, borderRadius: `${tokens.radius.control}px`, border: '1px solid', borderColor: 'divider'}}>
            <ButtonBase
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                sx={{display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', textAlign: 'left', px: 3, py: 2.5, borderRadius: `${tokens.radius.control}px`}}
            >
                <Box>
                    <Typography sx={{fontSize: 12, color: 'text.secondary'}}>部屋の推定キケン度</Typography>
                    <Typography sx={{fontSize: 16, fontWeight: 700}}>
                        {room.estimate === null ? '評価がわかる人がいないので出せません。' : `約 ${formatHazardWithRating(roundHazard(room.estimate, 5))}`}
                    </Typography>
                </Box>
                {open ? <ExpandLessRoundedIcon sx={{color: 'text.secondary'}}/> : <ExpandMoreRoundedIcon sx={{color: 'text.secondary'}}/>}
            </ButtonBase>
            {room.lowerTier > 0 && (
                <Alert severity="warning" sx={{mx: 2, mb: 2}}>
                    配信者より低い称号の人が {room.lowerTier} 人います。通常のバイトに合流すると、評価が上がるのはチームでいちばん低い称号の人だけです。
                </Alert>
            )}
            {open && (
                <Box sx={{px: 3, pb: 2.5}}>
                    {room.estimate !== null && (
                        <Typography variant="body2" sx={{color: 'text.secondary'}}>
                            {[
                                `${room.counted} 人で計算`,
                                room.unknown > 0 ? `不明 ${room.unknown} 人を除く` : null,
                                room.wild > 0 ? `野良 ${room.wild} 人分は含まない` : null,
                                room.stale > 0 ? `古い評価 ${room.stale} 人` : null,
                            ].filter((note) => note !== null).join('・')}
                        </Typography>
                    )}
                    {recommended && (
                        <Box component="ul" aria-label="おすすめのキケン度" sx={{mt: 1, mb: 0, pl: 5}}>
                            <li>練習: {formatHazardWithRating(recommended.practice)}</li>
                            <li>通常: {formatHazardWithRating(recommended.normal)}</li>
                            <li>腕試し: {formatHazardWithRating(recommended.challenge)}</li>
                        </Box>
                    )}
                    <Typography variant="caption" sx={{display: 'block', mt: 1, color: 'text.secondary'}}>
                        配信者と、いまの人・列の先頭から合わせて 4 人の評価の平均 ÷ 5（上限 333%。攻略 Wiki の解析値で、自己申告からの目安）。評価が不明の人は除きます。
                        配信者の評価は準備の画面で入れられます。
                    </Typography>
                </Box>
            )}
        </Box>
    );
};

export default RoomHazard;
