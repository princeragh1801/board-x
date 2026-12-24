import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BoardCanvas, type CanvasEngine } from '../canvas';
import { useBoardSession } from '../board/useBoardSession';
import type { BoardSession } from '../board/BoardSession';
import { PageStrip } from './PageStrip';
import { Toolbar } from './Toolbar';
import { useUndoShortcuts } from './useUndoShortcuts';
import { useGestures } from './useGestures';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { GestureFeedback } from './GestureFeedback';
import { useFileImport } from './useFileImport';
import { ImportStatus } from './ImportStatus';
import { ScreenShade } from '../tools/annotation/ScreenShade';
import { Spotlight } from '../tools/annotation/Spotlight';
import { Magnifier } from '../tools/annotation/Magnifier';
import { insertRevealCard } from '../tools/annotation/revealCard';
import { Widget } from '../tools/classroom/Widget';
import { CLASSROOM_WIDGETS, isClassroomWidget } from '../tools/classroom/widgets';
import { modeTools } from '../tools/modes';
import { setLanguage, setSecondLanguage, t, type MessageKey } from '../i18n';
import { applyDisplaySettings, updateSettings, useSettings } from '../storage/settings';
import { ModeDialog } from './ModePicker';
import { Onboarding } from './Onboarding';
import { LanguageDialog } from './LanguagePicker';
import { AccessibilityDialog } from './AccessibilityDialog';
import { useToolShortcuts } from './useToolShortcuts';
import { speak, speechSupported } from '../tools/accessibility/speech';
import { exportBaseName } from '../tools/export/download';
import { exportBoardPdf, exportPagePng, saveBoardFile } from '../tools/export/exportBoard';
import { BOARD_FILE_EXTENSION } from '../storage/boardFile';
import { AppStatus } from './AppStatus';
import { WetInkLayer } from './WetInkLayer';
import { InkLatencyPanel } from '../tools/latency/InkLatencyPanel';
import { getPwaState, promptInstall } from '../pwa/pwaState';
import { useLiveRoom } from '../sync/useLiveRoom';
import { formatCode } from '../sync/room';
import { GuestDialog, JoinDialog, LiveBadge, ShareDialog } from './LiveBoard';
import { useRemoteHost } from '../remote/useRemoteHost';
import { RemoteDialog } from './RemoteDialog';
import { useClassroom, useQuizHistory, useQuizHost } from '../tools/quiz/hooks';
import { useQuizPoints } from '../tools/progress/quizPoints';
import { ClassActivity } from '../tools/quiz/ClassActivity';
import { QuizComposer } from '../tools/quiz/QuizComposer';
import { ReportsDialog } from '../tools/quiz/Reports';
import { canScan } from '../tools/quiz/ActivityCard';
import { CardScanSession } from '../tools/cards/CardScanSession';
import { PrintCardsDialog } from '../tools/cards/PrintCardsDialog';
import { ZoneBoard } from '../tools/zones/ZoneBoard';
import { INSTRUMENTS, type InstrumentId } from '../tools/stem/Instruments';
import { GrapherDialog } from '../tools/stem/GrapherDialog';
import { EquationDialog } from '../tools/stem/EquationDialog';
import {
  DotVoting,
  StickyComposer,
  TemplateStart,
  TemplatesDialog,
} from '../tools/business/BusinessUi';
import { templateItems, type TemplateId } from '../tools/business/templates';
import { freeArea } from './freeArea';
import { HandwritingDialog, ShapeToast } from '../tools/recognize/RecognizeUi';
import { VoiceBar } from '../tools/voice/VoiceControl';
import type { VoiceCommand } from '../tools/voice/commands';
import { requestTimer } from '../tools/classroom/timerRequests';
import {
  readSmartShapes,
  useShapeRecognition,
  writeSmartShapes,
} from '../tools/recognize/useShapeRecognition';
import { useBlankBoard } from './useBlankBoard';
import { LessonRecorder } from '../replay/LessonRecorder';
import { sharedLessonStore } from '../replay/LessonStore';
import { newLessonId, unpackLesson, type Lesson } from '../replay/lesson';
import { downloadLesson, parseLessonLink } from '../replay/share';
import { ReplayPlayer } from '../replay/ReplayPlayer';
import { LessonsDialog } from '../replay/LessonsDialog';
import { ShareLessonDialog } from '../replay/ShareLessonDialog';
import { RecordingBadge } from '../replay/RecordingBadge';
import { SearchDialog } from '../tools/search/SearchDialog';
import { TypeInLanguage } from '../tools/typing/TypeInLanguage';
import { LessonFromPhoto } from '../tools/lessonPhoto/LessonFromPhoto';
import { AttendanceDialog } from '../tools/attendance/AttendanceDialog';
import { RecapDialog } from '../tools/recap/RecapDialog';
import { BoardColorDialog } from '../tools/boardColor/BoardColorDialog';
import {
  DEFAULT_BOARD_COLOR,
  boardBackground,
  isDarkColor,
  onBoardBackground,
  setBoardBackground,
} from '../tools/boardColor/boardColor';
import { textOf } from '../canvas/sceneContent';
import { lessonQuestions } from '../tools/lessonPhoto/questions';
import { SchoolConnectDialog } from '../admin/SchoolConnectDialog';
import { usePanelLink } from '../admin/usePanelLink';
import { countUsage } from '../admin/panelLink';
import { deviceInkReader, indexLesson, type BoardPage } from '../tools/search/indexer';
import { LessonTranscriber } from '../tools/search/transcriber';

