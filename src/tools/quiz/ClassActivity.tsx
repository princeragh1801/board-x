import type { SyncConnection } from '../../sync/SyncConnection';
import type { LiveRole } from '../../sync/room';
import type { ClassChannel } from './ClassChannel';
import { ActivityCard, type ActivityControls } from './ActivityCard';
import { StudentActivity } from './StudentActivity';
import { studentId, useChanges } from './hooks';
import type { AnswerKey } from './model';

/** The running question: the teacher's card on the board, or a student's answer sheet. */
export function ClassActivity({
  role,
  channel,
  sync,
  controls,
  answerKey,
}: {
  role: LiveRole;
  channel: ClassChannel;
  sync: SyncConnection | null;
  controls: ActivityControls;
  answerKey: () => AnswerKey | undefined;
}) {
  useChanges(channel);
  const activity = channel.activity();
  if (!activity) return null;
  const answers = Object.values(channel.answers(activity.id));
  if (role === 'host') {
    return (
      <ActivityCard
        activity={activity}
        answers={answers}
        answerKey={answerKey()}
        sync={sync}
        controls={controls}
        zIndex={29}
        onFocus={() => undefined}
      />
    );
  }
  const me = studentId();
  return (
    <StudentActivity
      key={activity.id}
      activity={activity}
      mine={channel.answerOf(activity.id, me)}
      answers={answers}
      onAnswer={(answer) => channel.submit(me, { ...answer, at: Date.now() })}
    />
  );
}
