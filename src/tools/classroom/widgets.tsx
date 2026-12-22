import type { ComponentType } from 'react';
import type { MessageKey } from '../../i18n';
import type { IconName } from '../../ui/icons';
import { Dice } from './Dice';
import { GroupMaker } from './GroupMaker';
import { NamePicker } from './NamePicker';
import { Spinner } from './Spinner';
import { Stopwatch } from './Stopwatch';
import { Timer } from './Timer';
import { ClassProgress } from '../progress/ClassProgress';

export interface WidgetDef {
  title: MessageKey;
  icon: IconName;
  width: number;
  Component: ComponentType;
}

/** Classroom tools that open as floating widgets, keyed by tool id (see the tool registry). */
export const CLASSROOM_WIDGETS: Record<string, WidgetDef> = {
  timer: { title: 'tool.timer', icon: 'timer', width: 360, Component: Timer },
  stopwatch: { title: 'tool.stopwatch', icon: 'stopwatch', width: 360, Component: Stopwatch },
  spinner: { title: 'tool.spinner', icon: 'spinner', width: 340, Component: Spinner },
  dice: { title: 'tool.dice', icon: 'dice', width: 320, Component: Dice },
  'name-picker': {
    title: 'tool.namePicker',
    icon: 'namePicker',
    width: 360,
    Component: NamePicker,
  },
  'group-maker': { title: 'tool.groupMaker', icon: 'groups', width: 400, Component: GroupMaker },
  'class-progress': {
    title: 'tool.classPoints',
    icon: 'trophy',
    width: 440,
    Component: ClassProgress,
  },
};

export function isClassroomWidget(id: string): boolean {
  return id in CLASSROOM_WIDGETS;
}
