import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { Icon } from '../ui/icons';
import { formatDuration } from './lesson';
import type { LessonRecorder } from './LessonRecorder';

/** Shows that the lesson is being recorded, for how long, and the way to stop. */
export function RecordingBadge({
  recorder,
  onStop,
}: {
  recorder: LessonRecorder;
  onStop: () => void;
}) {
  const t = useT();
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setMs(recorder.elapsed()), 500);
    return () => clearInterval(id);
  }, [recorder]);
  return (
    <div className="bx-rec bx-panel" role="status" data-testid="recording">
      <span className="bx-rec-dot" aria-hidden="true" />
      <span>{t(recorder.hasAudio ? 'replay.recording' : 'replay.recordingNoVoice')}</span>
      <span className="bx-rec__time">{formatDuration(ms)}</span>
      <button className="bx-btn bx-btn--danger" onClick={onStop} data-testid="recording-stop">
        <Icon name="close" />
        {t('replay.stop')}
      </button>
    </div>
  );
}
