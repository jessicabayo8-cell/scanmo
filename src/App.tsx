import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { AboutPage } from './components/AboutPage';
import { AnswerSheetGenerator } from './components/AnswerSheetGenerator';
import { ClassesView } from './components/ClassesView';
import { FullScreenScanner } from './components/FullScreenScanner';
import { HeaderNav } from './components/HeaderNav';
import { HomeDashboard } from './components/HomeDashboard';
import { LoginPage, PublicUser } from './components/LoginPage';
import { MobileReportsView } from './components/MobileReportsView';
import { MyAccount } from './components/MyAccount';
import { NewQuizModal, QuizList } from './components/QuizList';
import { QuizMenu } from './components/QuizMenu';
import { StudentOnlineSheet } from './components/StudentOnlineSheet';
import { SAMPLE_STUDENT_ROSTER, StudentRoster } from './components/StudentRoster';
import { createEmptyAnswerKey } from './components/AnswerKeyEditor';
import {
  AnswerKey,
  NavTab,
  Quiz,
  QuestionCount,
  SavedScanResult,
  SheetMetadata,
  StudentRecord,
} from './types';
import {
  enqueuePendingItem,
  flushPendingQueue,
  loadCachedWorkspace,
  loadPendingQueue,
  saveCachedWorkspace,
} from './utils/offlineSync';

const STORAGE_KEY_USER = 'scanmo.currentUser.v3';

