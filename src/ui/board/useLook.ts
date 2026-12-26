import { useMemo } from 'react';
import { useSettings } from '@/store/settings';
import { boardTheme, LAST_MOVE, type BoardTheme } from './themes';

/** The chosen board, with the colour for moves that carry no label. */
export function useBoardTheme(): BoardTheme & { last: string } {
  const board = useSettings((s) => s.board);
  const customBoard = useSettings((s) => s.customBoard);
  const highlight = useSettings((s) => s.highlight);
  return useMemo(() => {
    const theme = boardTheme({ board, customBoard });
    return { ...theme, last: highlight || theme.last || LAST_MOVE };
  }, [board, customBoard, highlight]);
}
