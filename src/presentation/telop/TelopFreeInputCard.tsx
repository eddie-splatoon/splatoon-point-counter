import CampaignRoundedIcon from '@mui/icons-material/CampaignRounded';
import {Box, Button, Checkbox, FormControlLabel, TextField} from '@mui/material';
import React, {useState} from 'react';

import {MAX_TELOP_LENGTH, normalizeTelopText} from '@/domain/telop/telop';
import LiveCard from '@/presentation/controlPanel/LiveCard';
import {tokens} from '@/presentation/theme/controlPanelTheme';

/** 自由入力で出すテロップ */
export interface FreeTelop {
    text: string;
    followFont: boolean;
    speak: boolean;
}

/** 自由入力でテロップを出すカード。onShow は出せたかを返す */
const TelopFreeInputCard: React.FC<{onShow: (telop: FreeTelop) => Promise<boolean>}> = ({onShow}) => {
    const [freeText, setFreeText] = useState('');
    const [freeTextFollowFont, setFreeTextFollowFont] = useState(true);
    const [freeTextSpeak, setFreeTextSpeak] = useState(false);

    const normalizedFreeText = normalizeTelopText(freeText);
    const handleShowFreeText = async () => {
        if (normalizedFreeText === null) return;
        // 出せなかったときは入力を残して、そのまま再送できるようにする。送信中に打ち直した文は消さない
        const sent = normalizedFreeText;
        if (await onShow({text: sent, followFont: freeTextFollowFont, speak: freeTextSpeak})) setFreeText((current) => normalizeTelopText(current) === sent ? '' : current);
    };

    return (
        <LiveCard icon={CampaignRoundedIcon} title="自由入力で出す">
            <Box sx={{display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-start'}}>
                <TextField
                    size="small"
                    label="自由入力"
                    placeholder="出したい文（入力中は数字キーのテロップは効きません）"
                    value={freeText}
                    onChange={(e) => setFreeText(e.target.value)}
                    // 変換中の Enter では出さない
                    onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                        e.preventDefault();
                        void handleShowFreeText();
                    }}
                    error={freeText.trim() !== '' && normalizedFreeText === null}
                    helperText={`${MAX_TELOP_LENGTH} 文字まで。Enter で出します。`}
                    sx={{flex: '1 1 280px'}}
                />
                <Button variant="contained" onClick={() => void handleShowFreeText()} disabled={normalizedFreeText === null} sx={{height: tokens.height.control, px: 5}}>出す</Button>
            </Box>
            <FormControlLabel
                label="共通設定のフォントで表示"
                control={<Checkbox size="small" checked={freeTextFollowFont} onChange={(e) => setFreeTextFollowFont(e.target.checked)}/>}
            />
            <FormControlLabel
                label="読み上げる"
                control={<Checkbox size="small" checked={freeTextSpeak} onChange={(e) => setFreeTextSpeak(e.target.checked)}/>}
            />
        </LiveCard>
    );
};

export default TelopFreeInputCard;
