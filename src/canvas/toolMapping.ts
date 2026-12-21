import type { InkStyle, ToolId } from './types';

/** Excalidraw tool types we use. Kept as a string union so this file has no Excalidraw import. */
export type ExcalidrawToolType =
  | 'freedraw'
  | 'eraser'
  | 'selection'
  | 'hand'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'arrow'
  | 'line'
  | 'text'
  | 'laser';

export const HIGHLIGHTER_COLOR = '#ffd43b';
export const HIGHLIGHTER_WIDTH = 8;
export const HIGHLIGHTER_OPACITY = 40;

export interface ExcalidrawToolSettings {
  type: ExcalidrawToolType;
  strokeColor: string;
  strokeWidth: number;
  opacity: number;
}

const TYPE_BY_TOOL: Record<ToolId, ExcalidrawToolType> = {
  pen: 'freedraw',
  highlighter: 'freedraw',
  eraser: 'eraser',
  select: 'selection',
  hand: 'hand',
  rectangle: 'rectangle',
  ellipse: 'ellipse',
  diamond: 'diamond',
  arrow: 'arrow',
  line: 'line',
  text: 'text',
  laser: 'laser',
};

export function toExcalidrawTool(tool: ToolId, ink: InkStyle): ExcalidrawToolSettings {
  if (tool === 'highlighter') {
    return {
      type: 'freedraw',
      strokeColor: HIGHLIGHTER_COLOR,
      strokeWidth: HIGHLIGHTER_WIDTH,
      opacity: HIGHLIGHTER_OPACITY,
    };
  }
  return { type: TYPE_BY_TOOL[tool], strokeColor: ink.color, strokeWidth: ink.width, opacity: 100 };
}

/**
 * Maps an Excalidraw tool type back to our tool. `freedraw` is ambiguous (pen or highlighter), so the
 * previous tool decides.
 */
export function fromExcalidrawTool(type: string, previous: ToolId): ToolId {
  if (type === 'freedraw') return previous === 'highlighter' ? 'highlighter' : 'pen';
  const match = (Object.keys(TYPE_BY_TOOL) as ToolId[]).find(
    (t) => t !== 'pen' && t !== 'highlighter' && TYPE_BY_TOOL[t] === type,
  );
  return match ?? 'select';
}
