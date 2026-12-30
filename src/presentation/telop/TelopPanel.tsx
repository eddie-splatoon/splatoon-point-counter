'use client';

import ListAltRoundedIcon from '@mui/icons-material/ListAltRounded';
import {Alert, Box, Button, TextField, Typography} from '@mui/material';
import axios from 'axios';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import {MAX_TELOP_LENGTH, MAX_TELOP_PRESETS, TelopPreset, normalizeTelopText} from '@/domain/telop/telop';
import {getApi} from '@/presentation/api/client';
import LiveCard, {LiveCardNote} from '@/presentation/controlPanel/LiveCard';
import {tokens} from '@/presentation/theme/controlPanelTheme';

import TelopFreeInputCard, {FreeTelop} from './TelopFreeInputCard';
import TelopPresetRow, {TOGGLES} from './TelopPresetRow';

const move = <T, >(list: T[], from: number, to: number) => {
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
};

interface TelopPanelProps {
    /** プリセットを保存（または保存に失敗して読み込み直）したとき。配信中の画面のボタンと数字キーに反映するのに使う */
    onPresetsChange?: () => void;
}

/**
 * 設定の「テロップのプリセット」。自由入力でテロップを出し、プリセットを 1 行ずつ編集する（変更はその場で保存される。設計書 6 章）。
 * プリセットのボタンは配信中の画面の TelopBar、キーボードの 1〜9, 0 は共通の外枠（どの画面でも効く）にある
 */
const TelopPanel: React.FC<TelopPanelProps> = ({onPresetsChange}) => {
    const [presets, setPresets] = useState<TelopPreset[] | null>(null);
    const [newPreset, setNewPreset] = useState('');
    const [dragging, setDragging] = useState<number | null>(null);
    const [error, setError] = useState('');
    // 文の保存は少し遅れて呼ばれるので、そのときの最新のプリセットに重ねる
    const presetsRef = useRef<TelopPreset[] | null>(null);
    // プリセットの保存は1件ずつ順に送る（並行して送ると、後の変更より先の変更が後に届いて残ることがある）
    const saveQueue = useRef<Promise<void>>(Promise.resolve());

    const load = useCallback(async () => {
        try {
            const {presets: loaded} = await getApi('/api/telop');
            presetsRef.current = loaded;
            setPresets(loaded);
        } catch {
            setError('テロップの設定の読み込みに失敗しました。サーバーを確認してください。');
        }
    }, []);

    useEffect(() => {
        // マウント時に API から設定を読み込む（ほかのカードと同じパターン）
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load();
    }, [load]);

    /** 自由入力のテロップを出す。出せたかを返す */
    const show = useCallback(async (body: FreeTelop): Promise<boolean> => {
        setError('');
        try {
            await axios.post('/api/telop', body);
            return true;
        } catch {
            setError('テロップを出せませんでした。');
            return false;
        }
    }, []);

    const savePresets = (change: (current: TelopPreset[]) => TelopPreset[]) => {
        if (!presetsRef.current) return;
        const current = presetsRef.current;
        const next = change(current);
        // 変わらない保存は送らない（削除した行の、待っていた文の保存など）
        if (next.length === current.length && next.every((p, i) => p === current[i])) return;
        presetsRef.current = next;
        setPresets(next);
        setError('');
        // 表示は送信前に更新しておく。応答で上書きすると、素早い連続操作で古い応答が新しい状態を戻してしまう
        saveQueue.current = saveQueue.current.then(async () => {
            try {
                await axios.put('/api/telop', {presets: next});
            } catch {
                setError('プリセットの保存に失敗しました。');
                await load();
            }
            onPresetsChange?.();
        });
    };

    if (!presets) {
        return error ? <Alert severity="error">{error}</Alert> : <Typography>読み込み中...</Typography>;
    }

    const normalizedNewPreset = normalizeTelopText(newPreset);
    const canAddPreset = normalizedNewPreset !== null && presets.length < MAX_TELOP_PRESETS;
    const handleAddPreset = () => {
        if (!canAddPreset) return;
        savePresets((current) => [
            ...current,
            {id: Math.max(0, ...current.map((p) => p.id)) + 1, text: normalizedNewPreset, speak: false, followFont: true, display: true, chat: false},
        ]);
        setNewPreset('');
    };

    const updatePreset = (id: number, delta: Partial<TelopPreset>) =>
        savePresets((current) => current.map((p) => (p.id === id ? {...p, ...delta} : p)));

    const movePreset = (from: number, to: number) => {
        if (to < 0 || to >= presets.length || from === to) return;
        savePresets((current) => move(current, from, to));
    };

    return (
        <Box sx={{display: 'flex', flexDirection: 'column', gap: 4}}>
            {error && <Alert severity="error">{error}</Alert>}

            <TelopFreeInputCard onShow={show}/>

            <LiveCard
                icon={ListAltRoundedIcon}
                title="テロップのプリセット"
                aside={<LiveCardNote>{presets.length} / {MAX_TELOP_PRESETS} · 先頭の 10 個が数字キー 1〜0 になります</LiveCardNote>}
            >
                <Box aria-label="アイコンの意味" component="ul" sx={{display: 'flex', flexWrap: 'wrap', gap: 3.5, listStyle: 'none', m: 0, p: 0, pb: 2.5, color: 'text.secondary', fontSize: 12}}>
                    {TOGGLES.map(({key, label, icon: Icon}) => (
                        <Box component="li" key={key} sx={{display: 'inline-flex', alignItems: 'center', gap: 1}}>
                            <Icon sx={{fontSize: 14}} aria-hidden/>{label}
                        </Box>
                    ))}
                </Box>
                <Box component="ol" data-testid="telop-preset-editor" sx={{listStyle: 'none', m: 0, p: 0}}>
                    {presets.map((preset, index) => (
                        <TelopPresetRow
                            key={preset.id}
                            preset={preset}
                            index={index}
                            dragging={dragging}
                            onDraggingChange={setDragging}
                            onMove={movePreset}
                            onUpdate={(delta) => updatePreset(preset.id, delta)}
                            onDelete={() => savePresets((current) => current.filter((p) => p.id !== preset.id))}
                        />
                    ))}
                </Box>
                <Box sx={{display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-start', pt: 3, borderTop: '1px solid #232832'}}>
                    <TextField
                        size="small"
                        label="新しいプリセット"
                        value={newPreset}
                        onChange={(e) => setNewPreset(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                            e.preventDefault();
                            handleAddPreset();
                        }}
                        error={newPreset.trim() !== '' && normalizedNewPreset === null}
                        helperText={`${MAX_TELOP_LENGTH} 文字まで。Enter で追加できます。`}
                        sx={{flex: '1 1 280px'}}
                    />
                    <Button variant="outlined" onClick={handleAddPreset} disabled={!canAddPreset} sx={{height: tokens.height.control}}>追加</Button>
                </Box>
                <Typography variant="caption" sx={{display: 'block', mt: 2}}>
                    「テロップに出す」と「チャットにコメント」のどちらかは必ず ON にします。「チャットにコメント」は Twitch 連携（<code>pnpm twitch</code>）の起動中だけ書き込み、「読み上げ」も ON なら読み上げはコメントの読み上げに任せます。「共通フォント」を外すと、共通設定のフォントに無い文字が化けないよう既定のフォントで出します。
                </Typography>
            </LiveCard>
        </Box>
    );
};

export default TelopPanel;
