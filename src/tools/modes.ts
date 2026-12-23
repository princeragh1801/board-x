import type { MessageKey } from '../i18n';
import type { ModeId } from '../storage/settings';
import type { IconName } from '../ui/icons';

export interface ModeDef {
  id: ModeId;
  label: MessageKey;
  description: MessageKey;
  icon: IconName;
  /** Tools shown on the floating toolbar (at most 8; 'shapes' is the shapes group). The hand
   * (move board, `FIXED_TOOLS` in Toolbar.tsx), undo, redo
   * and More are always there. Everything else is in More. */
  tools: readonly string[];
}

export const MAX_DEFAULT_TOOLS = 8;

/**
 * The three modes from the spec ("Target users and modes"). Tools that don't exist yet (stickers,
 * LaTeX, graphing, sticky notes, voting…) join these lists in their own tasks (T24–T26).
 */
export const MODES: Record<ModeId, ModeDef> = {
  school: {
    id: 'school',
    label: 'mode.school',
    description: 'mode.school.description',
    icon: 'school',
    tools: ['pen', 'highlighter', 'eraser', 'shapes', 'text', 'timer', 'spinner', 'name-picker'],
  },
  college: {
    id: 'college',
    label: 'mode.college',
    description: 'mode.college.description',
    icon: 'college',
    tools: ['pen', 'highlighter', 'eraser', 'shapes', 'text', 'select', 'equation', 'import'],
  },
  business: {
    id: 'business',
    label: 'mode.business',
    description: 'mode.business.description',
    icon: 'business',
    tools: ['pen', 'eraser', 'sticky', 'text', 'select', 'templates', 'voting', 'import'],
  },
};

export function modeTools(mode: ModeId): readonly string[] {
  return (MODES[mode] ?? MODES.school).tools;
}
