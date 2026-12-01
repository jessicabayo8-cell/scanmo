import { useEffect, useRef, useState } from 'react';
import { AboutPage } from './components/AboutPage';
import { AnswerSheetGenerator } from './components/AnswerSheetGenerator';
import { ClassesView } from './components/ClassesView';
import { FullScreenScanner } from './components/FullScreenScanner';
import { HeaderNav } from './components/HeaderNav';
import { HomeDashboard } from './components/HomeDashboard';
import { LoginPage, PublicUser } from './components/LoginPage';
import { MyAccount } from './components/MyAccount';
import { NewQuizModal, QuizList } from './components/QuizList';
import { QuizMenu } from './components/QuizMenu';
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

  const hydratedRef = useRef(false);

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

  // Load private workspace from server on login (isolated per userId)
  useEffect(() => {
    if (!currentUser) {
      hydratedRef.current = false;
      setStudents([]);
      setResults([]);
      setQuizzes([]);
      return;
    }

    let cancelled = false;
    const fetchSync = async () => {
      try {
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
        setStudents(data.students);
        setResults(data.results);
        setSheetMeta(data.sheetMeta);
        setAnswerKey(data.answerKey);
        setQuizzes(data.quizzes ?? []);
        hydratedRef.current = true;
      } catch {
        // ignore
      }
    };

    void fetchSync();
    return () => { cancelled = true; };
  }, [currentUser?.id]);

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
    try {
      await fetch(`/api/sync?userId=${encodeURIComponent(currentUser.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    } catch {
      // ignore
    }
  };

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

  // ── Results CRUD ───────────────────────────────────────────────────
  const handleSaveResult = (result: SavedScanResult) => {
    setResults((prev) => [result, ...prev]);
    void fetch(`/api/results?userId=${encodeURIComponent(currentUser.id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    }).catch(() => {});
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
          onSaveResult={(r) => handleSaveResult({ ...r, testTitle: globalScanQuiz.name })}
          onReplaceResult={(oldId, newR) =>
            handleReplaceResult(oldId, { ...newR, testTitle: globalScanQuiz.name })
          }
          onUpsertStudent={handleUpsertStudent}
          onExit={() => setGlobalScanOpen(false)}
        />
      )}

      <main className="app-main">
        {/* ── HOME DASHBOARD ── */}
        {effectiveTab === 'home' && (
          <HomeDashboard
            papersChecked={results.length}
            quizzesCount={visibleQuizzes.length}
            studentsCount={students.length}
            needsReviewCount={results.filter((r) => r.status === 'Needs Review').length}
            currentUserName={currentUser.fullName}
            currentUserEmail={currentUser.email}
            onSelectTab={(tab) => { setActiveTab(tab); setSelectedQuiz(null); }}
            onOpenCameraScan={openNavCameraScanner}
          />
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
            results={results}
            students={students}
            onBack={() => setSelectedQuiz(null)}
            onUpdateAnswerKey={handleUpdateAnswerKey}
            onUpdateIncludeOptionE={handleUpdateIncludeOptionE}
            onSaveResult={handleSaveResult}
            onReplaceResult={handleReplaceResult}
            onUpsertStudent={handleUpsertStudent}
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

        {/* ── ACCOUNT TAB ── */}
        {effectiveTab === 'account' && (
          <MyAccount
            currentUser={currentUser}
            licenseExpired={isLicenseExpired}
            onUserUpdated={(updated) => setCurrentUser(updated)}
            onLogout={() => setCurrentUser(null)}
          />
        )}

        {/* ── ABOUT TAB ── */}
        {effectiveTab === 'about' && <AboutPage />}
      </main>
    </div>
  );
}

export default App;