type Overlay = 'shade' | 'spotlight' | 'magnifier';
const GRAPH_PAPER_KEY = 'boardx.graphPaper';
const initialGraphPaper = (() => {
  try {
    return localStorage.getItem(GRAPH_PAPER_KEY) === '1';
  } catch {
    return false;
  }
})();
const OVERLAYS: readonly string[] = ['shade', 'spotlight', 'magnifier'];
const FILE_COMMANDS: readonly string[] = ['save-board', 'export-pdf', 'export-png'];

declare global {
  interface Window {
    __boardx?: { engine: CanvasEngine | null; session?: BoardSession | null };
  }
}

export function App() {
  const [engine, setEngine] = useState<CanvasEngine | null>(null);
  const { live, share, join, leave } = useLiveRoom();
  const { session, sync, joining } = useBoardSession(engine, live);
  const [liveDialog, setLiveDialog] = useState<'share' | 'join' | 'guest' | null>(null);
  const closeLiveDialog = useCallback(() => setLiveDialog(null), []);
  const handleReady = useCallback((e: CanvasEngine) => setEngine(e), []);
  // A lesson replay borrows the canvas: the board can't be edited (keys, gestures) meanwhile.
  const [replaying, setReplaying] = useState<Lesson | null>(null);
  // Where to start a replay (ms), e.g. the moment a search found
  const [replayAt, setReplayAt] = useState(0);
  const editable = replaying ? null : session;
  useUndoShortcuts(editable);
  const gestures = useGestures(engine, editable);
  const fileImport = useFileImport(engine, session);
  const remote = useRemoteHost(engine, session, fileImport.importFiles);
  const [remoteDialog, setRemoteDialog] = useState(false);
  const closeRemoteDialog = useCallback(() => setRemoteDialog(false), []);

  const settings = useSettings();
  const [modeDialog, setModeDialog] = useState(false);
  const closeModeDialog = useCallback(() => setModeDialog(false), []);
  const [a11yDialog, setA11yDialog] = useState(false);
  const closeA11yDialog = useCallback(() => setA11yDialog(false), []);
  useEffect(() => applyDisplaySettings(settings), [settings]);
  useToolShortcuts(engine, editable);

  // Short message at the top of the screen (e.g. "Select some text first").
  const [notice, setNoticeState] = useState<{
    key: MessageKey;
    vars?: Record<string, string>;
  } | null>(null);
  const setNotice = useCallback(
    (key: MessageKey | null, vars?: Record<string, string>) =>
      setNoticeState(key ? { key, vars } : null),
    [],
  );
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNoticeState(null), 2500);
    return () => window.clearTimeout(id);
  }, [notice]);
  const readAloud = () => {
    if (!engine) return;
    if (!speechSupported()) setNotice('speech.unavailable');
    else if (!speak(engine.getSelectedText(), settings.language)) setNotice('speech.nothing');
  };

  // Saving and exporting (all offline: files go to the device's downloads).
  const [pdfProgress, setPdfProgress] = useState<{ done: number; total: number } | null>(null);
  const fileCommand = async (id: string) => {
    if (!engine || !session) return;
    const base = exportBaseName(t('app.name'));
    try {
      if (id === 'save-board') {
        saveBoardFile(session, base);
        setNotice('export.saved', { name: `${base}${BOARD_FILE_EXTENSION}` });
      } else if (id === 'export-png') {
        const png = await exportPagePng(engine, session, base);
        setNotice(png ? 'export.saved' : 'export.emptyPage', { name: `${base}.png` });
      } else if (id === 'export-pdf') {
        setPdfProgress({ done: 0, total: session.getState().pageIds.length });
        await exportBoardPdf(engine, session, base, (done, total) =>
          setPdfProgress({ done, total }),
        );
        setNotice('export.saved', { name: `${base}.pdf` });
      }
    } catch (err) {
      console.warn('Export failed', err);
      setNotice('export.failed');
    } finally {
      setPdfProgress(null);
    }
  };

  const install = async () => {
    if (getPwaState().installed) setNotice('pwa.installed');
    else if (!(await promptInstall())) setNotice('pwa.installHint');
  };

  const [latencyPanel, setLatencyPanel] = useState(false);
  const [zones, setZones] = useState(false);

  // Maths and science: on-screen instruments, graph paper, the grapher and equations.
  const [instruments, setInstruments] = useState<InstrumentId[]>([]);
  const toggleInstrument = (id: InstrumentId) =>
    setInstruments((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const [stemDialog, setStemDialog] = useState<'grapher' | 'equation' | null>(null);

  // Business: sticky notes, templates (with a start screen on a blank board) and dot voting.
  const [businessPanel, setBusinessPanel] = useState<'sticky' | 'templates' | 'voting' | null>(
    null,
  );
  const closeBusinessPanel = useCallback(() => setBusinessPanel(null), []);
  const blank = useBlankBoard(engine, session);
  const [startDismissed, setStartDismissed] = useState(false);
  const applyTemplate = async (id: TemplateId) => {
    if (!engine || !session) return;
    // Headings are measured as they are created: measure them in the board font, not a fallback
    await engine.loadFonts();
    const items = templateItems(id, t, freeArea(engine));
    // An empty page takes the template; otherwise it goes on a new page (one undo step either way)
    if (engine.elementIds().length === 0) engine.addItems(items);
    else session.insertPages([engine.createScene(items)]);
  };
  const closeStemDialog = useCallback(() => setStemDialog(null), []);
  const [smartShapes, setSmartShapes] = useState(readSmartShapes);
  const shapeNotice = useShapeRecognition(engine, editable, smartShapes);
  const [handwriting, setHandwriting] = useState(false);
  const closeHandwriting = useCallback(() => setHandwriting(false), []);
  const toggleSmartShapes = () => {
    const on = !smartShapes;
    setSmartShapes(on);
    writeSmartShapes(on);
    setNotice(on ? 'shape.on' : 'shape.off');
  };
  const toggleGraphPaper = () => {
    if (!engine) return;
    const on = !engine.isGraphPaper();
    engine.setGraphPaper(on);
    try {
      localStorage.setItem(GRAPH_PAPER_KEY, on ? '1' : '0');
    } catch {
      // Remembering the background is optional.
    }
  };

  // Lesson replay: record the board (and voice), play it back, share it by link and QR code.
  const lessonStore = sharedLessonStore();
  const [recorder, setRecorder] = useState<LessonRecorder | null>(null);
  const [lessonsDialog, setLessonsDialog] = useState(false);
  const closeLessonsDialog = useCallback(() => setLessonsDialog(false), []);
  const [sharingLesson, setSharingLesson] = useState<Lesson | null>(null);
  const closeShareLesson = useCallback(() => setSharingLesson(null), []);
  // What is said during a recording becomes text, so lessons can be searched later (T35)
  const transcriber = useRef<LessonTranscriber | null>(null);
  const inkReader = useMemo(() => deviceInkReader(settings.language), [settings.language]);
  const startRecording = async () => {
    if (!engine || !session || recorder) return;
    setLessonsDialog(false);
    const [stream, words] = await Promise.all([
      navigator.mediaDevices
        ?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        .catch(() => null),
      LessonTranscriber.start(settings.language).catch(() => null),
    ]);
    if (!stream) setNotice('replay.noMic');
    transcriber.current?.stop();
    transcriber.current = words;
    setRecorder(new LessonRecorder(engine, session, { stream }));
  };
  const stopRecording = useCallback(async () => {
    if (!recorder) return;
    setRecorder(null);
    const transcript = transcriber.current?.stop();
    transcriber.current = null;
    const { timeline, audio } = await recorder.stop();
    const date = new Date(recorder.startedAt).toLocaleString(settings.language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const id = newLessonId();
    await lessonStore.save({
      id,
      title: t('replay.title', { date }),
      createdAt: recorder.startedAt,
      duration: timeline.duration,
      timeline,
      audio,
      transcript,
    });
    setNotice('replay.saved');
    countUsage('lessons');
    // Read the writing now, on this device, so the lesson is ready to search
    void indexLesson(lessonStore, id, inkReader).catch(() => undefined);
  }, [recorder, lessonStore, settings.language, setNotice, inkReader]);
  // A recording belongs to one board session: stop and save it if the board changes.
  const stopRef = useRef(stopRecording);
  useEffect(() => {
    stopRef.current = stopRecording;
  }, [stopRecording]);
  useEffect(() => () => void stopRef.current(), [session]);
  // This board as a school's panel (T39)
  const panelLink = usePanelLink();
  const [schoolDialog, setSchoolDialog] = useState(false);
  const closeSchoolDialog = useCallback(() => setSchoolDialog(false), []);
  const [typing, setTyping] = useState(false);
  const [lessonPhoto, setLessonPhoto] = useState(false);
  const [attendance, setAttendance] = useState(false);
  const [recapPages, setRecapPages] = useState<string[][] | null>(null);
  const [boardColorOpen, setBoardColorOpen] = useState(false);
  const closeBoardColor = useCallback(() => setBoardColorOpen(false), []);
  // The board's colour is part of the board (a live board shows it to students too)
  const [boardColor, setBoardColor] = useState(DEFAULT_BOARD_COLOR);
  useEffect(() => {
    if (!engine || !session) return;
    const apply = (color: string) => {
      engine.setBackground(color);
      setBoardColor(color);
    };
    apply(boardBackground(session.store));
    return onBoardBackground(session.store, apply);
  }, [engine, session]);
  const closeTyping = useCallback(() => setTyping(false), []);
  const closeLessonPhoto = useCallback(() => setLessonPhoto(false), []);
  const closeAttendance = useCallback(() => setAttendance(false), []);
  const closeRecap = useCallback(() => setRecapPages(null), []);
  const [searchDialog, setSearchDialog] = useState(false);
  const closeSearchDialog = useCallback(() => setSearchDialog(false), []);
  const boardPages = useCallback((): BoardPage[] | null => {
    if (!session) return null;
    session.flush();
    const store = session.store;
    return store.pageIds().map((id) => ({
      id,
      version: store.pageVersion(id),
      scene: store.getPageScene(id),
    }));
  }, [session]);
  const playLesson = useCallback((lesson: Lesson, at = 0) => {
    setReplayAt(at);
    setReplaying(lesson);
  }, []);
  const closeReplay = useCallback(() => {
    setReplaying(null);
    session?.reload();
  }, [session]);
  // Opened from a shared lesson link: fetch it and play it over the board.
  const lessonLinkDone = useRef(false);
  useEffect(() => {
    if (!engine || !session || lessonLinkDone.current) return;
    lessonLinkDone.current = true;
    const link = parseLessonLink(location.search);
    if (!link) return;
    downloadLesson(link.id, link.server)
      .then((data) => playLesson(unpackLesson(data)))
      .catch(() => setNotice('replay.openFailed'));
  }, [engine, session, setNotice, playLesson]);
  const closeZones = useCallback(() => setZones(false), []);

  // Quizzes and polls run in the class room that goes with the live board.
  const classroom = useClassroom(live);
  const quizHistory = useQuizHistory();
  useQuizPoints(quizHistory);
  const [quizDialog, setQuizDialog] = useState<'compose' | 'reports' | 'scan' | 'print' | null>(
    null,
  );
  const closeQuizDialog = useCallback(() => setQuizDialog(null), []);

  // Live board: share this board with a QR code / code, or join someone else's.
  const openLive = () => {
    if (live?.role === 'guest') setLiveDialog('guest');
    else {
      share();
      setLiveDialog('share');
    }
  };
  const hostChannel = classroom?.role === 'host' ? classroom.channel : null;
  const quiz = useQuizHost(hostChannel, quizHistory);
  const running = hostChannel?.activity();
  const scannable = !!running && running.state === 'open' && canScan(running);
  const stopLive = (notice: MessageKey) => {
    leave();
    setLiveDialog(null);
    setNotice(notice);
  };

  const [languageDialog, setLanguageDialog] = useState(false);
  const closeLanguageDialog = useCallback(() => setLanguageDialog(false), []);
  const chooseLanguage = (language: string) => {
    updateSettings({ language });
    setLanguage(language);
  };

  const [overlays, setOverlays] = useState<ReadonlySet<Overlay>>(new Set());
  const toggleOverlay = (o: Overlay) =>
    setOverlays((prev) => {
      const next = new Set(prev);
      if (next.has(o)) next.delete(o);
      else next.add(o);
      return next;
    });
  const closeOverlay = (o: Overlay) =>
    setOverlays((prev) => new Set([...prev].filter((x) => x !== o)));
  // Open classroom widgets in the order they were opened (render order stays stable so a drag is
  // never interrupted) and their stacking order (last = on top).
  const [widgets, setWidgets] = useState<string[]>([]);
  const [stack, setStack] = useState<string[]>([]);
  const raiseWidget = (id: string) =>
    setStack((prev) =>
      prev[prev.length - 1] === id ? prev : [...prev.filter((w) => w !== id), id],
    );
  const openWidget = (id: string) => {
    setWidgets((prev) => (prev.includes(id) ? prev : [...prev, id]));
    raiseWidget(id);
  };
  const [voiceOn, setVoiceOn] = useState(false);
  const closeVoice = useCallback(() => setVoiceOn(false), []);
  /** Run a voice command ("next page", "5 minute timer"…) */
  const runVoice = (c: VoiceCommand) => {
    if (c.id === 'stop-listening') return setVoiceOn(false);
    if (!editable || !engine) return;
    if (c.id === 'next-page') editable.nextPage();
    else if (c.id === 'previous-page') editable.previousPage();
    else if (c.id === 'new-page') editable.addPage();
    else if (c.id === 'undo') editable.undo();
    else if (c.id === 'redo') editable.redo();
    else if (c.id === 'pen' || c.id === 'eraser' || c.id === 'highlighter') engine.setTool(c.id);
    else if (c.id === 'timer') {
      openWidget('timer');
      requestTimer(c.ms ?? 5 * 60_000);
    } else if (c.id === 'pick-name') openWidget('name-picker');
    else if (c.id === 'spotlight') toggleOverlay('spotlight');
    else if (c.id === 'graph-paper') toggleGraphPaper();
    else openWidget(c.id);
  };

  const closeWidget = (id: string) => {
    setWidgets((prev) => prev.filter((w) => w !== id));
    setStack((prev) => prev.filter((w) => w !== id));
  };
  const getSurface = useCallback(() => engine?.getRenderSurface() ?? null, [engine]);

  const onCommand = (id: string) => {
    if (id === 'import' || id === 'open-board') fileImport.openPicker();
    else if (FILE_COMMANDS.includes(id)) void fileCommand(id);
    else if (id === 'reveal-card' && engine) insertRevealCard(engine);
    else if (OVERLAYS.includes(id)) toggleOverlay(id as Overlay);
    else if (isClassroomWidget(id)) openWidget(id);
    else if (id === 'mode') setModeDialog(true);
    else if (id === 'language') setLanguageDialog(true);
    else if (id === 'accessibility') setA11yDialog(true);
    else if (id === 'read-aloud') readAloud();
    else if (id === 'install') void install();
    else if (id === 'ink-latency') setLatencyPanel((v) => !v);
    else if (id === 'share') openLive();
    else if (id === 'join') setLiveDialog('join');
    else if (id === 'quiz') setQuizDialog('compose');
    else if (id === 'quiz-reports') setQuizDialog('reports');
    else if (id === 'zones') setZones(true);
    else if (id === 'ruler' || id === 'protractor' || id === 'compass') toggleInstrument(id);
    else if (id === 'graph-paper') toggleGraphPaper();
    else if (id === 'smart-shapes') toggleSmartShapes();
    else if (id === 'voice') setVoiceOn((v) => !v);
    else if (id === 'ink-to-text') setHandwriting(true);
    else if (id === 'type-in-language') setTyping(true);
    else if (id === 'lesson-from-photo') setLessonPhoto(true);
    else if (id === 'attendance') setAttendance(true);
    else if (id === 'board-color') setBoardColorOpen(true);
    else if (id === 'recap' && session)
      setRecapPages(session.allPageScenes().map((s) => textOf(s.elements)));
    else if (id === 'connect-school') setSchoolDialog(true);
    else if (id === 'grapher' || id === 'equation') setStemDialog(id);
    else if (id === 'sticky' || id === 'templates' || id === 'voting') setBusinessPanel(id);
    else if (id === 'record') void (recorder ? stopRecording() : startRecording());
    else if (id === 'lessons') setLessonsDialog(true);
    else if (id === 'search-lessons') setSearchDialog(true);
    else if (id === 'print-cards') setQuizDialog('print');
    else if (id === 'scan-cards') setQuizDialog(scannable ? 'scan' : 'compose');
    else if (id === 'remote') {
      remote.pair();
      setRemoteDialog(true);
    }
  };

  useEffect(() => {
    if (import.meta.env.DEV) window.__boardx = { engine, session };
  }, [engine, session]);

  const menuItems = (): MenuItem[] => {
    if (!engine || !session) return [];
    const state = session.getState();
    const selected = engine.getSelectedIds();
    return [
      {
        id: 'undo',
        label: 'tool.undo',
        icon: 'undo',
        disabled: !state.canUndo,
        onSelect: () => session.undo(),
      },
      {
        id: 'redo',
        label: 'tool.redo',
        icon: 'redo',
        disabled: !state.canRedo,
        onSelect: () => session.redo(),
      },
      {
        id: 'select',
        label: 'tool.select',
        icon: 'select',
        onSelect: () => engine.setTool('select'),
      },
      { id: 'add-page', label: 'pages.add', icon: 'plus', onSelect: () => session.addPage() },
      ...(engine.getSelectedText().trim()
        ? [
            {
              id: 'read-aloud',
              label: 'tool.readAloud' as const,
              icon: 'speaker' as const,
              onSelect: readAloud,
            },
          ]
        : []),
      {
        id: 'delete',
        label: 'menu.deleteSelected',
        icon: 'trash',
        danger: true,
        disabled: selected.length === 0,
        onSelect: () => engine.deleteElements(selected),
      },
    ];
  };

  return (
    <main
      className={`board-root${replaying ? ' is-replaying' : ''}`}
      data-testid="board-root"
      data-engine={engine?.kind ?? 'loading'}
      data-ready={session ? 'true' : 'false'}
    >
      <BoardCanvas onReady={handleReady} graphPaper={initialGraphPaper} />
      {engine && <WetInkLayer engine={engine} />}
      {overlays.has('shade') && <ScreenShade onClose={() => closeOverlay('shade')} />}
      {overlays.has('spotlight') && <Spotlight onClose={() => closeOverlay('spotlight')} />}
      {overlays.has('magnifier') && (
        <Magnifier getSurface={getSurface} onClose={() => closeOverlay('magnifier')} />
      )}
      {widgets.map((id, i) => {
        const def = CLASSROOM_WIDGETS[id];
        return (
          <Widget
            key={id}
            id={id}
            title={def.title}
            icon={def.icon}
            width={def.width}
            initial={widgetStart(def.width, i)}
            onClose={() => closeWidget(id)}
            onFocus={() => raiseWidget(id)}
            zIndex={30 + Math.max(0, stack.indexOf(id))}
          >
            <def.Component />
          </Widget>
        );
      })}
      {session && engine && (
        <Toolbar
          engine={engine}
          session={session}
          tools={modeTools(settings.mode)}
          onCommand={onCommand}
          darkBoard={isDarkColor(boardColor)}
        />
      )}
      {session && <PageStrip session={session} />}
      <GestureFeedback palm={gestures.palm} toast={gestures.toast} />
      <ImportStatus
        dragging={fileImport.dragging}
        progress={fileImport.progress}
        result={fileImport.result}
      />
      {modeDialog && (
        <ModeDialog
          value={settings.mode}
          onChange={(mode) => updateSettings({ mode })}
          onClose={closeModeDialog}
        />
      )}
      {a11yDialog && <AccessibilityDialog onClose={closeA11yDialog} />}
      <AppStatus />
      {latencyPanel && engine && (
        <InkLatencyPanel engine={engine} onClose={() => setLatencyPanel(false)} />
      )}
      {pdfProgress && (
        <div className="bx-import bx-panel" role="status" data-testid="export-progress">
          <strong>{t('export.working', pdfProgress)}</strong>
          <progress max={pdfProgress.total} value={pdfProgress.done} />
        </div>
      )}
      {notice && (
        <div className="bx-toast" role="status" data-testid="notice">
          {t(notice.key, notice.vars)}
        </div>
      )}
      {languageDialog && (
        <LanguageDialog
          value={settings.language}
          second={settings.secondLanguage}
          onChange={chooseLanguage}
          onSecond={(secondLanguage) => {
            updateSettings({ secondLanguage });
            void setSecondLanguage(secondLanguage);
          }}
          onClose={closeLanguageDialog}
        />
      )}
      {classroom && (
        <ClassActivity
          role={classroom.role}
          channel={classroom.channel}
          sync={classroom.sync}
          controls={{
            ...quiz,
            letPhonesAnswer: live ? undefined : openLive,
            scanCards: () => setQuizDialog('scan'),
          }}
          answerKey={quiz.key}
        />
      )}
      {quizDialog === 'compose' && (
        <QuizComposer
          suggestions={lessonQuestions()}
          onStart={(draft) => {
            quiz.start(draft);
            setQuizDialog(null);
          }}
          onReports={() => setQuizDialog('reports')}
          onClose={closeQuizDialog}
        />
      )}
      {quizDialog === 'scan' && hostChannel && (
        <CardScanSession channel={hostChannel} onClose={closeQuizDialog} />
      )}
      {quizDialog === 'print' && <PrintCardsDialog onClose={closeQuizDialog} />}
      {zones && engine && <ZoneBoard engine={engine} onClose={closeZones} />}
      {engine &&
        !replaying &&
        instruments.map((id) => {
          const Tool = INSTRUMENTS[id];
          return <Tool key={id} engine={engine} onClose={() => toggleInstrument(id)} />;
        })}
      {handwriting && engine && <HandwritingDialog engine={engine} onClose={closeHandwriting} />}
      {voiceOn && (
        <VoiceBar uiLanguage={settings.language} onCommand={runVoice} onClose={closeVoice} />
      )}
      {shapeNotice && !replaying && (
        <ShapeToast key={shapeNotice.key} notice={shapeNotice} onUndo={() => session?.undo()} />
      )}
      {stemDialog === 'grapher' && engine && (
        <GrapherDialog engine={engine} onClose={closeStemDialog} />
      )}
      {settings.mode === 'business' && blank && !startDismissed && !replaying && (
        <TemplateStart
          onPick={(id) => {
            setStartDismissed(true);
            if (id !== 'blank') void applyTemplate(id);
          }}
        />
      )}
      {businessPanel === 'templates' && (
        <TemplatesDialog
          onPick={(id) => {
            void applyTemplate(id);
            setBusinessPanel(null);
          }}
          onClose={closeBusinessPanel}
        />
      )}
      {businessPanel === 'sticky' && engine && (
        <StickyComposer engine={engine} onClose={closeBusinessPanel} />
      )}
      {businessPanel === 'voting' && engine && (
        <DotVoting engine={engine} onClose={closeBusinessPanel} />
      )}
      {stemDialog === 'equation' && engine && (
        <EquationDialog engine={engine} onClose={closeStemDialog} />
      )}
      {recorder && <RecordingBadge recorder={recorder} onStop={() => void stopRecording()} />}
      {lessonsDialog && (
        <LessonsDialog
          store={lessonStore}
          recording={!!recorder}
          onRecord={() => void startRecording()}
          onPlay={(l) => {
            setLessonsDialog(false);
            playLesson(l);
          }}
          onShare={setSharingLesson}
          onSearch={() => {
            setLessonsDialog(false);
            setSearchDialog(true);
          }}
          onClose={closeLessonsDialog}
        />
      )}
      {schoolDialog && <SchoolConnectDialog link={panelLink} onClose={closeSchoolDialog} />}
      {typing && engine && (
        <TypeInLanguage engine={engine} uiLanguage={settings.language} onClose={closeTyping} />
      )}
      {attendance && <AttendanceDialog onClose={closeAttendance} />}
      {boardColorOpen && session && (
        <BoardColorDialog
          current={boardColor}
          onPick={(color) => setBoardBackground(session.store, color)}
          onClose={closeBoardColor}
        />
      )}
      {recapPages && (
        <RecapDialog
          pages={recapPages}
          records={quizHistory?.list() ?? []}
          onClose={closeRecap}
          onCopied={() => setNotice('recap.copied')}
        />
      )}
      {lessonPhoto && engine && session && (
        <LessonFromPhoto
          engine={engine}
          session={session}
          uiLanguage={settings.language}
          onClose={closeLessonPhoto}
        />
      )}
      {searchDialog && (
        <SearchDialog
          lessonStore={lessonStore}
          boardPages={boardPages}
          reader={inkReader}
          onOpenPage={(page) => {
            setSearchDialog(false);
            session?.goToIndex(page - 1);
          }}
          onPlay={(l, at) => {
            setSearchDialog(false);
            playLesson(l, at);
          }}
          onClose={closeSearchDialog}
        />
      )}
      {replaying && engine && (
        <ReplayPlayer
          key={replaying.id}
          lesson={replaying}
          startAt={replayAt}
          engine={engine}
          onClose={closeReplay}
          onShare={() => setSharingLesson(replaying)}
        />
      )}
      {sharingLesson && (
        <ShareLessonDialog
          lesson={sharingLesson}
          onClose={closeShareLesson}
          onCopied={() => setNotice('sync.linkCopied')}
        />
      )}
      {quizDialog === 'reports' && quizHistory && (
        <ReportsDialog history={quizHistory} onClose={closeQuizDialog} />
      )}
      {live && (
        <LiveBadge
          room={live}
          sync={sync}
          onOpen={() => setLiveDialog(live.role === 'host' ? 'share' : 'guest')}
        />
      )}
      {joining && live && (
        <div className="bx-import bx-panel" role="status" data-testid="joining">
          <strong>{t('sync.joining', { code: formatCode(live.code) })}</strong>
          <button className="bx-btn bx-btn--text" onClick={() => stopLive('sync.left')}>
            {t('sync.leave')}
          </button>
        </div>
      )}
      {liveDialog === 'share' && live?.role === 'host' && (
        <ShareDialog
          room={live}
          sync={sync}
          onStop={() => stopLive('sync.stopped')}
          onClose={closeLiveDialog}
          onCopied={() => setNotice('sync.linkCopied')}
        />
      )}
      {liveDialog === 'guest' && live?.role === 'guest' && (
        <GuestDialog
          room={live}
          sync={sync}
          onLeave={() => stopLive('sync.left')}
          onClose={closeLiveDialog}
        />
      )}
      {remoteDialog && remote.pairing && (
        <RemoteDialog
          pairing={remote.pairing}
          sync={remote.sync}
          onRenew={remote.renew}
          onTurnOff={() => {
            remote.unpair();
            setRemoteDialog(false);
          }}
          onClose={closeRemoteDialog}
        />
      )}
      {liveDialog === 'join' && (
        <JoinDialog
          onJoin={(code) => {
            join(code);
            setLiveDialog(null);
          }}
          onClose={closeLiveDialog}
        />
      )}
      {session && engine && !settings.onboarded && live?.role !== 'guest' && (
        <Onboarding
          engine={engine}
          session={session}
          mode={settings.mode}
          language={settings.language}
          onMode={(mode) => updateSettings({ mode })}
          onLanguage={chooseLanguage}
          onFinish={() => updateSettings({ onboarded: true })}
        />
      )}
      {gestures.menu && (
        <ContextMenu
          x={gestures.menu.x}
          y={gestures.menu.y}
          items={menuItems()}
          onClose={gestures.closeMenu}
        />
      )}
    </main>
  );
}

/** New widgets open near the middle, each a little lower and to the right of the last. */
function widgetStart(width: number, i: number) {
  return {
    x: Math.round(window.innerWidth / 2 - width / 2 + i * 32),
    y: Math.round(Math.max(16, window.innerHeight * 0.12) + i * 32),
  };
}