function loadSessionUser(): PublicUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USER);
    return raw ? (JSON.parse(raw) as PublicUser) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(loadSessionUser);
  const [activeTab, setActiveTab] = useState<NavTab>('home');

  // ── Multi-quiz state ──────────────────────────────────────────────
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null);
  const [showNewQuizModal, setShowNewQuizModal] = useState(false);

  // ── Global camera scanner overlay ─────────────────────────────────
  const [globalScanOpen, setGlobalScanOpen] = useState(false);
  const [globalScanQuiz, setGlobalScanQuiz] = useState<Quiz | null>(null);

  // ── Shared state ──────────────────────────────────────────────────
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata>({
    testTitle: 'ENG9.Term1.TE.26.27',
    subtitle: '20 Questions • Multiple Choice (A–D)',
    questionCount: 20,
  });
  const [answerKey, setAnswerKey] = useState<AnswerKey>({});
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [results, setResults] = useState<SavedScanResult[]>([]);

  // ── Offline-first network & pending sync state ────────────────────
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncTotal, setSyncTotal] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncDoneMessage, setSyncDoneMessage] = useState<string | null>(null);

  const hydratedRef = useRef(false);
  const syncingRef = useRef(false);

  // Persist session user
  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
      } else {
        localStorage.removeItem(STORAGE_KEY_USER);
      }
    } catch {
      // ignore
    }
  }, [currentUser]);

  // Refresh currentUser from server on mount/login so role, department, and gradeLevel stay up-to-date
  useEffect(() => {
    const userId = currentUser?.id;
    if (!userId) return;
    let cancelled = false;
    fetch('/api/accounts')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { accounts?: PublicUser[] } | null) => {
        if (cancelled || !data?.accounts) return;
        const fresh = data.accounts.find((a) => a.id === userId);
        if (fresh) {
          setCurrentUser((prev) =>
            prev &&
            prev.role === fresh.role &&
            prev.schoolName === fresh.schoolName &&
            prev.department === fresh.department &&
            prev.gradeLevel === fresh.gradeLevel &&
            prev.licenseDuration === fresh.licenseDuration &&
            prev.licenseExpiresAt === fresh.licenseExpiresAt &&
            prev.fullName === fresh.fullName
              ? prev
              : fresh,
          );
        }
      })
      .catch(() => {
        // ignore network error
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  const runSyncNow = useCallback(
    async (userIdOverride?: string) => {
      const uid = userIdOverride ?? currentUser?.id;
      if (!uid || syncingRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const initial = loadPendingQueue(uid).length;
      if (initial === 0) {
        setPendingCount(0);
        return;
      }
      syncingRef.current = true;
      setIsSyncing(true);
      setSyncTotal(initial);
      setPendingCount(initial);
      try {
        const res = await flushPendingQueue(uid, (remaining) => {
          setPendingCount(remaining);
        });
        if (res.synced > 0 && res.remaining === 0) {
          setSyncDoneMessage(
            `All ${res.synced} offline scan${res.synced === 1 ? '' : 's'} uploaded (${res.synced} out of ${initial})!`,
          );
          window.setTimeout(() => setSyncDoneMessage(null), 4500);
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
        setPendingCount(loadPendingQueue(uid).length);
      }
    },
    [currentUser?.id],
  );

  // Track online/offline status & auto-flush pending queue when connection returns
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void runSyncNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [runSyncNow]);

  // Persist local workspace cache whenever state changes while logged in
  useEffect(() => {
    if (!currentUser?.id || !hydratedRef.current) return;
    saveCachedWorkspace(currentUser.id, {
      students,
      results,
      sheetMeta,
      answerKey,
      quizzes,
    });
  }, [answerKey, currentUser?.id, quizzes, results, sheetMeta, students]);

  // Load local offline cache immediately, flush pending items, then sync from server
  useEffect(() => {
    if (!currentUser) {
      hydratedRef.current = false;
      setStudents([]);
      setResults([]);
      setQuizzes([]);
      setPendingCount(0);
      return;
    }

    const cached = loadCachedWorkspace(currentUser.id);
    if (cached) {
      setStudents(cached.students);
      setResults(cached.results);
      setSheetMeta(cached.sheetMeta);
      setAnswerKey(cached.answerKey);
      setQuizzes(cached.quizzes ?? []);
      hydratedRef.current = true;
    }
    setPendingCount(loadPendingQueue(currentUser.id).length);

    let cancelled = false;
    const fetchSync = async () => {
      try {
        // Push any pending offline scans first so server never overwrites local work
        await runSyncNow(currentUser.id);
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;

        const res = await fetch(`/api/sync?userId=${encodeURIComponent(currentUser.id)}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          students: StudentRecord[];
          results: SavedScanResult[];
          sheetMeta: SheetMetadata;
          answerKey: AnswerKey;
          quizzes?: Quiz[];
        };
        if (cancelled) return;

        // Only overwrite local state if queue is empty (all offline work safely synced)
        if (loadPendingQueue(currentUser.id).length === 0) {
          setStudents(data.students);
          setResults(data.results);
          setSheetMeta(data.sheetMeta);
          setAnswerKey(data.answerKey);
          setQuizzes(data.quizzes ?? []);
          saveCachedWorkspace(currentUser.id, {
            students: data.students,
            results: data.results,
            sheetMeta: data.sheetMeta,
            answerKey: data.answerKey,
            quizzes: data.quizzes ?? [],
          });
        }
        hydratedRef.current = true;
      } catch {
        // Offline: keep using local cached workspace
        hydratedRef.current = true;
      }
    };

    void fetchSync();

    const refreshWhenFocused = () => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        !syncingRef.current &&
        loadPendingQueue(currentUser.id).length === 0
      ) {
        void fetchSync();
      }
    };
    window.addEventListener('focus', refreshWhenFocused);
    const pollId = window.setInterval(refreshWhenFocused, 30000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', refreshWhenFocused);
      window.clearInterval(pollId);
    };
  }, [currentUser?.id, runSyncNow]);

  const pushSync = async (
    patch: Partial<{
      students: StudentRecord[];
      results: SavedScanResult[];
      sheetMeta: SheetMetadata;
      answerKey: AnswerKey;
      quizzes: Quiz[];
    }>,
  ) => {
    if (!currentUser) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const next = enqueuePendingItem(currentUser.id, {
        id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'sync_patch',
        patch,
        createdAt: new Date().toISOString(),
      });
      setPendingCount(next.length);
      return;
    }
    try {
      const res = await fetch(`/api/sync?userId=${encodeURIComponent(currentUser.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Sync failed');
    } catch {
      const next = enqueuePendingItem(currentUser.id, {
        id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'sync_patch',
        patch,
        createdAt: new Date().toISOString(),
      });
      setPendingCount(next.length);
    }
  };

  const studentQueryParams = (() => {
    if (typeof window === 'undefined') return null;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('studentQuiz') === '1') {
      const t = (sp.get('t') ?? '').trim();
      const q = (sp.get('q') ?? '').trim();
      if (t && q) return { teacherId: t, quizId: q };
    }
    return null;
  })();

  if (studentQueryParams) {
    return (
      <StudentOnlineSheet
        teacherId={studentQueryParams.teacherId}
        quizId={studentQueryParams.quizId}
      />
    );
  }

  if (!currentUser) {
    return <LoginPage onLoginSuccess={(user) => setCurrentUser(user)} />;
  }

  // Each teacher now has their own private workspace (students, results, quizzes)
  const visibleQuizzes = quizzes;

  // ── Open global camera scanner from nav ────────────────────────────
  const openNavCameraScanner = () => {
    const target: Quiz = selectedQuiz ??
      visibleQuizzes[0] ?? {
        id: 'default-active',
        name: sheetMeta.testTitle || 'Quick Scan Quiz',
        questionCount: sheetMeta.questionCount,
        includeOptionE: Boolean(sheetMeta.includeOptionE),
        department: currentUser.department,
        gradeLevel: currentUser.gradeLevel,
        answerKey,
        createdAt: new Date().toISOString(),
        subtitle: sheetMeta.subtitle,
      };
    setGlobalScanQuiz(target);
    setGlobalScanOpen(true);
  };

  // ── Quiz CRUD ──────────────────────────────────────────────────────
  const handleCreateQuiz = (
    name: string,
    questionCount: QuestionCount,
    includeOptionE: boolean,
    department: string,
    gradeLevel: string,
  ) => {
    const newQuiz: Quiz = {
      id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      questionCount,
      includeOptionE,
      department,
      gradeLevel,
      answerKey: createEmptyAnswerKey(questionCount),
      createdAt: new Date().toISOString(),
      subtitle: `${questionCount} Questions • Multiple Choice (${includeOptionE ? 'A–E' : 'A–D'})`,
    };
    const next = [newQuiz, ...quizzes];
    setQuizzes(next);
    setShowNewQuizModal(false);
    setSelectedQuiz(newQuiz);
    void pushSync({ quizzes: next });
  };

  const handleUpdateIncludeOptionE = (quizId: string, includeOptionE: boolean) => {
    const next = quizzes.map((q) => (q.id === quizId ? { ...q, includeOptionE } : q));
    setQuizzes(next);
    if (selectedQuiz?.id === quizId) {
      setSelectedQuiz((prev) => (prev ? { ...prev, includeOptionE } : prev));
    }
    if (globalScanQuiz?.id === quizId) {
      setGlobalScanQuiz((prev) => (prev ? { ...prev, includeOptionE } : prev));
    }
    void pushSync({ quizzes: next });
  };

  const handleUpdateAnswerKey = (quizId: string, key: AnswerKey) => {
    const next = quizzes.map((q) => (q.id === quizId ? { ...q, answerKey: key } : q));
    setQuizzes(next);
    if (selectedQuiz?.id === quizId) {
      setSelectedQuiz((prev) => (prev ? { ...prev, answerKey: key } : prev));
    }
    // Also update globalScanQuiz if open
    if (globalScanQuiz?.id === quizId) {
      setGlobalScanQuiz((prev) => (prev ? { ...prev, answerKey: key } : prev));
    }
    void pushSync({ quizzes: next });
  };

  const handleDeleteQuiz = (quizId: string) => {
    const next = quizzes.filter((q) => q.id !== quizId);
    setQuizzes(next);
    if (selectedQuiz?.id === quizId) setSelectedQuiz(null);
    void pushSync({ quizzes: next });
  };

  const handleClearResults = (quizId: string) => {
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz) return;
    const next = results.filter((r) => r.testTitle !== quiz.name);
    setResults(next);
    void pushSync({ results: next });
  };

  // ── Results CRUD (offline-safe with pending queue) ─────────────────
  const handleSaveResult = (result: SavedScanResult) => {
    setResults((prev) => [result, ...prev]);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const next = enqueuePendingItem(currentUser.id, {
        id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'save_result',
        result,
        createdAt: new Date().toISOString(),
      });
      setPendingCount(next.length);
      return;
    }
    void fetch(`/api/results?userId=${encodeURIComponent(currentUser.id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    })
      .then((res) => {
        if (!res.ok) throw new Error('Save failed');
      })
      .catch(() => {
        const next = enqueuePendingItem(currentUser.id, {
          id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'save_result',
          result,
          createdAt: new Date().toISOString(),
        });
        setPendingCount(next.length);
      });
  };

  const handleDeleteResult = (id: string) => {
    const next = results.filter((item) => item.id !== id);
    setResults(next);
    void pushSync({ results: next });
  };

  const handleReplaceResult = (oldId: string, newResult: SavedScanResult) => {
    const next = [newResult, ...results.filter((item) => item.id !== oldId)];
    setResults(next);
    void pushSync({ results: next });
  };

  // ── Sheet / answer key (global for Sheets tab) ─────────────────────
  const handleChangeSheetMeta = (next: SheetMetadata) => {
    setSheetMeta(next);
    void pushSync({ sheetMeta: next });
  };

  // ── Students ───────────────────────────────────────────────────────
  const handleChangeStudents = (next: StudentRecord[]) => {
    setStudents(next);
    void pushSync({ students: next });
  };

  const handleUpsertStudent = (student: StudentRecord) => {
    setStudents((prev) => {
      const norm = student.scanmoId.trim().toUpperCase();
      const idx = prev.findIndex((s) => s.scanmoId.trim().toUpperCase() === norm);
      const next = idx >= 0 ? prev.map((s, i) => (i === idx ? student : s)) : [student, ...prev];
      void pushSync({ students: next });
      return next;
    });
  };

  const handleLoadSampleRoster = () => {
    const byId = new Map<string, StudentRecord>();
    for (const s of students) byId.set(s.scanmoId.toUpperCase(), s);
    for (const s of SAMPLE_STUDENT_ROSTER) byId.set(s.scanmoId.toUpperCase(), s);
    const next = Array.from(byId.values()).sort((a, b) => a.scanmoId.localeCompare(b.scanmoId));
    handleChangeStudents(next);
  };

  // ── Nav summary counts & 7-day trial / license expiry check ──────────
  const isLicenseExpired =
    currentUser.role !== 'developer' &&
    currentUser.licenseDuration !== 'lifetime' &&
    Boolean(currentUser.licenseExpiresAt) &&
    new Date(currentUser.licenseExpiresAt as string).getTime() <= Date.now();
  const effectiveTab: NavTab = isLicenseExpired && activeTab !== 'about' ? 'account' : activeTab;

  const questionCount = sheetMeta.questionCount;
  let keyReadyCount = 0;
  for (let q = 1; q <= questionCount; q++) {
    if (answerKey[q]) keyReadyCount++;
  }

  return (
    <div>
      <HeaderNav
        activeTab={effectiveTab}
        onSelectTab={(tab) => {
          setActiveTab(isLicenseExpired && tab !== 'about' ? 'account' : tab);
          setSelectedQuiz(null);
        }}
        onOpenCameraScan={() => {
          if (isLicenseExpired) {
            setActiveTab('account');
            return;
          }
          openNavCameraScanner();
        }}
        questionCount={questionCount}
        keyReadyCount={keyReadyCount}
        studentsCount={students.length}
        resultsCount={results.length}
        currentUserEmail={currentUser.email}
        currentUserName={currentUser.fullName}
        onLogout={() => {
          setGlobalScanOpen(false);
          setSelectedQuiz(null);
          setCurrentUser(null);
        }}
      />

      {/* ── Global full-screen scanner overlay (from nav Camera button) ── */}
      {globalScanOpen && globalScanQuiz && (
        <FullScreenScanner
          questionCount={globalScanQuiz.questionCount}
          includeOptionE={Boolean(globalScanQuiz.includeOptionE)}
          sections={globalScanQuiz.sections}
          answerKey={globalScanQuiz.answerKey}
          testTitle={globalScanQuiz.name}
          students={students}
          existingResults={results}
          isOnline={isOnline}
          pendingCount={pendingCount}
          syncTotal={syncTotal}
          isSyncing={isSyncing}
          onSaveResult={(r) => handleSaveResult({ ...r, testTitle: globalScanQuiz.name })}
          onReplaceResult={(oldId, newR) =>
            handleReplaceResult(oldId, { ...newR, testTitle: globalScanQuiz.name })
          }
          onUpsertStudent={handleUpsertStudent}
          onExit={() => setGlobalScanOpen(false)}
        />
      )}

      {/* ── Offline & Live Pending Sync Bar ("X out of Y uploaded") ── */}
      {(!isOnline || pendingCount > 0 || isSyncing || syncDoneMessage) && (
        <div
          className={`sync-status-banner no-print ${
            syncDoneMessage && !isSyncing && pendingCount === 0
              ? 'sync-done'
              : isOnline
                ? 'sync-online'
                : 'sync-offline'
          }`}
        >
          <div className="sync-status-inner" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.45rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                {isSyncing ? (
                  <RefreshCw size={16} className="spin-icon" />
                ) : syncDoneMessage && pendingCount === 0 ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <WifiOff size={16} />
                )}
                <span>
                  {isSyncing && syncTotal > 0
                    ? `Uploading offline scans: ${Math.max(0, syncTotal - pendingCount)} out of ${syncTotal} uploaded (${pendingCount} left)`
                    : syncDoneMessage && pendingCount === 0
                      ? syncDoneMessage
                      : !isOnline
                        ? `Offline Mode — ${pendingCount} scan${pendingCount === 1 ? '' : 's'} saved locally (auto-syncs when online)`
                        : `${pendingCount} offline scan${pendingCount === 1 ? '' : 's'} ready to upload`}
                </span>
              </div>
              {isOnline && pendingCount > 0 && !isSyncing && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#ffffff', color: '#14532d', fontWeight: 700 }}
                  onClick={() => void runSyncNow()}
                >
                  <RefreshCw size={14} />
                  <span>Sync Now ({pendingCount})</span>
                </button>
              )}
            </div>

            {isSyncing && syncTotal > 0 && (
              <div className="sync-progress-track" aria-label="Upload progress">
                <div
                  className="sync-progress-fill"
                  style={{
                    width: `${Math.min(100, Math.round((Math.max(0, syncTotal - pendingCount) / syncTotal) * 100))}%`,
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      <main className="app-main">
        {/* ── HOME DASHBOARD ── */}
        {effectiveTab === 'home' && (
          <>
            <HomeDashboard
              papersChecked={results.length}
              quizzesCount={visibleQuizzes.length}
              classesCount={
                new Set(
                  students
                    .map((s) => (s.quizClass || `${s.gradeLevel} - ${s.section}`).trim())
                    .filter(Boolean)
                ).size
              }
              studentsCount={students.length}
              needsReviewCount={results.filter((r) => r.status === 'Needs Review').length}
              quizzes={visibleQuizzes}
              currentUserName={currentUser.fullName}
              currentUserEmail={currentUser.email}
              onSelectTab={(tab) => { setActiveTab(tab); setSelectedQuiz(null); }}
              onOpenCameraScan={openNavCameraScanner}
              onScanQuiz={(quizId) => {
                if (isLicenseExpired) {
                  setActiveTab('account');
                  return;
                }
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) {
                  setGlobalScanQuiz(target);
                  setGlobalScanOpen(true);
                }
              }}
              onDownloadQuizSheet={(quizId) => {
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) {
                  handleChangeSheetMeta({
                    ...sheetMeta,
                    testTitle: target.name,
                    questionCount: target.questionCount,
                    includeOptionE: Boolean(target.includeOptionE),
                    subject: target.subject ?? sheetMeta.subject,
                  });
                }
                setActiveTab('sheets');
                setSelectedQuiz(null);
              }}
              onCopyStudentLink={(quizId) => {
                if (typeof window === 'undefined') return;
                const url = `${window.location.origin}/?studentQuiz=1&t=${encodeURIComponent(currentUser.id)}&q=${encodeURIComponent(quizId)}`;
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(url);
                  setSyncDoneMessage('Student online answer sheet link copied!');
                  window.setTimeout(() => setSyncDoneMessage(null), 3500);
                } else {
                  window.prompt('Copy this student answer sheet link:', url);
                }
              }}
              onEditQuizKey={(quizId) => {
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) {
                  setSelectedQuiz(target);
                  setActiveTab('quizzes');
                }
              }}
              onDeleteQuiz={handleDeleteQuiz}
              onCreateQuiz={() => setShowNewQuizModal(true)}
            />
            {showNewQuizModal && (
              <NewQuizModal
                currentUser={currentUser}
                onClose={() => setShowNewQuizModal(false)}
                onCreate={handleCreateQuiz}
              />
            )}
          </>
        )}

        {/* ── QUIZZES TAB ── */}
        {effectiveTab === 'quizzes' && !selectedQuiz && (
          <>
            <QuizList
              quizzes={visibleQuizzes}
              results={results}
              currentUser={currentUser}
              onSelectQuiz={(q) => setSelectedQuiz(q)}
              onCreateQuiz={() => setShowNewQuizModal(true)}
            />
            {showNewQuizModal && (
              <NewQuizModal
                currentUser={currentUser}
                onClose={() => setShowNewQuizModal(false)}
                onCreate={handleCreateQuiz}
              />
            )}
          </>
        )}

        {effectiveTab === 'quizzes' && selectedQuiz && (
          <QuizMenu
            quiz={selectedQuiz}
            teacherId={currentUser.id}
            results={results}
            students={students}
            onBack={() => setSelectedQuiz(null)}
            onUpdateAnswerKey={handleUpdateAnswerKey}
            onUpdateIncludeOptionE={handleUpdateIncludeOptionE}
            onSaveResult={handleSaveResult}
            onReplaceResult={handleReplaceResult}
            onUpsertStudent={handleUpsertStudent}
            isOnline={isOnline}
            pendingCount={pendingCount}
            isSyncing={isSyncing}
            onDeleteResult={handleDeleteResult}
            onClearResults={handleClearResults}
            onDeleteQuiz={handleDeleteQuiz}
            onLoadSampleRoster={handleLoadSampleRoster}
          />
        )}

        {/* ── CLASSES TAB ── */}
        {effectiveTab === 'classes' && (
          <ClassesView
            students={students}
            results={results}
            questionCount={questionCount}
            quizName={sheetMeta.testTitle}
            answerKey={answerKey}
            onGoToStudents={() => setActiveTab('students')}
            onOpenCameraScan={openNavCameraScanner}
            onDeleteClass={(quizClass) => {
              const nextStudents = students.filter(
                (s) => (s.quizClass || s.section || 'Unassigned') !== quizClass,
              );
              const nextResults = results.filter(
                (r) => (r.quizClass || r.section || 'Unassigned') !== quizClass,
              );
              setStudents(nextStudents);
              setResults(nextResults);
              void pushSync({ students: nextStudents, results: nextResults });
            }}
          />
        )}

        {/* ── STUDENTS TAB ── */}
        {effectiveTab === 'students' && (
          <StudentRoster students={students} onChangeStudents={handleChangeStudents} />
        )}

        {/* ── ANSWER SHEETS TAB ── */}
        {effectiveTab === 'sheets' && (
          <AnswerSheetGenerator metadata={sheetMeta} onChangeMetadata={handleChangeSheetMeta} />
        )}

        {/* ── MOBILE REPORTS TAB ── */}
        {effectiveTab === 'reports' && (
          <MobileReportsView
            results={results}
            onOpenQuizResults={(testTitle) => {
              const found = visibleQuizzes.find((q) => q.name === testTitle);
              if (found) {
                setSelectedQuiz(found);
              }
              setActiveTab('quizzes');
            }}
          />
        )}

        {/* ── ACCOUNT TAB ── */}
        {effectiveTab === 'account' && (
          <MyAccount
            currentUser={currentUser}
            licenseExpired={isLicenseExpired}
            onUserUpdated={(updated) => setCurrentUser(updated)}
            onLogout={() => setCurrentUser(null)}
          />
        )}

        {/* ── ABOUT TAB (Desktop / Laptop only) ── */}
        {effectiveTab === 'about' && (
          <div className="desktop-only-about">
            <AboutPage />
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
