import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  KeyRound,
  LogOut,
  Mail,
  Megaphone,
  MessageCircle,
  Plus,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  DEPARTMENT_OPTIONS,
  GRADE_LEVEL_OPTIONS,
  LicenseCodeRecord,
  LicenseDuration,
} from '../config/accounts';
import { AdminAnnouncement } from './AnnouncementModal';
import { PublicUser } from './LoginPage';
import {
  AnswerKey,
  EcrSectionLink,
  Quiz,
  SavedScanResult,
  SheetMetadata,
  StudentRecord,
} from '../types';
import {
  autoSaveBackupToConnectedFolder,
  autoSaveCapturedSheetToConnectedFolder,
  autoSaveStudentsToConnectedFolder,
  connectDeviceFolder,
  disconnectDeviceFolder,
  exportLocalSheetsToFolder,
  getConnectedDeviceFolderInfo,
  getLocalSheetStorageStats,
  isDeviceFolderApiSupported,
  requestPersistentStoragePermission,
} from '../utils/localSheetDb';

export interface WorkspaceBackupPayload {
  version: 1;
  updatedAt: string;
  userId: string;
  userEmail: string;
  students: StudentRecord[];
  results: SavedScanResult[];
  sheetMeta: SheetMetadata;
  answerKey: AnswerKey;
  quizzes: Quiz[];
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, EcrSectionLink>;
}

const ADMIN_MESSENGER_URL = 'https://messenger.com/t/ramdy0922';
const ADMIN_EMAIL = 'teachertechsolution@gmail.com';

interface MyAccountProps {
  currentUser: PublicUser;
  licenseExpired?: boolean;
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, EcrSectionLink>;
  sections?: string[];
  onSaveEcrLinks?: (links: {
    ecrSheetUrl: string;
    ecrScriptUrl: string;
    ecrSectionLinks?: Record<string, EcrSectionLink>;
  }) => void;
  onUserUpdated?: (user: PublicUser) => void;
  onLogout: () => void;
  workspaceData?: WorkspaceBackupPayload;
  onRestoreWorkspace?: (payload: WorkspaceBackupPayload) => void;
}

function formatLicenseDuration(duration?: LicenseDuration): string {
  if (duration === 'trial') return '14-Day Free Trial (Weekdays Only)';
  if (duration === '1m') return '1 Month';
  if (duration === '3m') return '3 Months';
  if (duration === '1y') return '1 Year';
  if (duration === 'lifetime') return 'Lifetime';
  return '14-Day Free Trial (Weekdays Only)';
}

function countWeekdaysRemaining(expiresAt: Date): number {
  const now = new Date();
  if (expiresAt.getTime() <= now.getTime()) return 0;
  const cur = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(expiresAt.getFullYear(), expiresAt.getMonth(), expiresAt.getDate());
  let weekdays = 0;
  while (cur.getTime() < end.getTime()) {
    cur.setDate(cur.getDate() + 1);
    const day = cur.getDay();
    if (day !== 0 && day !== 6) weekdays += 1;
  }
  return Math.max(1, weekdays);
}

function formatLicenseStatusText(user: PublicUser): string {
  if (user.role === 'developer' || user.licenseDuration === 'lifetime') {
    return 'Active — Lifetime Access';
  }
  if (!user.licenseDuration && !user.licenseExpiresAt) {
    return 'Standard Account (No Expiry)';
  }
  if (user.licenseExpiresAt) {
    const exp = new Date(user.licenseExpiresAt);
    const diffMs = exp.getTime() - Date.now();
    const active = diffMs > 0;
    const formatted = exp.toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    if (!active) {
      return `${formatLicenseDuration(user.licenseDuration)} Ended (${formatted})`;
    }
    if (user.licenseDuration === 'trial') {
      const weekdaysLeft = countWeekdaysRemaining(exp);
      return `14-Day Free Trial (${weekdaysLeft} weekday${weekdaysLeft === 1 ? '' : 's'} left • Sat/Sun excluded • Ends ${formatted})`;
    }
    return `Active (${formatLicenseDuration(user.licenseDuration)}) • Ends ${formatted}`;
  }
  return `Active (${formatLicenseDuration(user.licenseDuration)})`;
}

