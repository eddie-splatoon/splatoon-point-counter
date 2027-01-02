'use client';

import CasinoRoundedIcon from '@mui/icons-material/CasinoRounded';
import {Alert, Box, Button, FormControlLabel, NativeSelect, Paper, Slider, Switch, Typography} from '@mui/material';
import axios from 'axios';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import {FortuneDrawResult} from '@/application/fortune/dto';
import {FORTUNE_MAX_WAITING, FORTUNE_USER_INTERVAL_MS, FORTUNES, FortuneSettings} from '@/domain/fortune/fortune';
import {getApi} from '@/presentation/api/client';
import {useSaveStatus} from '@/presentation/controlPanel/controlPanelContext';
import SectionTitle from '@/presentation/controlPanel/SectionTitle';

/** 設定の「シャケみくじ」。変更はその場で保存する。「試しに引く」で、配信の前に見た目・効果音・読み上げを確かめられる */
const SalmonFortuneSettingsPanel: React.FC = () => {
    const [settings, setSettings] = useState<FortuneSettings | null>(null);
    // 試しに引く運勢（空は抽選）
    const [testFortune, setTestFortune] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const {report} = useSaveStatus();
    // 保存は 1 つずつ順に送る
    const saveQueue = useRef<Promise<void>>(Promise.resolve());

    const load = useCallback(async () => {
        try {
            setSettings(await getApi('/api/salmon-fortune?view=settings'));
        } catch {
            setError('シャケみくじの設定の読み込みに失敗しました。サーバーを確認してください。');
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load();
    }, [load]);

    if (!settings) {
        return error ? <Alert severity="error">{error}</Alert> : <Typography>読み込み中...</Typography>;
    }

    const save = (delta: Partial<FortuneSettings>) => {
        const next = {...settings, ...delta};
        setSettings(next);
        setError('');
        saveQueue.current = saveQueue.current.then(async () => {
            try {
                await axios.put('/api/salmon-fortune', {settings: next});
                report(true);
            } catch {
                report(false);
                setError('シャケみくじの設定を保存できませんでした。');
                await load();
            }
        });
    };

    const handleTest = async () => {
        setNotice('');
        setError('');
        try {
            await saveQueue.current;
            const {result} = (await axios.post<{result: FortuneDrawResult}>('/api/salmon-fortune', {action: 'test', ...(testFortune && {fortune: testFortune})})).data;
            if (result === 'queued') setNotice('引きました。オーバーレイに出ます（出ているものがあれば、その次に出ます）。');
            else setError('順番待ちがいっぱいです。少し待ってから引いてください。');
        } catch {
            setError('シャケみくじを引けませんでした。サーバーを確認してください。');
        }
    };

    return (
        <Paper sx={{mb: 4, p: 4}}>
            <SectionTitle icon={CasinoRoundedIcon}>シャケみくじ</SectionTitle>
            <Typography variant="body2" sx={{mb: 2, color: 'text.secondary'}}>
                コメントが「!シャケみくじ」「!おみくじ」「おみくじ」などだけのときに引き、配信画面（/salmon-fortune-overlay）に運勢を出して読み上げます。
                同じ人は {FORTUNE_USER_INTERVAL_MS / 1000} 秒に 1 回まで、続けて引かれたら 1 件ずつ出します（順番待ちは {FORTUNE_MAX_WAITING} 件まで）。
            </Typography>
            {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
            {notice && <Alert severity="success" sx={{mb: 2}}>{notice}</Alert>}
            <FormControlLabel
                label="コメントで引けるようにする"
                control={<Switch checked={settings.enabled} onChange={(e) => save({enabled: e.target.checked})}/>}
            />
            <Box sx={{px: 1, mt: 2}}>
                <Typography gutterBottom>効果音の音量: {Math.round(settings.soundVolume * 100)}%</Typography>
                <Slider
                    aria-label="効果音の音量"
                    value={settings.soundVolume}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(_, value) => setSettings({...settings, soundVolume: value as number})}
                    onChangeCommitted={(_, value) => save({soundVolume: value as number})}
                />
            </Box>
            <Box sx={{display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', mt: 2}}>
                <NativeSelect value={testFortune} onChange={(e) => setTestFortune(e.target.value)} inputProps={{'aria-label': '試しに引く運勢'}}>
                    <option value="">抽選する</option>
                    {FORTUNES.map(({id, label, weight}) => <option key={id} value={id}>{label}（{weight}%）</option>)}
                </NativeSelect>
                <Button variant="outlined" onClick={() => void handleTest()}>試しに引く</Button>
            </Box>
            <Typography variant="caption" sx={{display: 'block', mt: 2, color: 'text.secondary'}}>
                効果音と読み上げは、OBS に追加した音声専用オーバーレイ（/voice-overlay）から鳴ります。読み上げは、設定の「読み上げ（VOICEVOX）」が有効なときだけです。
            </Typography>
        </Paper>
    );
};

export default SalmonFortuneSettingsPanel;
