import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DragIndicatorRoundedIcon from '@mui/icons-material/DragIndicatorRounded';
import SubtitlesOutlinedIcon from '@mui/icons-material/SubtitlesOutlined';
import TextFieldsRoundedIcon from '@mui/icons-material/TextFieldsRounded';
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded';
import {Box, IconButton, TextField} from '@mui/material';
import React, {useEffect, useRef, useState} from 'react';

import {MAX_TELOP_LENGTH, TelopPreset, normalizeTelopText} from '@/domain/telop/telop';
import {monoFontFamily, tokens} from '@/presentation/theme/controlPanelTheme';

import type {SvgIconComponent} from '@mui/icons-material';

// 文を打ち終えてから保存するまでの待ち時間（入力欄から離れたときと Enter ではすぐ保存する）
const TEXT_SAVE_DELAY_MS = 500;
// 数字キーが割り当てられるプリセットの数（1〜9, 0）
const HOTKEY_COUNT = 10;

type ToggleKey = 'display' | 'chat' | 'speak' | 'followFont';

// アイコンのトグル。並び・色は設計書 6 章（テロップに出す・チャットにコメント・読み上げ・共通フォント）
export const TOGGLES: {key: ToggleKey; label: string; icon: SvgIconComponent; ariaLabel: (text: string) => string; on: {border: string; background: string; color: string}}[] = [
    {key: 'display', label: 'テロップに出す', icon: SubtitlesOutlinedIcon, ariaLabel: (t) => `「${t}」を配信画面のテロップに出す`, on: {border: '#5B3346', background: tokens.color.primarySoft, color: '#FF9CC0'}},
    {key: 'chat', label: 'チャットにコメント', icon: ChatBubbleOutlineRoundedIcon, ariaLabel: (t) => `「${t}」を Twitch のチャットにも書き込む`, on: {border: '#2C4A6B', background: '#132235', color: '#9FD8FF'}},
    {key: 'speak', label: '読み上げ', icon: VolumeUpRoundedIcon, ariaLabel: (t) => `「${t}」を読み上げる`, on: {border: '#2F6B4A', background: tokens.color.successSoft, color: '#7FE3B0'}},
    {key: 'followFont', label: '共通フォント', icon: TextFieldsRoundedIcon, ariaLabel: (t) => `「${t}」を共通設定のフォントで表示`, on: {border: '#6B5530', background: tokens.color.warningSoft, color: '#FFC977'}},
];

/** 番号のバッジの文字（先頭 10 個は数字キー 1〜9, 0） */
const presetKeyLabel = (index: number) => (index < HOTKEY_COUNT ? String((index + 1) % 10) : String(index + 1));

/** プリセットの文の入力欄。打ち終えて少し待つか、入力欄から離れる・Enter で保存する（30 文字を超えた・空の文は保存しない） */
const PresetTextInput: React.FC<{preset: TelopPreset; index: number; onCommit: (text: string) => void}> = ({preset, index, onCommit}) => {
    const [draft, setDraft] = useState(preset.text);
    const [focused, setFocused] = useState(false);
    // ほかで変わった文（保存の失敗で読み込み直したときなど）に合わせる。入力中は打っている文を残す（離れたときに保存する）
    const [savedText, setSavedText] = useState(preset.text);
    if (savedText !== preset.text) {
        setSavedText(preset.text);
        if (!focused) setDraft(preset.text);
    }
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const commitRef = useRef<() => void>(() => undefined);

    const normalized = normalizeTelopText(draft);
    const commit = () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        if (normalized === null || normalized === preset.text) return;
        // 自分の保存では入力欄を整えた文に戻さない（打っている途中の末尾の空白を消さないため）
        setSavedText(normalized);
        onCommit(normalized);
    };
    useEffect(() => {
        commitRef.current = commit;
    });
    // 画面を離れるときは、待っている文をすぐ保存する
    useEffect(() => () => {
        if (timer.current) commitRef.current();
    }, []);

    return (
        <TextField
            size="small"
            value={draft}
            onChange={(e) => {
                setDraft(e.target.value);
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => commitRef.current(), TEXT_SAVE_DELAY_MS);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
                setFocused(false);
                commit();
            }}
            onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault();
                commit();
            }}
            error={normalized === null}
            helperText={normalized === null ? `空にはできません（${MAX_TELOP_LENGTH} 文字まで）。この文は保存されません` : undefined}
            slotProps={{htmlInput: {'aria-label': `${index + 1} 番目の文`}}}
            sx={{flex: '1 1 240px', minWidth: 0}}
        />
    );
};

