import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { persistToIndexedDb } from '../../storage/persistence';
import { SyncConnection } from '../../sync/SyncConnection';
import type { LiveRoom } from '../../sync/room';
import { ClassChannel, classRoom } from './ClassChannel';
import { QuizHistory } from './QuizHistory';
import type { ActivityDraft, AnswerKey } from './model';

/** Re-render whenever `source` reports a change. */
export function useChanges(source: { onChange(cb: () => void): () => void } | null): number {
  const version = useRef(0);
  const subscribe = useCallback(
    (cb: () => void) =>
      source?.onChange(() => {
        version.current += 1;
        cb();
      }) ?? (() => undefined),
    [source],
  );
  return useSyncExternalStore(subscribe, () => version.current);
}

/**
 * The class activity. The teacher's device always has one, so questions also work with answer
 * cards and no network; while the board is live it is connected to the class room so phones can
 * answer too. A student gets the room's activity while they're in a live board.
 */
export function useClassroom(live: LiveRoom | null) {
  const [own] = useState(() => new ClassChannel());
  const [ownSync, setOwnSync] = useState<SyncConnection | null>(null);
  const [guest, setGuest] = useState<{ channel: ClassChannel; sync: SyncConnection } | null>(null);
  const code = live?.code;
  const role = live?.role;
  const server = live?.server;

  useEffect(() => {
    if (role !== 'host' || !code || !server) return;
    const sync = new SyncConnection(own.doc, { code: classRoom(code), role, server });
    // The connection lives as long as the live board; React state just exposes it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOwnSync(sync);
    return () => {
      sync.destroy();
      setOwnSync(null);
    };
  }, [own, role, code, server]);

  useEffect(() => {
    if (role !== 'guest' || !code || !server) return;
    const channel = new ClassChannel();
    const sync = new SyncConnection(channel.doc, { code: classRoom(code), role, server });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGuest({ channel, sync });
    return () => {
      sync.destroy();
      setGuest(null);
    };
  }, [role, code, server]);

  if (role === 'guest') return guest ? { ...guest, role } : null;
  return { channel: own, sync: ownSync, role: 'host' as const };
}

export const QUIZ_HISTORY_ID = 'boardx-quiz';

/** The teacher's answer keys and reports, stored on this device only. */
export function useQuizHistory(): QuizHistory | null {
  const [history, setHistory] = useState<QuizHistory | null>(null);
  useEffect(() => {
    const h = new QuizHistory();
    const persistence = persistToIndexedDb(h.doc, QUIZ_HISTORY_ID);
    let cancelled = false;
    void persistence.ready.then(() => !cancelled && setHistory(h));
    return () => {
      cancelled = true;
      void persistence.destroy();
      setHistory(null);
    };
  }, []);
  return history;
}

/** The teacher's controls for the running question. */
export function useQuizHost(channel: ClassChannel | null, history: QuizHistory | null) {
  const start = (draft: ActivityDraft) => {
    if (!channel) return;
    const activity = channel.start(draft);
    history?.setKey(activity.id, draft.correct);
  };

  const key = (): AnswerKey | undefined => {
    const a = channel?.activity();
    return a ? history?.key(a.id) : undefined;
  };

  /** Close the question and keep its answers for reports. */
  const close = () => {
    const a = channel?.activity();
    if (!channel || !a) return;
    const answerKey = history?.key(a.id) ?? a.correct;
    channel.close();
    history?.save({
      activity: { ...channel.activity()! },
      key: answerKey,
      answers: channel.answers(a.id),
      endedAt: Date.now(),
    });
  };

  /** Take the question off the screens (closing it first if it is still open). */
  const finish = () => {
    const a = channel?.activity();
    if (!channel || !a) return;
    if (a.state === 'open') close();
    history?.setKey(a.id, undefined);
    channel.clear();
  };

  return {
    start,
    key,
    close,
    finish,
    showResults: (show: boolean) => channel?.setShowResults(show),
    reveal: () => channel?.reveal(key()),
  };
}

const STUDENT_ID = 'boardx.studentId';
const STUDENT_NAME = 'boardx.studentName';

/** A stable id for this device's answers (no account needed). */
export function studentId(): string {
  let id = localStorage.getItem(STUDENT_ID);
  if (!id) {
    id = `st${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(STUDENT_ID, id);
  }
  return id;
}

export function studentName(): string {
  return localStorage.getItem(STUDENT_NAME) ?? '';
}

export function setStudentName(name: string): void {
  localStorage.setItem(STUDENT_NAME, name.trim());
}