export function MyAccount({
  currentUser,
  licenseExpired = false,
  ecrSheetUrl: syncedSheetUrl = '',
  ecrScriptUrl: syncedScriptUrl = '',
  ecrSectionLinks: syncedSectionLinks = {},
  sections = [],
  onSaveEcrLinks,
  onUserUpdated,
  onLogout,
  workspaceData,
  onRestoreWorkspace,
}: MyAccountProps) {
  const [accounts, setAccounts] = useState<PublicUser[]>([]);
  const [licenses, setLicenses] = useState<LicenseCodeRecord[]>([]);
  const [newLicenseDuration, setNewLicenseDuration] = useState<LicenseDuration>('1m');
  const [generatingLicense, setGeneratingLicense] = useState(false);
  const [licenseGenMsg, setLicenseGenMsg] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // Teacher redeem state
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);

  const ecrSheetKey = `keypop.ecrSheetUrl.${currentUser.id}`;
  const ecrScriptKey = `keypop.ecrUrl.${currentUser.id}`;
  const ecrSectionLinksKey = `keypop.ecrSectionLinks.${currentUser.id}`;

  const [ecrSectionLinks, setEcrSectionLinks] = useState<Record<string, EcrSectionLink>>(() => {
    if (Object.keys(syncedSectionLinks).length > 0) return syncedSectionLinks;
    try {
      const raw = localStorage.getItem(ecrSectionLinksKey);
      return raw ? (JSON.parse(raw) as Record<string, EcrSectionLink>) : {};
    } catch {
      return {};
    }
  });
  const [selectedEcrSection, setSelectedEcrSection] = useState<string>('__default__');

  const [ecrSheetUrl, setEcrSheetUrl] = useState<string>(() => {
    if (syncedSheetUrl) return syncedSheetUrl;
    try {
      return localStorage.getItem(ecrSheetKey) ?? '';
    } catch {
      return '';
    }
  });
  const [ecrScriptUrl, setEcrScriptUrl] = useState<string>(() => {
    if (syncedScriptUrl) return syncedScriptUrl;
    try {
      return localStorage.getItem(ecrScriptKey) ?? '';
    } catch {
      return '';
    }
  });
  const [ecrSavedToast, setEcrSavedToast] = useState(false);

  // Device Local Storage & 1-click Backup/Restore state
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [localBusy, setLocalBusy] = useState<'folder' | 'export' | 'import' | null>(null);
  const [localStatusMsg, setLocalStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [localStats, setLocalStats] = useState<{ count: number; approxMb: string }>({
    count: 0,
    approxMb: '0.00',
  });
  const [connectedFolder, setConnectedFolder] = useState<{ connected: boolean; folderName: string }>({
    connected: false,
    folderName: '',
  });
  const folderApiSupported = isDeviceFolderApiSupported();

  const refreshLocalStats = useCallback(async () => {
    const [stats, folderInfo] = await Promise.all([
      getLocalSheetStorageStats(currentUser.id),
      getConnectedDeviceFolderInfo(currentUser.id),
    ]);
    setLocalStats(stats);
    setConnectedFolder(folderInfo);
  }, [currentUser.id]);

  const handleConnectFolder = async () => {
    setLocalBusy('folder');
    setLocalStatusMsg(null);
    try {
      const info = await connectDeviceFolder(currentUser.id);
      setConnectedFolder({ connected: true, folderName: info.folderName });
      if (workspaceData) {
        void autoSaveStudentsToConnectedFolder(currentUser.id, workspaceData.students);
        void autoSaveBackupToConnectedFolder(currentUser.id, workspaceData);
        for (const r of workspaceData.results) {
          if (r.capturedImageUrl) {
            void autoSaveCapturedSheetToConnectedFolder(currentUser.id, r);
          }
        }
      }
      setLocalStatusMsg({
        type: 'ok',
        text: `Connected "${info.folderName}"! Created KeyPop/Students, KeyPop/Scanned Sheets, and KeyPop/Backups — new scans & students will auto-save here.`,
      });
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setLocalStatusMsg({
          type: 'err',
          text: err instanceof Error ? err.message : 'Could not connect device folder.',
        });
      }
    } finally {
      setLocalBusy(null);
    }
  };

  const handleDisconnectFolder = async () => {
    await disconnectDeviceFolder(currentUser.id);
    setConnectedFolder({ connected: false, folderName: '' });
    setLocalStatusMsg({
      type: 'ok',
      text: 'Disconnected device folder. Scanned sheets still auto-save in IndexedDB.',
    });
  };

  useEffect(() => {
    void refreshLocalStats();
  }, [refreshLocalStats, workspaceData?.results?.length]);

  const handleSaveLocalFolder = async () => {
    setLocalBusy('folder');
    setLocalStatusMsg(null);
    try {
      const res = await exportLocalSheetsToFolder(
        currentUser.id,
        workspaceData?.results ?? [],
      );
      if (res.savedCount === 0) {
        setLocalStatusMsg({
          type: 'err',
          text: 'No captured answer sheet images found yet. Scan a paper first!',
        });
      } else if (res.mode === 'folder') {
        setLocalStatusMsg({
          type: 'ok',
          text: `Saved ${res.savedCount} scanned answer sheet(s) into "KeyPop Scanned Sheets" folder on your device!`,
        });
      } else {
        setLocalStatusMsg({
          type: 'ok',
          text: `Downloaded backup file with ${res.savedCount} scanned answer sheet(s).`,
        });
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setLocalStatusMsg({
          type: 'err',
          text: err instanceof Error ? err.message : 'Could not save sheets locally.',
        });
      }
    } finally {
      setLocalBusy(null);
    }
  };

  const handleExportFullBackup = () => {
    if (!workspaceData) return;
    setLocalBusy('export');
    setLocalStatusMsg(null);
    try {
      const json = JSON.stringify(
        { ...workspaceData, updatedAt: new Date().toISOString() },
        null,
        2,
      );
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KeyPop-Backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setLocalStatusMsg({
        type: 'ok',
        text: `Downloaded full local backup (${workspaceData.students.length} students, ${workspaceData.quizzes.length} quizzes, ${workspaceData.results.length} scans).`,
      });
    } catch {
      setLocalStatusMsg({ type: 'err', text: 'Could not export backup file.' });
    } finally {
      setLocalBusy(null);
    }
  };

  const handleImportFullBackup = async (file: File) => {
    if (!onRestoreWorkspace) return;
    setLocalBusy('import');
    setLocalStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as WorkspaceBackupPayload;
      if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.results)) {
        throw new Error('Invalid KeyPop backup file.');
      }
      onRestoreWorkspace(parsed);
      setLocalStatusMsg({
        type: 'ok',
        text: `Restored ${parsed.students.length} students, ${parsed.quizzes?.length ?? 0} quizzes, and ${parsed.results.length} scanned sheets!`,
      });
    } catch (err) {
      setLocalStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not read backup file.',
      });
    } finally {
      setLocalBusy(null);
      if (backupFileInputRef.current) backupFileInputRef.current.value = '';
    }
  };

  const sectionOptions = Array.from(
    new Set([...sections, ...Object.keys(ecrSectionLinks)]),
  )
    .filter(Boolean)
    .sort();

  const handleSelectEcrSection = (sec: string) => {
    setSelectedEcrSection(sec);
    if (sec === '__default__') {
      setEcrSheetUrl(syncedSheetUrl || (localStorage.getItem(ecrSheetKey) ?? ''));
      setEcrScriptUrl(syncedScriptUrl || (localStorage.getItem(ecrScriptKey) ?? ''));
    } else {
      const entry = ecrSectionLinks[sec];
      setEcrSheetUrl(entry?.sheetUrl ?? '');
      setEcrScriptUrl(entry?.scriptUrl ?? '');
    }
  };

  // Keep inputs synced when cloud /api/sync hydrates from another device
  useEffect(() => {
    if (selectedEcrSection === '__default__' && syncedSheetUrl !== undefined && syncedSheetUrl !== '') {
      setEcrSheetUrl(syncedSheetUrl);
    }
  }, [syncedSheetUrl, selectedEcrSection]);

  useEffect(() => {
    if (selectedEcrSection === '__default__' && syncedScriptUrl !== undefined && syncedScriptUrl !== '') {
      setEcrScriptUrl(syncedScriptUrl);
    }
  }, [syncedScriptUrl, selectedEcrSection]);

  useEffect(() => {
    if (Object.keys(syncedSectionLinks).length > 0) {
      setEcrSectionLinks(syncedSectionLinks);
      if (selectedEcrSection !== '__default__') {
        const entry = syncedSectionLinks[selectedEcrSection];
        if (entry) {
          setEcrSheetUrl(entry.sheetUrl ?? '');
          setEcrScriptUrl(entry.scriptUrl ?? '');
        }
      }
    }
  }, [syncedSectionLinks, selectedEcrSection]);

  const handleSaveEcrLinks = (e: FormEvent) => {
    e.preventDefault();
    const cleanSheet = ecrSheetUrl.trim();
    const cleanScript = ecrScriptUrl.trim();

    if (selectedEcrSection === '__default__') {
      try {
        localStorage.setItem(ecrSheetKey, cleanSheet);
        localStorage.setItem(ecrScriptKey, cleanScript);
      } catch {
        // ignore
      }
      onSaveEcrLinks?.({
        ecrSheetUrl: cleanSheet,
        ecrScriptUrl: cleanScript,
        ecrSectionLinks,
      });
    } else {
      const nextMap = { ...ecrSectionLinks };
      if (!cleanSheet && !cleanScript) {
        delete nextMap[selectedEcrSection];
      } else {
        nextMap[selectedEcrSection] = { sheetUrl: cleanSheet, scriptUrl: cleanScript };
      }
      setEcrSectionLinks(nextMap);
      try {
        localStorage.setItem(ecrSectionLinksKey, JSON.stringify(nextMap));
      } catch {
        // ignore
      }
      onSaveEcrLinks?.({
        ecrSheetUrl: syncedSheetUrl || (localStorage.getItem(ecrSheetKey) ?? ''),
        ecrScriptUrl: syncedScriptUrl || (localStorage.getItem(ecrScriptKey) ?? ''),
        ecrSectionLinks: nextMap,
      });
    }
    setEcrSavedToast(true);
    window.setTimeout(() => setEcrSavedToast(false), 3000);
  };

  const handleRemoveSectionLink = (sec: string) => {
    const nextMap = { ...ecrSectionLinks };
    delete nextMap[sec];
    setEcrSectionLinks(nextMap);
    if (selectedEcrSection === sec) {
      setEcrSheetUrl('');
      setEcrScriptUrl('');
    }
    try {
      localStorage.setItem(ecrSectionLinksKey, JSON.stringify(nextMap));
    } catch {
      // ignore
    }
    onSaveEcrLinks?.({
      ecrSheetUrl: syncedSheetUrl || (localStorage.getItem(ecrSheetKey) ?? ''),
      ecrScriptUrl: syncedScriptUrl || (localStorage.getItem(ecrScriptKey) ?? ''),
      ecrSectionLinks: nextMap,
    });
  };
  const [redeemPopup, setRedeemPopup] = useState<{
    code: string;
    durationLabel: string;
    expiresAt?: string | null;
    message: string;
  } | null>(null);

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'teacher' | 'developer'>('teacher');
  const [schoolName, setSchoolName] = useState('');
  const [department, setDepartment] = useState<string>(DEPARTMENT_OPTIONS[0]);
  const [gradeLevel, setGradeLevel] = useState<string>(GRADE_LEVEL_OPTIONS[0]);
  const [assigning, setAssigning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Inline edit state for admin editing a teacher's role/school/dept/grade
  const [editId, setEditId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<'teacher' | 'developer'>('teacher');
  const [editSchool, setEditSchool] = useState('');
  const [editDept, setEditDept] = useState<string>(DEPARTMENT_OPTIONS[0]);
  const [editGrade, setEditGrade] = useState<string>(GRADE_LEVEL_OPTIONS[0]);

  // Collapsible list toggles so the page isn't overwhelmed
  const [showAccountsList, setShowAccountsList] = useState(false);
  const [showLicensesList, setShowLicensesList] = useState(false);
  const [accountSearch, setAccountSearch] = useState('');
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBadge, setAnnBadge] = useState('Limited Promo');
  const [annBody, setAnnBody] = useState('');
  const [annBusy, setAnnBusy] = useState(false);
  const [annMsg, setAnnMsg] = useState<string | null>(null);

  const isAdmin = currentUser.role === 'developer';

  const loadAccounts = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/accounts');
      if (!res.ok) return;
      const data = (await res.json()) as { accounts?: PublicUser[] };
      if (data.accounts) setAccounts(data.accounts);
    } catch {
      // Ignore network error
    }
  }, [isAdmin]);

  const loadLicenses = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/licenses');
      if (!res.ok) return;
      const data = (await res.json()) as { licenses?: LicenseCodeRecord[] };
      if (data.licenses) setLicenses(data.licenses);
    } catch {
      // Ignore
    }
  }, [isAdmin]);

  const loadAnnouncements = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/announcements');
      if (!res.ok) return;
      const data = (await res.json()) as { announcements?: AdminAnnouncement[] };
      if (data.announcements) setAnnouncements(data.announcements);
    } catch {
      // Ignore
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAccounts();
    void loadLicenses();
    void loadAnnouncements();
  }, [loadAccounts, loadLicenses, loadAnnouncements]);

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) {
      setAnnMsg('Please enter both a title and announcement message.');
      return;
    }
    setAnnBusy(true);
    setAnnMsg(null);
    try {
      const res = await fetch('/api/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminUserId: currentUser.id,
          title: annTitle.trim(),
          badgeText: annBadge.trim() || 'Admin Announcement',
          body: annBody.trim(),
          active: true,
        }),
      });
      const data = (await res.json()) as { announcements?: AdminAnnouncement[]; error?: string };
      if (!res.ok) {
        setAnnMsg(data.error ?? 'Could not post announcement.');
        return;
      }
      if (data.announcements) setAnnouncements(data.announcements);
      setAnnTitle('');
      setAnnBody('');
      setAnnMsg('Announcement published! It will appear on all users’ screens when they open KeyPop.');
    } catch {
      setAnnMsg('Cannot reach server to publish announcement.');
    } finally {
      setAnnBusy(false);
    }
  };

  const handleToggleAnnouncement = async (ann: AdminAnnouncement) => {
    try {
      const res = await fetch('/api/announcements', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminUserId: currentUser.id,
          id: ann.id,
          active: !ann.active,
        }),
      });
      const data = (await res.json()) as { announcements?: AdminAnnouncement[] };
      if (res.ok && data.announcements) setAnnouncements(data.announcements);
    } catch {
      // ignore
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      const res = await fetch(
        `/api/announcements?id=${encodeURIComponent(id)}&adminUserId=${encodeURIComponent(currentUser.id)}`,
        { method: 'DELETE' },
      );
      const data = (await res.json()) as { announcements?: AdminAnnouncement[] };
      if (res.ok && data.announcements) setAnnouncements(data.announcements);
    } catch {
      // ignore
    }
  };

  const handleGenerateLicense = async () => {
    if (generatingLicense) return;
    setGeneratingLicense(true);
    setLicenseGenMsg(null);
    try {
      const res = await fetch('/api/licenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          duration: newLicenseDuration,
          createdBy: currentUser.email,
        }),
      });
      const data = (await res.json()) as { license?: LicenseCodeRecord; error?: string };
      if (!res.ok || !data.license) {
        setLicenseGenMsg(data.error ?? 'Could not generate license code.');
        return;
      }
      setLicenses((prev) => [data.license!, ...prev]);
      setShowLicensesList(true);
      setLicenseGenMsg(
        `Generated ${data.license.code} (${formatLicenseDuration(data.license.duration)}) — ready to give to a teacher.`,
      );
    } catch {
      setLicenseGenMsg('Cannot reach server to generate license code.');
    } finally {
      setGeneratingLicense(false);
    }
  };

  const handleDeleteLicense = async (id: string) => {
    const previous = licenses;
    setLicenses((prev) => prev.filter((l) => l.id !== id));
    try {
      const res = await fetch(`/api/licenses/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) setLicenses(previous);
    } catch {
      setLicenses(previous);
    }
  };

  const handleCopyCode = async (lic: LicenseCodeRecord) => {
    try {
      await navigator.clipboard.writeText(lic.code);
      setCopiedCodeId(lic.id);
      window.setTimeout(() => setCopiedCodeId(null), 1800);
    } catch {
      // Ignore clipboard fallback
    }
  };

  const handleRedeem = async (e: FormEvent) => {
    e.preventDefault();
    setRedeemError(null);
    const cleaned = redeemCode.trim().toUpperCase();
    if (!cleaned) {
      setRedeemError('Please enter a license code (e.g. SM-XXXX-XXXX).');
      return;
    }

    setRedeeming(true);
    try {
      const res = await fetch('/api/licenses/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleaned, userId: currentUser.id }),
      });
      const data = (await res.json()) as {
        user?: PublicUser;
        license?: LicenseCodeRecord;
        durationLabel?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.user || !data.license) {
        setRedeemError(data.error ?? 'Could not redeem license code.');
        return;
      }

      onUserUpdated?.(data.user);
      setRedeemCode('');
      setRedeemPopup({
        code: data.license.code,
        durationLabel: data.durationLabel ?? formatLicenseDuration(data.license.duration),
        expiresAt: data.user.licenseExpiresAt,
        message:
          data.message ??
          `This License Code (${data.license.code}) is good for ${formatLicenseDuration(data.license.duration)} and cannot be used again once redeemed.`,
      });
      if (isAdmin) {
        await loadLicenses();
        await loadAccounts();
      }
    } catch {
      setRedeemError('Cannot reach KeyPop server. Please try again.');
    } finally {
      setRedeeming(false);
    }
  };

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    if (assigning) return;
    const normEmail = email.trim().toLowerCase();
    if (!normEmail || !password || !fullName.trim()) return;

    setAssigning(true);
    setMsg(null);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normEmail,
          password,
          fullName: fullName.trim(),
          role,
          schoolName: schoolName.trim() || undefined,
          department: role === 'teacher' ? department : undefined,
          gradeLevel: role === 'teacher' ? gradeLevel : undefined,
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setMsg(data.error || 'Failed to assign account.');
        return;
      }

      setAccounts((prev) => [...prev, data.user!]);
      setEmail('');
      setFullName('');
      setPassword('');
      setSchoolName('');
      setMsg(`Assigned account "${normEmail}" — works on all devices immediately.`);
    } catch {
      setMsg('Cannot reach server to assign account.');
    } finally {
      setAssigning(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await fetch(`/api/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadAccounts();
    } catch {
      // Ignore
    }
  };

  const startEdit = (acct: PublicUser) => {
    setEditId(acct.id);
    setEditRole(acct.role as 'teacher' | 'developer');
    setEditSchool(acct.schoolName ?? '');
    setEditDept(acct.department ?? DEPARTMENT_OPTIONS[0]);
    setEditGrade(acct.gradeLevel ?? GRADE_LEVEL_OPTIONS[0]);
  };

  const cancelEdit = () => setEditId(null);

  const saveEdit = async (id: string) => {
    try {
      const res = await fetch(`/api/accounts/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: editRole,
          schoolName: editSchool.trim(),
          department: editRole === 'teacher' ? editDept : '',
          gradeLevel: editRole === 'teacher' ? editGrade : '',
        }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setMsg(data.error ?? 'Failed to update account.');
        return;
      }
      setEditId(null);
      await loadAccounts();
      setMsg('Account updated successfully.');
    } catch {
      setMsg('Cannot reach server.');
    }
  };

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">My Account</h1>
          <p className="section-desc">
            Manage your KeyPop teacher session{isAdmin ? ' and assigned login accounts' : ''}.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onLogout}>
          <LogOut size={16} />
          <span>Logout</span>
        </button>
      </div>

      {licenseExpired && (
        <div
          className="card"
          style={{
            background: '#fef2f2',
            color: '#7f1d1d',
            border: '1.5px solid #fecaca',
            marginBottom: '1.15rem',
            padding: '1rem 1.15rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
            <AlertCircle size={20} style={{ flexShrink: 0, marginTop: 2, color: '#b91c1c' }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 800, fontSize: '0.98rem', color: '#991b1b', marginBottom: '0.3rem' }}>
                Thank You for Using KeyPop! Your 14-Day Free Trial Has Ended
              </div>
              <p style={{ margin: '0 0 0.5rem', fontSize: '0.86rem', lineHeight: 1.5, color: '#7f1d1d' }}>
                Your 14-day weekday trial (Saturdays &amp; Sundays excluded) has now concluded, so
                scanning and exam tools are temporarily paused.{' '}
                <strong>
                  Please rest assured that your account and all your saved quizzes, classes, student
                  rosters, and scanned results are safely preserved and have not been deleted.
                </strong>
              </p>
              <p style={{ margin: '0 0 0.7rem', fontSize: '0.85rem', lineHeight: 1.45, color: '#7f1d1d' }}>
                To continue using KeyPop, kindly message the developer (<strong>Sir Randy</strong>)
                to request an activation code (<strong>1 Month, 3 Months, 1 Year, or Lifetime</strong>),
                then enter it in the <strong>Redeem License Code</strong> box below.
              </p>
              <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                <a
                  href={ADMIN_MESSENGER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <MessageCircle size={15} />
                  <span>Messenger (Sir Randy)</span>
                </a>
                <a
                  href={`mailto:${ADMIN_EMAIL}?subject=KeyPop%20License%20Code%20Request`}
                  className="btn btn-secondary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <Mail size={15} />
                  <span>{ADMIN_EMAIL}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="account-two-col">
        <div className="card">
          <h2 className="card-title">
            <span>User Information</span>
            <span className="badge badge-blue">{isAdmin ? 'Admin' : 'Teacher'}</span>
          </h2>

          <div className="account-info-list">
            <div className="account-info-row">
              <span>Full Name</span>
              <strong>{currentUser.fullName}</strong>
            </div>
            <div className="account-info-row">
              <span>User Name / Email</span>
              <strong>{currentUser.email}</strong>
            </div>
            <div className="account-info-row">
              <span>School</span>
              <strong>{currentUser.schoolName || (isAdmin ? 'KeyPop Admin' : '—')}</strong>
            </div>
            <div className="account-info-row">
              <span>Department</span>
              <strong>{isAdmin ? 'All Departments (Admin)' : (currentUser.department ?? '—')}</strong>
            </div>
            <div className="account-info-row">
              <span>Grade Level</span>
              <strong>{isAdmin ? 'All Grades (1–12 & College)' : (currentUser.gradeLevel ?? '—')}</strong>
            </div>
            <div className="account-info-row">
              <span>Subscription / License</span>
              <strong>{formatLicenseStatusText(currentUser)}</strong>
            </div>
            <div className="account-info-row">
              <span>Timezone</span>
              <strong>{Intl.DateTimeFormat().resolvedOptions().timeZone}</strong>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '1rem', width: '100%' }}
            onClick={onLogout}
          >
            <LogOut size={15} />
            <span>Logout of KeyPop</span>
          </button>
        </div>

        {/* ── Redeem License Code Card (ZipGrade-style) ── */}
        <div className="card">
          <h2 className="card-title">
            <span>
              <KeyRound size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Redeem License Code
            </span>
            <span className="badge badge-blue">Single-Use</span>
          </h2>
          <p style={{ margin: '0 0 0.9rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            If your KeyPop Administrator gave you a license code (starts with{' '}
            <strong>SM-</strong>), enter it below to activate your account plan. Each code can
            only be redeemed once.
          </p>

          {redeemError && (
            <div
              className="alert-box"
              style={{
                background: 'var(--red-bg)',
                color: 'var(--red-text)',
                border: '1px solid var(--red-border)',
                marginBottom: '0.85rem',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{redeemError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleRedeem(e)} style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 190, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}
              type="text"
              placeholder="SM-1234-ABCD"
              value={redeemCode}
              onChange={(e) => setRedeemCode(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={redeeming}>
              <KeyRound size={15} />
              <span>{redeeming ? 'Redeeming…' : 'Redeem'}</span>
            </button>
          </form>

          <div
            style={{
              marginTop: '1.15rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--border)',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.35rem' }}>
              Need a License Code? Contact Admin Directly
            </div>
            <p style={{ margin: '0 0 0.75rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Message the KeyPop Administrator to request a 1-Month, 3-Month, 1-Year, or Lifetime
              activation code:
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <a
                href={ADMIN_MESSENGER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <MessageCircle size={15} />
                <span>Message on Messenger</span>
              </a>
              <a
                href={`mailto:${ADMIN_EMAIL}?subject=KeyPop%20License%20Code%20Request`}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Mail size={15} />
                <span>{ADMIN_EMAIL}</span>
              </a>
            </div>
          </div>
        </div>

        {/* ── eCR Google Sheet Link Card ── */}
        <div className="card">
          <h2 className="card-title">
            <span>
              <FileSpreadsheet size={16} style={{ verticalAlign: 'middle', marginRight: 6, color: '#15803d' }} />
              eCR Web App URL (Apps Script)
            </span>
            {ecrScriptUrl.trim() ||
            Object.keys(ecrSectionLinks).length > 0 ? (
              <span className="badge badge-blue">
                {Object.keys(ecrSectionLinks).length > 0
                  ? `${Object.keys(ecrSectionLinks).length} Section(s) Linked`
                  : 'Linked'}
              </span>
            ) : (
              <span className="badge badge-amber">Not Linked</span>
            )}
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Choose a <strong>Section</strong> below and paste its <strong>Apps Script Web App URL</strong> (or paste all sections at once below). When you sync scores, KeyPop automatically routes each student&apos;s score to their section&apos;s Web App URL.
          </p>

          <form onSubmit={handleSaveEcrLinks}>
            <div className="field">
              <label htmlFor="acct-ecr-section">Target Section</label>
              <select
                id="acct-ecr-section"
                className="input"
                value={selectedEcrSection}
                onChange={(e) => handleSelectEcrSection(e.target.value)}
              >
                <option value="__default__">Default / Fallback (All Sections)</option>
                {sectionOptions.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec} {ecrSectionLinks[sec]?.sheetUrl || ecrSectionLinks[sec]?.scriptUrl ? '✓ Linked' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="acct-ecr-script">
                Apps Script Web App URL {selectedEcrSection !== '__default__' ? `(${selectedEcrSection})` : '(Default)'}
              </label>
              <input
                id="acct-ecr-script"
                className="input"
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={ecrScriptUrl}
                onChange={(e) => setEcrScriptUrl(e.target.value)}
              />
            </div>

            {ecrSavedToast && (
              <div
                className="alert-box"
                style={{
                  background: '#dcfce7',
                  color: '#14532d',
                  border: '1px solid #86efac',
                  marginBottom: '0.85rem',
                }}
              >
                <CheckCircle2 size={16} />
                <span>eCR link saved! Open any Quiz &rarr; Sync to eCR to push scores.</span>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-primary">
                <Save size={15} />
                <span>
                  {selectedEcrSection === '__default__'
                    ? 'Save Default eCR Link'
                    : `Save Link for ${selectedEcrSection}`}
                </span>
              </button>
              {ecrSheetUrl.trim().startsWith('https://') && (
                <a
                  href={ecrSheetUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                >
                  <ExternalLink size={15} />
                  <span>Open eCR Sheet</span>
                </a>
              )}
            </div>
          </form>

          {sectionOptions.length > 0 && (
            <div style={{ marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#15803d', marginBottom: '0.5rem' }}>
                Bulk Setup — Paste All Section Web App URLs at Once
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {sectionOptions.map((sec) => (
                  <div
                    key={`bulk-${sec}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(110px, 0.35fr) 1fr',
                      gap: '0.5rem',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {sec}
                    </span>
                    <input
                      type="url"
                      className="input"
                      placeholder={`Web App URL for ${sec} (https://script.google.com/...)`}
                      value={ecrSectionLinks[sec]?.scriptUrl ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEcrSectionLinks((prev) => ({
                          ...prev,
                          [sec]: { sheetUrl: prev[sec]?.sheetUrl ?? '', scriptUrl: val },
                        }));
                      }}
                      style={{ fontSize: '0.8rem', padding: '0.38rem 0.6rem' }}
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: '0.6rem' }}
                onClick={() => {
                  const cleaned: Record<string, EcrSectionLink> = {};
                  for (const [k, v] of Object.entries(ecrSectionLinks)) {
                    if (v.sheetUrl?.trim() || v.scriptUrl?.trim()) {
                      cleaned[k] = {
                        sheetUrl: (v.sheetUrl ?? '').trim(),
                        scriptUrl: (v.scriptUrl ?? '').trim(),
                      };
                    }
                  }
                  setEcrSectionLinks(cleaned);
                  try {
                    localStorage.setItem(ecrSectionLinksKey, JSON.stringify(cleaned));
                  } catch {
                    // ignore
                  }
                  onSaveEcrLinks?.({
                    ecrSheetUrl: syncedSheetUrl || (localStorage.getItem(ecrSheetKey) ?? ''),
                    ecrScriptUrl: syncedScriptUrl || (localStorage.getItem(ecrScriptKey) ?? ''),
                    ecrSectionLinks: cleaned,
                  });
                  setEcrSavedToast(true);
                  window.setTimeout(() => setEcrSavedToast(false), 3000);
                }}
              >
                <Save size={14} />
                <span>Save All Section Links</span>
              </button>
            </div>
          )}

          {Object.keys(ecrSectionLinks).length > 0 && (
            <div style={{ marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>
                Linked Sections ({Object.keys(ecrSectionLinks).length}):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {Object.entries(ecrSectionLinks).map(([sec, link]) => (
                  <div
                    key={sec}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      color: '#14532d',
                      borderRadius: 8,
                      padding: '0.25rem 0.5rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectEcrSection(sec)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: 'inherit',
                        font: 'inherit',
                        cursor: 'pointer',
                      }}
                      title={link.sheetUrl || link.scriptUrl || ''}
                    >
                      {sec} ✓
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveSectionLink(sec)}
                      aria-label={`Remove ${sec} eCR link`}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: '#b91c1c',
                        cursor: 'pointer',
                        display: 'inline-flex',
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Device Local Storage & Backup Card ── */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBottom: '0.65rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <HardDrive size={20} style={{ color: '#15803d' }} />
            <h2 className="card-title" style={{ margin: 0 }}>
              Device Local Storage &amp; Backup
            </h2>
          </div>
          <span className="badge badge-blue">Auto-Saved Locally</span>
        </div>

        <p style={{ margin: '0 0 0.9rem', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          All your scanned answer sheets and captured photos are automatically saved locally on this device using <strong>IndexedDB</strong> (zero setup needed). You can also export them into an auto-created <strong>KeyPop Scanned Sheets</strong> folder or download a full backup file anytime.
        </p>

        {/* Local Storage Stats + Save to Folder */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: '0.85rem 1rem',
            marginBottom: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <FolderOpen size={19} style={{ color: '#15803d', flexShrink: 0 }} />
            <div>
              <strong style={{ display: 'block', fontSize: '0.9rem' }}>
                Saved on This Device ({localStats.count} sheet{localStats.count === 1 ? '' : 's'} &bull; {localStats.approxMb} MB)
              </strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {connectedFolder.connected
                  ? `Auto-saving to "${connectedFolder.folderName}/KeyPop/" (Students, Scanned Sheets, Backups)`
                  : 'Works offline & stays on your phone/PC (IndexedDB)'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            {folderApiSupported && !connectedFolder.connected && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={localBusy !== null}
                onClick={() => void handleConnectFolder()}
              >
                <FolderOpen size={15} />
                <span>{localBusy === 'folder' ? 'Connecting…' : 'Connect Device Folder'}</span>
              </button>
            )}
            {folderApiSupported && connectedFolder.connected && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={localBusy !== null}
                onClick={() => void handleDisconnectFolder()}
              >
                <span>Disconnect Folder</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={localBusy !== null}
              onClick={() => {
                void requestPersistentStoragePermission();
                void handleSaveLocalFolder();
              }}
            >
              <FolderOpen size={15} />
              <span>{localBusy === 'folder' ? 'Saving…' : 'Save Sheets to Folder'}</span>
            </button>
          </div>
        </div>

        {/* 1-Click Full Backup Export / Restore */}
        <div
          style={{
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 12,
            padding: '0.9rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ fontSize: '0.84rem', color: '#166534', fontWeight: 700 }}>
            Full Workspace Backup (Students, Quizzes, Keys, Scores &amp; Sheets)
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={localBusy !== null}
              onClick={handleExportFullBackup}
            >
              <Download size={15} />
              <span>{localBusy === 'export' ? 'Exporting…' : 'Download Backup (.json)'}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={localBusy !== null}
              onClick={() => backupFileInputRef.current?.click()}
            >
              <Upload size={15} />
              <span>{localBusy === 'import' ? 'Restoring…' : 'Restore Backup (.json)'}</span>
            </button>
            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFullBackup(file);
              }}
            />
          </div>

          {localStatusMsg && (
            <div
              className="alert-box"
              style={{
                margin: 0,
                background: localStatusMsg.type === 'ok' ? '#dcfce7' : '#fee2e2',
                color: localStatusMsg.type === 'ok' ? '#166534' : '#991b1b',
                border: `1px solid ${localStatusMsg.type === 'ok' ? '#86efac' : '#fca5a5'}`,
              }}
            >
              {localStatusMsg.type === 'ok' ? (
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              ) : (
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
              )}
              <span>{localStatusMsg.text}</span>
            </div>
          )}
        </div>
      </div>

      {/* ── License Redeemed Popup Modal ── */}
      {redeemPopup && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="license-modal-title">
          <div className="modal-card" style={{ maxWidth: 460, textAlign: 'center' }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 999,
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                border: '2px solid var(--accent-border)',
                display: 'grid',
                placeItems: 'center',
                margin: '0 auto 0.9rem',
              }}
            >
              <CheckCircle2 size={28} />
            </div>
            <h2 id="license-modal-title" style={{ margin: '0 0 0.4rem', fontSize: '1.3rem', fontWeight: 800 }}>
              License Code Activated!
            </h2>
            <div className="badge badge-blue" style={{ marginBottom: '0.85rem', fontSize: '0.85rem' }}>
              {redeemPopup.code} &bull; Good for {redeemPopup.durationLabel}
            </div>
            <p style={{ margin: '0 0 0.75rem', fontSize: '0.94rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {redeemPopup.message}
            </p>
            <p style={{ margin: '0 0 1.25rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {redeemPopup.expiresAt
                ? `Valid until: ${new Date(redeemPopup.expiresAt).toLocaleDateString('en-PH', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}`
                : 'Lifetime Access — does not expire.'}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => setRedeemPopup(null)}
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* ── Admin Only: Announcements, License Code Generator & Teacher Assignment ── */}
      {isAdmin && (
        <div className="account-admin-stack" style={{ marginTop: '1.25rem' }}>
          {/* Global Announcement Broadcaster */}
          <div className="card">
            <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
              <span>
                <Megaphone size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Global Announcement &amp; Promos (Admin Only)
              </span>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => {
                  setAnnBadge('Limited Referral Gift');
                  setAnnTitle('Win 1-Month, 3-Month, or 1-Year KeyPop Codes!');
                  setAnnBody(
                    'Special Teacher Promo!\n\nThe first 5 teachers who recruit 5 of their co-teachers or teacher friends to use KeyPop will receive a special gift + FREE 1-Month, 3-Month, or 1-Year License Code!\n\nMessage Sir Randy after your 5 referrals sign up to claim your reward.',
                  );
                }}
              >
                <Sparkles size={13} />
                <span>Fill Sample Promo</span>
              </button>
            </div>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Post any announcement here — it will automatically pop up on every teacher&apos;s screen whenever they open the App or Website (users can dismiss with X for that session).
            </p>

            {annMsg && (
              <div
                className="alert-box"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--accent-border)',
                  marginBottom: '0.85rem',
                }}
              >
                <Megaphone size={15} />
                <span>{annMsg}</span>
              </div>
            )}

            <form onSubmit={(e) => void handlePublishAnnouncement(e)} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem' }}>
                <input
                  type="text"
                  className="input"
                  placeholder="Announcement Title (e.g. Teacher Referral Promo)"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                />
                <input
                  type="text"
                  className="input"
                  placeholder="Badge Tag (e.g. Limited Promo)"
                  value={annBadge}
                  onChange={(e) => setAnnBadge(e.target.value)}
                />
              </div>
              <textarea
                className="input"
                rows={4}
                placeholder="Write any announcement message for all teachers..."
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                style={{ resize: 'vertical', minHeight: 92 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={annBusy}>
                  <Megaphone size={14} />
                  <span>{annBusy ? 'Publishing…' : 'Publish to All Users'}</span>
                </button>
              </div>
            </form>

            {announcements.length > 0 && (
              <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <strong style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  Posted Announcements ({announcements.length})
                </strong>
                {announcements.map((ann) => (
                  <div
                    key={ann.id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      padding: '0.65rem 0.8rem',
                      background: ann.active ? '#f0fdf4' : '#f8fafc',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.65rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.9rem' }}>{ann.title}</strong>
                        <span className={`badge ${ann.active ? 'badge-blue' : 'badge-amber'}`}>
                          {ann.active ? 'Showing to All Users' : 'Hidden'}
                        </span>
                      </div>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#475569', whiteSpace: 'pre-wrap' }}>
                        {ann.body}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => void handleToggleAnnouncement(ann)}
                      >
                        {ann.active ? 'Hide' : 'Show'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-xs"
                        onClick={() => void handleDeleteAnnouncement(ann.id)}
                        title="Delete announcement"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
              <span>
                <Sparkles size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Generate License Codes (Admin Only)
              </span>
              {licenses.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowLicensesList((prev) => !prev)}
                >
                  {showLicensesList
                    ? `Hide Codes (${licenses.length})`
                    : `Show Generated Codes (${licenses.length})`}
                </button>
              )}
            </div>
            <p style={{ margin: '0 0 0.9rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Create single-use license codes for teachers (1 Month, 3 Months, 1 Year, or Lifetime).
              Once redeemed by a teacher, the code cannot be used again.
            </p>

            {licenseGenMsg && (
              <div
                className="alert-box"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--accent-border)',
                  marginBottom: '0.85rem',
                }}
              >
                <KeyRound size={15} />
                <span>{licenseGenMsg}</span>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="input"
                style={{ flex: 1, minWidth: 200, maxWidth: 320 }}
                value={newLicenseDuration}
                onChange={(e) => setNewLicenseDuration(e.target.value as LicenseDuration)}
                aria-label="License Duration"
              >
                <option value="1m">1 Month</option>
                <option value="3m">3 Months</option>
                <option value="1y">1 Year</option>
                <option value="lifetime">Lifetime</option>
              </select>
              <button
                type="button"
                className="btn btn-primary"
                disabled={generatingLicense}
                onClick={() => void handleGenerateLicense()}
              >
                <Plus size={15} />
                <span>{generatingLicense ? 'Generating…' : 'Generate Code'}</span>
              </button>
            </div>

            {showLicensesList && licenses.length > 0 && (
              <div style={{ overflowX: 'auto', marginTop: '1rem' }}>
                <table className="web-data-table">
                  <thead>
                    <tr>
                      <th>License Code</th>
                      <th>Duration</th>
                      <th>Status</th>
                      <th>Created</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {licenses.map((lic) => (
                      <tr key={lic.id}>
                        <td style={{ whiteSpace: 'nowrap', fontFamily: 'monospace', fontSize: '0.95rem' }}>
                          <strong>{lic.code}</strong>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatLicenseDuration(lic.duration)}</td>
                        <td>
                          {lic.redeemedAt ? (
                            <span className="badge badge-neutral">
                              Used by {lic.redeemedByEmail ?? lic.redeemedByName}
                            </span>
                          ) : (
                            <span className="badge badge-blue">Available</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                          {new Date(lic.createdAt).toLocaleDateString()}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                            {!lic.redeemedAt && (
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => void handleCopyCode(lic)}
                                title="Copy code"
                              >
                                <Copy size={13} />
                                <span>{copiedCodeId === lic.id ? 'Copied' : 'Copy'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-danger-ghost btn-sm"
                              onClick={() => void handleDeleteLicense(lic.id)}
                              title="Delete code"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="card-title">
              <span>
                <Shield size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Assign Teacher Accounts (Admin Only)
              </span>
            </h2>

            <p style={{ margin: '0 0 0.9rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Accounts created here are saved to the shared KeyPop server database and work on
              every device (PC &amp; mobile).
            </p>

            {msg && (
              <div
                className="alert-box"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--accent-border)',
                }}
              >
                <User size={15} />
                <span>{msg}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleAssign(e)} className="assign-acct-form">
              <div className="student-mini-grid">
                <div className="field">
                  <label htmlFor="assign-name">Teacher Name</label>
                  <input
                    id="assign-name"
                    className="input"
                    type="text"
                    placeholder="e.g. Mr. Santos"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="assign-role">Role</label>
                  <select
                    id="assign-role"
                    className="input"
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'teacher' | 'developer')}
                  >
                    <option value="teacher">Teacher</option>
                    <option value="developer">Admin</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="assign-email">Email / Username</label>
                  <input
                    id="assign-email"
                    className="input"
                    type="text"
                    placeholder="teacher2@school.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="assign-pass">Assigned Password</label>
                  <input
                    id="assign-pass"
                    className="input"
                    type="text"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                {role === 'teacher' && (
                  <>
                    <div className="field" style={{ gridColumn: '1 / -1' }}>
                      <label htmlFor="assign-school">School Name</label>
                      <input
                        id="assign-school"
                        className="input"
                        type="text"
                        placeholder="e.g. Las Piñas City National High School"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="assign-dept">Department</label>
                      <select
                        id="assign-dept"
                        className="input"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        required
                      >
                        {DEPARTMENT_OPTIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="assign-grade">Grade Level</label>
                      <select
                        id="assign-grade"
                        className="input"
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        required
                      >
                        {GRADE_LEVEL_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={assigning}>
                  <Plus size={14} />
                  <span>{assigning ? 'Creating…' : 'Assign Account'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowAccountsList((prev) => !prev)}
                >
                  <User size={14} />
                  <span>
                    {showAccountsList
                      ? `Hide Registered Accounts (${accounts.length})`
                      : `Show Registered Accounts (${accounts.length})`}
                  </span>
                </button>
              </div>
            </form>

            {showAccountsList && (
              <>
                <div style={{ marginTop: '1rem', maxWidth: 320 }}>
                  <input
                    className="input"
                    type="search"
                    placeholder="Search registered accounts…"
                    value={accountSearch}
                    onChange={(e) => setAccountSearch(e.target.value)}
                  />
                </div>
                <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
                  <table className="results-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email / Username</th>
                        <th>Department / Grade</th>
                        <th>Role</th>
                        <th style={{ textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accounts
                        .filter((acct) => {
                          const q = accountSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            acct.fullName.toLowerCase().includes(q) ||
                            acct.email.toLowerCase().includes(q) ||
                            (acct.schoolName ?? '').toLowerCase().includes(q) ||
                            (acct.department ?? '').toLowerCase().includes(q) ||
                            (acct.gradeLevel ?? '').toLowerCase().includes(q)
                          );
                        })
                        .map((acct) =>
                    editId === acct.id ? (
                      // ── Inline Edit Row ──────────────────────────────────
                      <tr key={acct.id} style={{ background: 'var(--accent-soft)' }}>
                        <td style={{ fontWeight: 700 }}>{acct.fullName}</td>
                        <td className="mono-num" style={{ fontWeight: 500 }}>
                          {acct.email}
                        </td>
                        <td colSpan={2}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <select
                              className="input"
                              style={{ minWidth: 90, padding: '2px 6px', fontSize: '0.8rem' }}
                              value={editRole}
                              onChange={(e) => setEditRole(e.target.value as 'teacher' | 'developer')}
                            >
                              <option value="teacher">Teacher</option>
                              <option value="developer">Admin</option>
                            </select>
                            {editRole === 'teacher' && (
                              <>
                                <input
                                  className="input"
                                  style={{ minWidth: 150, padding: '2px 6px', fontSize: '0.8rem' }}
                                  value={editSchool}
                                  placeholder="School Name"
                                  onChange={(e) => setEditSchool(e.target.value)}
                                />
                                <select
                                  className="input"
                                  style={{ minWidth: 110, padding: '2px 6px', fontSize: '0.8rem' }}
                                  value={editDept}
                                  onChange={(e) => setEditDept(e.target.value)}
                                >
                                  {DEPARTMENT_OPTIONS.map((d) => (
                                    <option key={d} value={d}>{d}</option>
                                  ))}
                                </select>
                                <select
                                  className="input"
                                  style={{ minWidth: 90, padding: '2px 6px', fontSize: '0.8rem' }}
                                  value={editGrade}
                                  onChange={(e) => setEditGrade(e.target.value)}
                                >
                                  {GRADE_LEVEL_OPTIONS.map((g) => (
                                    <option key={g} value={g}>{g}</option>
                                  ))}
                                </select>
                              </>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                              onClick={() => void saveEdit(acct.id)}
                            >
                              <Save size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                              onClick={cancelEdit}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      // ── Normal Row ───────────────────────────────────────
                      <tr key={acct.id}>
                        <td style={{ fontWeight: 700 }}>{acct.fullName}</td>
                        <td className="mono-num" style={{ fontWeight: 500 }}>
                          {acct.email}
                        </td>
                        <td>
                          {acct.role === 'developer' ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>All</span>
                          ) : (
                            <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                              <div>{acct.department || '—'} • {acct.gradeLevel || '—'}</div>
                              {acct.schoolName && (
                                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                                  {acct.schoolName}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-neutral">
                            {acct.role === 'developer' ? 'Admin' : 'Teacher'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                            {acct.id !== currentUser.id && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '4px 8px' }}
                                title="Reset password for this user"
                                onClick={async () => {
                                  const nextPw = window.prompt(
                                    `Enter new password for ${acct.fullName} (${acct.email}) — minimum 6 characters:`,
                                  );
                                  if (!nextPw) return;
                                  if (nextPw.length < 6) {
                                    window.alert('Password must be at least 6 characters.');
                                    return;
                                  }
                                  const res = await fetch(`/api/accounts/${encodeURIComponent(acct.id)}`, {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ newPassword: nextPw }),
                                  });
                                  if (res.ok) {
                                    window.alert(`Password updated for ${acct.email}!`);
                                  } else {
                                    window.alert('Could not update password.');
                                  }
                                }}
                              >
                                <KeyRound size={13} />
                              </button>
                            )}
                            {acct.id !== currentUser.id && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '4px 8px' }}
                                title="Edit role / dept / grade"
                                onClick={() => startEdit(acct)}
                              >
                                <Edit2 size={13} />
                              </button>
                            )}
                            {acct.id !== currentUser.id && (
                              <button
                                type="button"
                                className="btn btn-danger-ghost"
                                onClick={() => void handleDelete(acct.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
              </>
            )}
          </div>
        </div>
        )}
    </section>
  );
}