const PresetToggle: React.FC<{toggle: typeof TOGGLES[number]; preset: TelopPreset; disabled: boolean; onToggle: () => void}> = ({toggle, preset, disabled, onToggle}) => {
    const pressed = preset[toggle.key];
    const Icon = toggle.icon;
    return (
        <IconButton
            aria-label={toggle.ariaLabel(preset.text)}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onToggle}
            sx={{
                width: 40, height: 40, borderRadius: `${tokens.radius.control}px`, border: '1px solid',
                borderColor: pressed ? toggle.on.border : '#2E3542',
                bgcolor: pressed ? toggle.on.background : 'transparent',
                color: pressed ? toggle.on.color : '#6B7383',
                '&:hover': {bgcolor: pressed ? toggle.on.background : tokens.color.surface2},
                // 外せない ON（テロップとチャットの最後の 1 つ）は、OFF に見えないよう色を残す
                '&.Mui-disabled': {borderColor: pressed ? toggle.on.border : '#2E3542', color: pressed ? toggle.on.color : '#6B7383', opacity: pressed ? 1 : 0.5, cursor: 'not-allowed', pointerEvents: 'auto'},
            }}
        >
            <Icon sx={{fontSize: 18}}/>
        </IconButton>
    );
};

interface TelopPresetRowProps {
    preset: TelopPreset;
    index: number;
    /** ドラッグ中の行の位置（していなければ null） */
    dragging: number | null;
    onDraggingChange: (index: number | null) => void;
    onMove: (from: number, to: number) => void;
    onUpdate: (delta: Partial<TelopPreset>) => void;
    onDelete: () => void;
}

/** プリセットの 1 行（つまみ・番号のバッジ・文・4 つのアイコンのトグル・削除） */
const TelopPresetRow: React.FC<TelopPresetRowProps> = ({preset, index, dragging, onDraggingChange, onMove, onUpdate, onDelete}) => (
    <Box
        component="li"
        onDragOver={(e: React.DragEvent) => {
            if (dragging !== null) e.preventDefault();
        }}
        onDrop={(e: React.DragEvent) => {
            e.preventDefault();
            if (dragging !== null) onMove(dragging, index);
            onDraggingChange(null);
        }}
        onDragEnd={() => onDraggingChange(null)}
        sx={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, py: 2, borderTop: '1px solid #232832', opacity: dragging === index ? 0.5 : 1}}
    >
        {/* つまみをドラッグして並べ替える（行ごとにすると入力欄の文字を選べなくなるので、つまみだけ）。キーボードではつまみにフォーカスして ↑↓ */}
        <IconButton
            size="small"
            draggable
            onDragStart={(e: React.DragEvent) => {
                onDraggingChange(index);
                e.dataTransfer.effectAllowed = 'move';
            }}
            aria-label={`「${preset.text}」を並べ替える（↑↓ キー）`}
            onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                onMove(index, index + (e.key === 'ArrowUp' ? -1 : 1));
            }}
            sx={{cursor: 'grab', color: '#6B7383', width: 28}}
        >
            <DragIndicatorRoundedIcon fontSize="small"/>
        </IconButton>
        <Box
            component="span"
            aria-label={index < HOTKEY_COUNT ? `数字キー ${presetKeyLabel(index)}` : `${index + 1} 番目（数字キーなし）`}
            sx={{
                flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26,
                borderRadius: '7px', fontFamily: monoFontFamily, fontSize: 12, fontWeight: 700,
                bgcolor: index < HOTKEY_COUNT ? tokens.color.primary : tokens.color.surface2,
                color: index < HOTKEY_COUNT ? tokens.color.onPrimary : tokens.color.textMuted,
            }}
        >
            {presetKeyLabel(index)}
        </Box>
        <PresetTextInput preset={preset} index={index} onCommit={(text) => onUpdate({text})}/>
        <Box sx={{display: 'flex', gap: 1}}>
            {TOGGLES.map((toggle) => (
                <PresetToggle
                    key={toggle.key}
                    toggle={toggle}
                    preset={preset}
                    // テロップ・コメントのどちらかは ON にする（両方 OFF だと出しても何も起きない）
                    disabled={(toggle.key === 'display' && preset.display && !preset.chat) || (toggle.key === 'chat' && preset.chat && !preset.display)}
                    onToggle={() => onUpdate({[toggle.key]: !preset[toggle.key]})}
                />
            ))}
            <IconButton
                aria-label={`プリセット「${preset.text}」を削除`}
                onClick={onDelete}
                sx={{width: 40, height: 40, color: 'text.secondary'}}
            >
                <DeleteOutlineRoundedIcon sx={{fontSize: 18}}/>
            </IconButton>
        </Box>
    </Box>
);

export default TelopPresetRow;
