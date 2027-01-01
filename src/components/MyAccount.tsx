import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderOpen,
  Gift,
  HardDrive,
  KeyRound,
  LogOut,
  Mail,
  Megaphone,
  MessageCircle,
  Plus,
  RefreshCw,
  Save,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  DEPARTMENT_OPTIONS,
  GRADE_LEVEL_OPTIONS,
  isSuperAdminRole,
  LicenseCodeRecord,
  LicenseDuration,
  UserRole,
} from '../config/accounts';
import { AdminAnnouncement } from './AnnouncementModal';
import { DEFAULT_MAINTENANCE_MESSAGE, MaintenanceInfo } from './MaintenanceModal';
import { KEYPOP_ECR_APPS_SCRIPT } from '../utils/ecrAppsScript';
import { readFileTextSmart } from '../utils/documentParser';
import { PublicUser } from './LoginPage';
import { getUserReferralCode, getUserReferralLink } from '../utils/referral';
import { getBackgroundTurnstileToken } from '../utils/turnstile';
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
  const [copiedAppsScript, setCopiedAppsScript] = useState(false);
  const [showAppsScriptCode, setShowAppsScriptCode] = useState(false);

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
        const msg = 'No captured answer sheet images found yet. Scan a paper first!';
        setLocalStatusMsg({
          type: 'err',
          text: msg,
        });
        window.alert(msg);
      } else if (res.mode === 'folder') {
        const msg = `Saved successfully! ${res.savedCount} scanned answer sheet(s) saved into your device folder.`;
        setLocalStatusMsg({
          type: 'ok',
          text: msg,
        });
        window.alert(msg);
      } else {
        const msg = `Saved successfully! Downloaded backup file with ${res.savedCount} scanned answer sheet(s).`;
        setLocalStatusMsg({
          type: 'ok',
          text: msg,
        });
        window.alert(msg);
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
      const text = await readFileTextSmart(file);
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
  const [editRole, setEditRole] = useState<UserRole>('teacher');
  const [editSchool, setEditSchool] = useState('');
  const [editDept, setEditDept] = useState<string>(DEPARTMENT_OPTIONS[0]);
  const [editGrade, setEditGrade] = useState<string>(GRADE_LEVEL_OPTIONS[0]);

  // Collapsible list toggles so the page isn't overwhelmed
  const [showAccountsList, setShowAccountsList] = useState(false);
  const [showLicensesList, setShowLicensesList] = useState(false);
  const [showEcrSection, setShowEcrSection] = useState(true);
  const [showAssignAccountsSection, setShowAssignAccountsSection] = useState(true);
  const [mobileSection, setMobileSection] = useState<
    'profile' | 'referrals' | 'license' | 'ecr' | 'backup' | 'admin'
  >('profile');
  const [confirmDeleteAcct, setConfirmDeleteAcct] = useState<PublicUser | null>(null);
  const [deletingAcct, setDeletingAcct] = useState(false);
  const [deletedAcctMsg, setDeletedAcctMsg] = useState<string | null>(null);
  const [usageStats, setUsageStats] = useState<{
    totalUsers: number;
    teachersCount: number;
    deptAdminsCount: number;
    superAdminsCount: number;
    activeToday: number;
    activeLast7Days: number;
    activeLast30Days: number;
    totalSchools: number;
    paidUsersCount: number;
    trialUsersCount: number;
    totalLicensesGenerated: number;
    redeemedLicenses: number;
  } | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [dbStatus, setDbStatus] = useState<{
    activeDriver: string;
    tursoConfigured: boolean;
    neonConfigured: boolean;
    redisConfigured?: boolean;
    tursoKeyCount: number | null;
    totalBytes: number;
    metaBytes: number;
    workspaceCount: number;
    workspaceBytes: number;
    legacyBytes: number;
    quotaBytes: number;
    usedPercent: number;
    largestKeys: Array<{ key: string; bytes: number; label: string }>;
    dbError: string | null;
    checkedAt: string;
  } | null>(null);
  const [dbStatusLoading, setDbStatusLoading] = useState(false);
  const [migratingDb, setMigratingDb] = useState(false);
  const [migratingUpstash, setMigratingUpstash] = useState(false);
  const [migrateMsg, setMigrateMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [maintState, setMaintState] = useState<MaintenanceInfo>({
    enabled: false,
    message: DEFAULT_MAINTENANCE_MESSAGE,
  });
  const [maintBusy, setMaintBusy] = useState(false);
  const [maintMsg, setMaintMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [accountSearch, setAccountSearch] = useState('');
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [eosyBackupReminderActive, setEosyBackupReminderActive] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBadge, setAnnBadge] = useState('Limited Promo');
  const [annBody, setAnnBody] = useState('');
  const [annBusy, setAnnBusy] = useState(false);
  const [annMsg, setAnnMsg] = useState<string | null>(null);
  const [myReferrals, setMyReferrals] = useState<
    Array<{ id: string; fullName: string; email: string; schoolName: string; createdAt: string }>
  >([]);
  const [myRefCopied, setMyRefCopied] = useState(false);
  const [adminReferralGroups, setAdminReferralGroups] = useState<
    Array<{
      referrerId: string;
      referrerName: string;
      referrerEmail: string;
      referrerCode: string;
      referrerSchool: string;
      totalReferred: number;
      referredUsers: Array<{
        id: string;
        fullName: string;
        email: string;
        schoolName: string;
        department: string;
        gradeLevel: string;
        createdAt: string;
      }>;
    }>
  >([]);
  const [adminReferralStats, setAdminReferralStats] = useState({
    totalReferrers: 0,
    totalReferredUsers: 0,
    goalReachedCount: 0,
  });
  const [referralSearch, setReferralSearch] = useState('');
  const [referralLoading, setReferralLoading] = useState(false);

  const isAdmin = isSuperAdminRole(currentUser.role);
  const isDeveloper = currentUser.role === 'developer';

  const loadAccounts = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch(`/api/accounts?requesterId=${encodeURIComponent(currentUser.id)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { accounts?: PublicUser[] };
      if (data.accounts) setAccounts(data.accounts);
    } catch {
      // Ignore network error
    }
  }, [isAdmin, currentUser.id]);

  const loadLicenses = useCallback(async () => {
    if (!isDeveloper) return;
    try {
      const res = await fetch('/api/licenses');
      if (!res.ok) return;
      const data = (await res.json()) as { licenses?: LicenseCodeRecord[] };
      if (data.licenses) setLicenses(data.licenses);
    } catch {
      // Ignore
    }
  }, [isDeveloper]);

  const loadUsageStats = useCallback(async () => {
    if (!isDeveloper) return;
    setUsageLoading(true);
    try {
      const res = await fetch(`/api/admin/usage-stats?developerId=${encodeURIComponent(currentUser.id)}`);
      if (!res.ok) return;
      const data = (await res.json()) as typeof usageStats;
      if (data && typeof data.totalUsers === 'number') setUsageStats(data);
    } catch {
      // Ignore
    } finally {
      setUsageLoading(false);
    }
  }, [isDeveloper, currentUser.id]);

  const loadMaintenance = useCallback(async () => {
    if (!isDeveloper) return;
    try {
      const res = await fetch(`/api/maintenance?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as MaintenanceInfo;
      setMaintState({
        enabled: Boolean(data.enabled),
        message: data.message?.trim() || DEFAULT_MAINTENANCE_MESSAGE,
        updatedAt: data.updatedAt,
        updatedBy: data.updatedBy,
      });
    } catch {
      // ignore
    }
  }, [isDeveloper]);

  const handleToggleMaintenance = async (nextEnabled: boolean) => {
    if (!isDeveloper) return;
    setMaintBusy(true);
    setMaintMsg(null);
    try {
      const res = await fetch('/api/admin/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          developerId: currentUser.id,
          enabled: nextEnabled,
          message: maintState.message.trim() || DEFAULT_MAINTENANCE_MESSAGE,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; maintenance?: MaintenanceInfo; error?: string };
      if (res.ok && data.ok && data.maintenance) {
        setMaintState({
          enabled: Boolean(data.maintenance.enabled),
          message: data.maintenance.message?.trim() || DEFAULT_MAINTENANCE_MESSAGE,
          updatedAt: data.maintenance.updatedAt,
          updatedBy: data.maintenance.updatedBy,
        });
        window.dispatchEvent(new CustomEvent('keypop:maintenance-changed', { detail: data.maintenance }));
        setMaintMsg({
          type: 'ok',
          text: nextEnabled
            ? 'Maintenance Mode is now ON. Teachers will see the polite maintenance screen.'
            : 'Maintenance Mode is now OFF. KeyPop is live for all users again!',
        });
      } else {
        setMaintMsg({ type: 'err', text: data.error || 'Could not update maintenance mode.' });
      }
    } catch {
      setMaintMsg({ type: 'err', text: 'Network error while updating maintenance mode.' });
    } finally {
      setMaintBusy(false);
    }
  };

  const loadDbStatus = useCallback(async () => {
    if (!isDeveloper) return;
    setDbStatusLoading(true);
    try {
      const res = await fetch(`/api/admin/db-status?developerId=${encodeURIComponent(currentUser.id)}`);
      if (!res.ok) return;
      const data = (await res.json()) as typeof dbStatus;
      if (data && typeof data.activeDriver === 'string') setDbStatus(data);
    } catch {
      // Ignore
    } finally {
      setDbStatusLoading(false);
    }
  }, [isDeveloper, currentUser.id]);

  const handleMigrateNeonToTurso = async () => {
    if (!isDeveloper) return;
    setMigratingDb(true);
    setMigrateMsg(null);
    try {
      const res = await fetch('/api/admin/migrate-neon-to-turso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ developerId: currentUser.id, overwrite: false }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        migratedCount?: number;
        mergedMetaAccounts?: number;
        totalTursoKeys?: number;
        error?: string;
      };
      if (res.ok && data.ok) {
        setMigrateMsg({
          type: 'ok',
          text: `Migration done! ${data.migratedCount ?? 0} record(s) migrated, ${data.mergedMetaAccounts ?? 0} teacher account(s) merged. Total in Turso: ${data.totalTursoKeys ?? 0}.`,
        });
        void loadDbStatus();
        void loadUsageStats();
        void loadAccounts();
      } else {
        setMigrateMsg({
          type: 'err',
          text: data.error || 'Could not migrate from Neon right now.',
        });
      }
    } catch (err) {
      setMigrateMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Network error during migration.',
      });
    } finally {
      setMigratingDb(false);
    }
  };

  const handleMigrateUpstashToTurso = async () => {
    if (!isDeveloper) return;
    setMigratingUpstash(true);
    setMigrateMsg(null);
    try {
      const res = await fetch('/api/admin/migrate-upstash-to-turso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ developerId: currentUser.id, overwrite: false }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        migratedCount?: number;
        mergedMetaAccounts?: number;
        totalUpstashKeys?: number;
        totalTursoKeys?: number;
        error?: string;
      };
      if (res.ok && data.ok) {
        setMigrateMsg({
          type: 'ok',
          text: `Upstash migration done! ${data.migratedCount ?? 0} record(s) migrated, ${data.mergedMetaAccounts ?? 0} teacher account(s) merged (found ${data.totalUpstashKeys ?? 0} Upstash keys). Total in Turso: ${data.totalTursoKeys ?? 0}.`,
        });
        void loadDbStatus();
        void loadUsageStats();
        void loadAccounts();
      } else {
        setMigrateMsg({
          type: 'err',
          text: data.error || 'Could not migrate from Upstash Redis right now.',
        });
      }
    } catch (err) {
      setMigrateMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Network error during Upstash migration.',
      });
    } finally {
      setMigratingUpstash(false);
    }
  };

  const formatBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(3)} GB`;
  };

  const loadAnnouncements = useCallback(async () => {
    if (!isDeveloper) return;
    try {
      const res = await fetch('/api/announcements');
      if (!res.ok) return;
      const data = (await res.json()) as {
        announcements?: AdminAnnouncement[];
        eosyBackupReminderActive?: boolean;
      };
      if (data.announcements) setAnnouncements(data.announcements);
      if (data.eosyBackupReminderActive !== undefined) {
        setEosyBackupReminderActive(Boolean(data.eosyBackupReminderActive));
      }
    } catch {
      // Ignore
    }
  }, [isDeveloper]);

  const loadMyReferrals = useCallback(async () => {
    try {
      const res = await fetch(`/api/referral-info?userId=${encodeURIComponent(currentUser.id)}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        referrals?: Array<{
          id: string;
          fullName: string;
          email: string;
          schoolName: string;
          createdAt: string;
        }>;
      };
      if (data.referrals) setMyReferrals(data.referrals);
    } catch {
      // Ignore
    }
  }, [currentUser.id]);

  const loadAdminReferrals = useCallback(async () => {
    if (!isAdmin) return;
    setReferralLoading(true);
    try {
      const res = await fetch(
        `/api/referrals?adminUserId=${encodeURIComponent(currentUser.id)}`,
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        totalReferrers?: number;
        totalReferredUsers?: number;
        goalReachedCount?: number;
        referrers?: typeof adminReferralGroups;
      };
      if (data.referrers) {
        setAdminReferralGroups(data.referrers);
        setAdminReferralStats({
          totalReferrers: data.totalReferrers ?? data.referrers.length,
          totalReferredUsers: data.totalReferredUsers ?? 0,
          goalReachedCount: data.goalReachedCount ?? 0,
        });
      }
    } catch {
      // Ignore
    } finally {
      setReferralLoading(false);
    }
  }, [isAdmin, currentUser.id]);

  useEffect(() => {
    void loadAccounts();
    void loadLicenses();
    void loadAnnouncements();
    void loadUsageStats();
    void loadDbStatus();
    void loadMaintenance();
    void loadMyReferrals();
    void loadAdminReferrals();
  }, [loadAccounts, loadLicenses, loadAnnouncements, loadUsageStats, loadDbStatus, loadMaintenance, loadMyReferrals, loadAdminReferrals]);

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

  const handleStopAllAnnouncements = async () => {
    try {
      const res = await fetch('/api/announcements', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminUserId: currentUser.id,
          stopAll: true,
        }),
      });
      const data = (await res.json()) as { announcements?: AdminAnnouncement[] };
      if (res.ok && data.announcements) {
        setAnnouncements(data.announcements);
        setAnnMsg('All announcement pop-ups have been stopped.');
      }
    } catch {
      // ignore
    }
  };

  const handleToggleEosyBackupReminder = async () => {
    try {
      const next = !eosyBackupReminderActive;
      const res = await fetch('/api/announcements', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminUserId: currentUser.id,
          eosyBackupReminderActive: next,
        }),
      });
      const data = (await res.json()) as { eosyBackupReminderActive?: boolean };
      if (res.ok) {
        const active = Boolean(data.eosyBackupReminderActive);
        setEosyBackupReminderActive(active);
        setAnnMsg(
          active
            ? 'End-of-Year Backup & Clean-Up Pop-Up is now ON for all teachers (re-prompts on Cancel until backed up).'
            : 'End-of-Year Backup & Clean-Up Pop-Up manual override is now OFF (auto-runs Feb 15 – May 31).',
        );
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this announcement?')) return;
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
          createdByUserId: currentUser.id,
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
      const turnstileToken = await getBackgroundTurnstileToken();
      const res = await fetch('/api/licenses/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleaned, userId: currentUser.id, turnstileToken }),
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

  const executeDeleteAccount = async (acct: PublicUser) => {
    if (deletingAcct) return;
    setDeletingAcct(true);
    try {
      const res = await fetch(`/api/accounts/${encodeURIComponent(acct.id)}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteAcct(null);
        await loadAccounts();
        setDeletedAcctMsg(`${acct.fullName} (${acct.email}) has been permanently deleted.`);
      }
    } catch {
      // Ignore
    } finally {
      setDeletingAcct(false);
    }
  };

  const startEdit = (acct: PublicUser) => {
    setEditId(acct.id);
    setEditRole(acct.role as UserRole);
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
          requesterId: currentUser.id,
          role: editRole,
          schoolName: editSchool.trim(),
          department: editRole === 'teacher' || editRole === 'dept_admin' ? editDept : '',
          gradeLevel: editRole === 'teacher' ? editGrade : '',
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok) {
        setMsg(data.error ?? 'Failed to update account.');
        return;
      }
      if (id === currentUser.id && data.user) {
        onUserUpdated?.(data.user);
      }
      setEditId(null);
      await loadAccounts();
      setMsg('Account updated successfully.');
    } catch {
      setMsg('Cannot reach server.');
    }
  };

  return (
    <section className="kp-account-page" data-mobile-section={mobileSection}>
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

      {/* Mobile-only Horizontal Section Tabs (zero conflict with bottom nav bar) */}
      <nav className="kp-account-mobile-tabs" aria-label="Account sections">
        {(
          [
            { id: 'profile', label: 'Profile', icon: User },
            { id: 'referrals', label: 'Referrals', icon: Gift },
            { id: 'license', label: 'License', icon: KeyRound },
            { id: 'ecr', label: 'eCR', icon: FileSpreadsheet },
            { id: 'backup', label: 'Backup', icon: HardDrive },
            ...(isAdmin ? [{ id: 'admin' as const, label: isDeveloper ? 'Admin / DB' : 'Admin', icon: Shield }] : []),
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`kp-account-tab-pill ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => setMobileSection(tab.id)}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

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
        <div className="card kp-acct-card" data-acct-section="profile">
          <h2 className="card-title">
            <span>User Information</span>
            <span className="badge badge-blue">
              {currentUser.role === 'developer'
                ? 'Developer Admin'
                : currentUser.role === 'super_admin'
                  ? 'Super Admin'
                  : currentUser.role === 'dept_admin'
                    ? `Dept Admin (${currentUser.department || 'Unassigned'})`
                    : 'Teacher'}
            </span>
          </h2>

          <div className="account-info-list">
            <div className="account-info-row">
              <span>Account Type</span>
              <strong>
                {currentUser.role === 'developer'
                  ? 'Developer Admin'
                  : currentUser.role === 'super_admin'
                    ? 'Super Admin'
                    : currentUser.role === 'dept_admin'
                      ? 'Department Admin'
                      : 'Teacher'}
              </strong>
            </div>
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

        {/* ── My Referral Link & Rewards Card (App & Website) ── */}
        {(() => {
          const myCode = getUserReferralCode(currentUser);
          const myLink = getUserReferralLink(currentUser);
          return (
            <div
              className="card kp-acct-card"
              data-acct-section="referrals"
              style={{ borderColor: 'var(--accent-border)', background: 'var(--bg-card)' }}
            >
              <h2 className="card-title">
                <span style={{ color: 'var(--text-primary)' }}>
                  <Gift size={16} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--accent)' }} />
                  My Referral Link &amp; Rewards
                </span>
                <span className="badge badge-blue">{myReferrals.length} Referred</span>
              </h2>
              <p style={{ margin: '0 0 0.75rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                Share your personal KeyPop link with co-teachers. When they register using your link, your full name and referral count are automatically recorded for the Admin!
              </p>

              <div
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: '0.65rem 0.75rem',
                  marginBottom: '0.65rem',
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                  Your Referral Code: <strong style={{ color: 'var(--accent)' }}>{myCode}</strong>
                </div>
                <input
                  type="text"
                  readOnly
                  value={myLink}
                  className="input"
                  style={{ fontSize: '0.8rem' }}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(myLink);
                    } else {
                      window.prompt('Copy your KeyPop referral link:', myLink);
                    }
                    setMyRefCopied(true);
                    window.setTimeout(() => setMyRefCopied(false), 2500);
                  }}
                >
                  <Copy size={14} />
                  <span>{myRefCopied ? 'Referral Link Copied!' : 'Copy Referral Link'}</span>
                </button>
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => {
                      void navigator.share({
                        title: 'Join KeyPop OMR',
                        text: `Sign up on KeyPop using my referral link (${myCode})!`,
                        url: myLink,
                      }).catch(() => {});
                    }}
                  >
                    <Share2 size={14} />
                    <span>Share Link</span>
                  </button>
                )}
              </div>

              {myReferrals.length > 0 && (
                <div style={{ marginTop: '0.85rem', borderTop: '1px solid #dcfce7', paddingTop: '0.65rem' }}>
                  <strong style={{ fontSize: '0.8rem', color: '#14532d', display: 'block', marginBottom: '0.35rem' }}>
                    Teachers Who Joined via Your Link ({myReferrals.length}):
                  </strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    {myReferrals.map((refUser) => (
                      <div
                        key={refUser.id}
                        style={{
                          fontSize: '0.78rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          padding: '0.35rem 0.55rem',
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: 8,
                        }}
                      >
                        <span>
                          <strong>{refUser.fullName}</strong> ({refUser.email})
                        </span>
                        <span style={{ color: '#64748b' }}>
                          {new Date(refUser.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* ── Redeem License Code Card (ZipGrade-style) ── */}
        <div className="card kp-acct-card" data-acct-section="license">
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
        <div className="card kp-acct-card" data-acct-section="ecr">
          <h2 className="card-title" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <span>
              <FileSpreadsheet size={16} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--accent)' }} />
              eCR Web App URL (Apps Script)
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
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
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowEcrSection((v) => !v)}
              >
                {showEcrSection ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showEcrSection ? 'Hide' : 'Show'}</span>
              </button>
            </div>
          </h2>
          {showEcrSection && (
            <>
          <p style={{ margin: '0 0 0.75rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Choose a <strong>Section</strong> below and paste its <strong>Apps Script Web App URL</strong> (or paste all sections at once below). When you sync scores, KeyPop automatically routes each student&apos;s score to their section&apos;s Web App URL.
          </p>

          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => {
                try {
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(KEYPOP_ECR_APPS_SCRIPT);
                  }
                  const ta = document.createElement('textarea');
                  ta.value = KEYPOP_ECR_APPS_SCRIPT;
                  ta.setAttribute('readonly', '');
                  ta.style.position = 'fixed';
                  ta.style.opacity = '0';
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand('copy');
                  document.body.removeChild(ta);
                } catch {
                  // ignore
                }
                setCopiedAppsScript(true);
                window.setTimeout(() => setCopiedAppsScript(false), 2600);
              }}
            >
              <Copy size={14} />
              <span>{copiedAppsScript ? 'Apps Script Copied!' : 'Copy Google Apps Script Code'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAppsScriptCode((v) => !v)}
            >
              <span>{showAppsScriptCode ? 'Hide Script Code' : 'View Script Code'}</span>
            </button>
          </div>

          {showAppsScriptCode && (
            <div style={{ marginBottom: '0.9rem' }}>
              <textarea
                readOnly
                rows={7}
                className="input mono-num"
                value={KEYPOP_ECR_APPS_SCRIPT}
                onFocus={(e) => e.currentTarget.select()}
                style={{ fontSize: '0.74rem', lineHeight: 1.4, background: '#0f172a', color: '#e2e8f0' }}
              />
            </div>
          )}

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
            </>
          )}
        </div>
      </div>

      {/* ── Device Local Storage & Backup Card ── */}
      <div className="card kp-acct-card" data-acct-section="backup" style={{ marginTop: '1rem' }}>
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
            <HardDrive size={20} style={{ color: 'var(--text-secondary)' }} />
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
            background: 'var(--bg-subtle)',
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
            <FolderOpen size={19} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <div>
              <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                Saved on This Device ({localStats.count} sheet{localStats.count === 1 ? '' : 's'} &bull; {localStats.approxMb} MB)
              </strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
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
            background: 'var(--accent-soft)',
            border: '1px solid var(--accent-border)',
            borderRadius: 12,
            padding: '0.9rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', fontWeight: 700 }}>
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
        <div className="account-admin-stack kp-acct-card" data-acct-section="admin" style={{ marginTop: '1.25rem' }}>
          {isDeveloper && (
            <>
              {/* Developer Admin Usage Stats Card */}
              <div className="card" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg-card)' }}>
                <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
                  <span>
                    <BarChart3 size={16} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--accent)' }} />
                    KeyPop Usage Overview (Developer Admin)
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void loadUsageStats()}
                    disabled={usageLoading}
                  >
                    <RefreshCw size={13} className={usageLoading ? 'spin-icon' : ''} />
                    <span>{usageLoading ? 'Refreshing…' : 'Refresh'}</span>
                  </button>
                </div>
                <p style={{ margin: '0 0 0.85rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Live count of registered users and how many teachers/admins are actively using KeyPop.
                </p>
                {usageStats ? (
                  <>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                        gap: '0.6rem',
                        marginBottom: '0.85rem',
                      }}
                    >
                      <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.7rem 0.85rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                          Registered Users
                        </div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                          {usageStats.totalUsers}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {usageStats.totalSchools} school{usageStats.totalSchools === 1 ? '' : 's'}
                        </div>
                      </div>
                      <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.7rem 0.85rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--green-text)', textTransform: 'uppercase' }}>
                          Active Today (24h)
                        </div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                          {usageStats.activeToday}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {usageStats.totalUsers > 0
                            ? `${Math.round((usageStats.activeToday / usageStats.totalUsers) * 100)}% of users`
                            : '—'}
                        </div>
                      </div>
                      <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.7rem 0.85rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase' }}>
                          Active (7 Days)
                        </div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                          {usageStats.activeLast7Days}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {usageStats.totalUsers > 0
                            ? `${Math.round((usageStats.activeLast7Days / usageStats.totalUsers) * 100)}% weekly`
                            : '—'}
                        </div>
                      </div>
                      <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.7rem 0.85rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                          Active (30 Days)
                        </div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                          {usageStats.activeLast30Days}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {usageStats.paidUsersCount} paid • {usageStats.trialUsersCount} trial
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      <span className="badge badge-neutral">Teachers: {usageStats.teachersCount}</span>
                      <span className="badge badge-neutral">Dept Admins: {usageStats.deptAdminsCount}</span>
                      <span className="badge badge-neutral">Super Admins: {usageStats.superAdminsCount}</span>
                      <span className="badge badge-blue">
                        Licenses Redeemed: {usageStats.redeemedLicenses} / {usageStats.totalLicensesGenerated}
                      </span>
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    {usageLoading ? 'Loading usage statistics…' : 'Tap Refresh to load usage statistics.'}
                  </div>
                )}
              </div>

              {/* Developer Admin: Turso Database Storage Monitor */}
              <div className="card" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg-card)' }}>
                <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <HardDrive size={16} style={{ color: 'var(--accent)' }} />
                    <span>Turso Database Storage Monitor</span>
                    {dbStatus && (
                      <span className="badge badge-neutral" style={{ fontSize: '0.68rem', textTransform: 'uppercase' }}>
                        {dbStatus.activeDriver}
                      </span>
                    )}
                  </span>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void loadDbStatus()}
                      disabled={dbStatusLoading}
                    >
                      <RefreshCw size={13} className={dbStatusLoading ? 'spin-icon' : ''} />
                      <span>{dbStatusLoading ? 'Checking…' : 'Refresh'}</span>
                    </button>
                    {dbStatus?.neonConfigured && dbStatus?.tursoConfigured && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void handleMigrateNeonToTurso()}
                        disabled={migratingDb || migratingUpstash}
                      >
                        <RefreshCw size={13} className={migratingDb ? 'spin-icon' : ''} />
                        <span>{migratingDb ? 'Migrating…' : 'Migrate Neon → Turso'}</span>
                      </button>
                    )}
                    {dbStatus?.redisConfigured && dbStatus?.tursoConfigured && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleMigrateUpstashToTurso()}
                        disabled={migratingDb || migratingUpstash}
                      >
                        <RefreshCw size={13} className={migratingUpstash ? 'spin-icon' : ''} />
                        <span>{migratingUpstash ? 'Restoring…' : 'Migrate Upstash → Turso'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <p style={{ margin: '0 0 0.85rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  Exact live UTF-8 byte usage inside <strong>keypop_kv</strong> compared against the <strong>5 GB</strong> Turso Starter free quota.
                </p>

                {migrateMsg && (
                  <div
                    style={{
                      marginBottom: '0.8rem',
                      padding: '0.6rem 0.8rem',
                      borderRadius: 10,
                      border: `1px solid ${migrateMsg.type === 'ok' ? 'var(--green-border)' : 'var(--red-border)'}`,
                      background: migrateMsg.type === 'ok' ? 'var(--green-bg)' : 'var(--red-bg)',
                      color: migrateMsg.type === 'ok' ? 'var(--green-text)' : 'var(--red-text)',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      wordBreak: 'break-word',
                    }}
                  >
                    {migrateMsg.text}
                  </div>
                )}

                {dbStatus ? (
                  <>
                    {/* Storage Progress Bar */}
                    <div
                      style={{
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        padding: '0.85rem 1rem',
                        marginBottom: '0.85rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.45rem' }}>
                        <strong style={{ fontSize: '1.15rem', color: 'var(--text-primary)' }}>
                          {formatBytes(dbStatus.totalBytes)}{' '}
                          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                            / {formatBytes(dbStatus.quotaBytes)} used
                          </span>
                        </strong>
                        <span
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 800,
                            color:
                              dbStatus.usedPercent >= 80
                                ? 'var(--red-text)'
                                : dbStatus.usedPercent >= 50
                                  ? 'var(--amber-text)'
                                  : 'var(--green-text)',
                          }}
                        >
                          {dbStatus.usedPercent < 0.01 ? '< 0.01%' : `${dbStatus.usedPercent.toFixed(2)}%`}
                        </span>
                      </div>
                      <div style={{ height: 10, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${Math.max(dbStatus.totalBytes > 0 ? 1.5 : 0, Math.min(100, dbStatus.usedPercent))}%`,
                            borderRadius: 999,
                            background:
                              dbStatus.usedPercent >= 80
                                ? '#dc2626'
                                : dbStatus.usedPercent >= 50
                                  ? '#d97706'
                                  : 'var(--accent)',
                            transition: 'width 0.3s ease',
                          }}
                        />
                      </div>
                    </div>

                    {/* Category Breakdown Tiles */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                        gap: '0.6rem',
                        marginBottom: '0.85rem',
                      }}
                    >
                      <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.65rem 0.8rem' }}>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Total Records
                        </div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                          {dbStatus.tursoKeyCount ?? '—'}
                        </div>
                      </div>
                      <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.65rem 0.8rem' }}>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Accounts &amp; Meta
                        </div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                          {formatBytes(dbStatus.metaBytes)}
                        </div>
                      </div>
                      <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.65rem 0.8rem' }}>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Workspaces ({dbStatus.workspaceCount})
                        </div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                          {formatBytes(dbStatus.workspaceBytes)}
                        </div>
                      </div>
                    </div>

                    {/* Top Largest Records */}
                    {dbStatus.largestKeys.length > 0 && (
                      <div style={{ fontSize: '0.8rem' }}>
                        <div style={{ fontWeight: 800, color: 'var(--text-secondary)', marginBottom: '0.4rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Largest Records in Turso
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          {dbStatus.largestKeys.map((item) => (
                            <div
                              key={item.key}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.5rem',
                                padding: '0.45rem 0.7rem',
                                borderRadius: 8,
                                background: 'var(--bg-subtle)',
                                border: '1px solid var(--border)',
                              }}
                            >
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.label}
                              </span>
                              <strong className="mono-num" style={{ color: 'var(--accent)', flexShrink: 0 }}>
                                {formatBytes(item.bytes)}
                              </strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {dbStatus.dbError && (
                      <div style={{ marginTop: '0.65rem', fontSize: '0.78rem', color: 'var(--red-text)' }}>
                        DB error: {dbStatus.dbError}
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    {dbStatusLoading ? 'Checking Turso database size…' : 'Tap Refresh to inspect Turso storage usage.'}
                  </div>
                )}
              </div>

          {/* Developer Admin: Maintenance Mode Toggle */}
          <div className="card" style={{ borderColor: maintState.enabled ? 'var(--amber-border)' : 'var(--border-strong)', background: 'var(--bg-card)' }}>
            <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={16} style={{ color: maintState.enabled ? 'var(--amber-text)' : 'var(--accent)' }} />
                <span>Maintenance Mode (Developer Admin)</span>
              </span>
              <span className={`badge ${maintState.enabled ? 'badge-amber' : 'badge-green'}`}>
                {maintState.enabled ? 'ON — Active' : 'OFF — Live'}
              </span>
            </div>
            <p style={{ margin: '0 0 0.7rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Turn this ON when updating KeyPop. All teachers will see a polite maintenance notice on their screen (your Developer Admin account stays unlocked).
            </p>
            <div className="field" style={{ marginBottom: '0.7rem' }}>
              <label htmlFor="maint-message">Maintenance Message Shown to Users</label>
              <textarea
                id="maint-message"
                className="input"
                rows={4}
                value={maintState.message}
                onChange={(e) => setMaintState((prev) => ({ ...prev, message: e.target.value }))}
                style={{ fontSize: '0.86rem', lineHeight: 1.5 }}
              />
            </div>
            {maintMsg && (
              <div
                style={{
                  marginBottom: '0.7rem',
                  padding: '0.55rem 0.75rem',
                  borderRadius: 10,
                  border: `1px solid ${maintMsg.type === 'ok' ? 'var(--green-border)' : 'var(--red-border)'}`,
                  background: maintMsg.type === 'ok' ? 'var(--green-bg)' : 'var(--red-bg)',
                  color: maintMsg.type === 'ok' ? 'var(--green-text)' : 'var(--red-text)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                }}
              >
                {maintMsg.text}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${maintState.enabled ? 'btn-secondary' : 'btn-primary'}`}
                disabled={maintBusy}
                onClick={() => void handleToggleMaintenance(!maintState.enabled)}
              >
                <ShieldCheck size={14} />
                <span>
                  {maintBusy
                    ? 'Saving…'
                    : maintState.enabled
                      ? 'Turn OFF Maintenance Mode'
                      : 'Turn ON Maintenance Mode'}
                </span>
              </button>
              {maintState.enabled && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={maintBusy}
                  onClick={() => void handleToggleMaintenance(true)}
                >
                  <span>Update Message</span>
                </button>
              )}
            </div>
          </div>

          {/* Global Announcement Broadcaster */}
          <div className="card">
            <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
              <span>
                <Megaphone size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Global Announcement &amp; Promos (Admin Only)
              </span>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={eosyBackupReminderActive ? 'btn btn-primary btn-sm' : 'btn btn-soft btn-sm'}
                  onClick={() => void handleToggleEosyBackupReminder()}
                  title="Force-show the End-of-School-Year Backup & Clean-Up pop-up on all teachers' screens (auto-runs Feb 15 – May 31)"
                >
                  <Download size={13} />
                  <span>
                    EOSY Backup Reminder: {eosyBackupReminderActive ? 'ON' : 'OFF'}
                  </span>
                </button>
                {announcements.some((a) => a.active) && (
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => void handleStopAllAnnouncements()}
                  >
                    <X size={13} />
                    <span>Stop All Pop-Ups</span>
                  </button>
                )}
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
                        {ann.active ? 'Stop / Hide' : 'Show Again'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-xs"
                        onClick={() => void handleDeleteAnnouncement(ann.id)}
                        title="Delete announcement permanently"
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Admin Referral Program Tracker (Website Only) */}
          <div className="card web-only-section">
            <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
              <span>
                <Users size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Referral Program Tracker (Admin Only)
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void loadAdminReferrals()}
                disabled={referralLoading}
              >
                <RefreshCw size={13} className={referralLoading ? 'spin-icon' : ''} />
                <span>{referralLoading ? 'Refreshing…' : 'Refresh'}</span>
              </button>
            </div>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Sorted by highest number of referred teachers. See who referred, their email, how many they referred, and every teacher who joined under their link.
            </p>

            {/* Summary KPIs */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: '0.6rem',
                marginBottom: '0.85rem',
              }}
            >
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '0.65rem 0.8rem' }}>
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700 }}>Active Referrers</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#0f172a' }}>{adminReferralStats.totalReferrers}</div>
              </div>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '0.65rem 0.8rem' }}>
                <div style={{ fontSize: '0.75rem', color: '#166534', fontWeight: 700 }}>Total Referred Teachers</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#14532d' }}>{adminReferralStats.totalReferredUsers}</div>
              </div>
              <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: 10, padding: '0.65rem 0.8rem' }}>
                <div style={{ fontSize: '0.75rem', color: '#854d0e', fontWeight: 700 }}>5+ Goal Reached</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#a16207' }}>{adminReferralStats.goalReachedCount}</div>
              </div>
            </div>

            <input
              type="search"
              className="input"
              placeholder="Search referrer or referred teacher by name, email, or code…"
              value={referralSearch}
              onChange={(e) => setReferralSearch(e.target.value)}
              style={{ marginBottom: '0.85rem' }}
            />

            {(() => {
              const q = referralSearch.trim().toLowerCase();
              const filtered = adminReferralGroups.filter(
                (g) =>
                  !q ||
                  g.referrerName.toLowerCase().includes(q) ||
                  g.referrerEmail.toLowerCase().includes(q) ||
                  g.referrerCode.toLowerCase().includes(q) ||
                  g.referredUsers.some(
                    (u) =>
                      u.fullName.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q),
                  ),
              );

              if (filtered.length === 0) {
                return (
                  <p style={{ margin: '0.5rem 0', fontSize: '0.88rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                    {adminReferralGroups.length === 0
                      ? 'No referrals recorded yet. When teachers sign up using a referral link, they will appear here.'
                      : 'No referral records match your search.'}
                  </p>
                );
              }

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {filtered.map((grp, idx) => (
                    <div
                      key={grp.referrerId}
                      style={{
                        border: grp.totalReferred >= 5 ? '1.5px solid #22c55e' : '1px solid var(--border)',
                        borderRadius: 12,
                        overflow: 'hidden',
                        background: '#ffffff',
                      }}
                    >
                      {/* Referrer Header */}
                      <div
                        style={{
                          padding: '0.75rem 0.9rem',
                          background: grp.totalReferred >= 5 ? '#f0fdf4' : '#f8fafc',
                          borderBottom: '1px solid #e2e8f0',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '0.5rem',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#64748b' }}>
                              #{idx + 1}
                            </span>
                            <strong style={{ fontSize: '0.96rem', color: '#0f172a' }}>
                              {grp.referrerName}
                            </strong>
                            <span className="badge badge-blue">{grp.referrerCode}</span>
                            {grp.totalReferred >= 5 && (
                              <span
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  padding: '0.18rem 0.55rem',
                                  borderRadius: 999,
                                  background: '#fef08a',
                                  color: '#854d0e',
                                  border: '1px solid #facc15',
                                }}
                              >
                                5+ Goal Reached!
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '0.15rem' }}>
                            Email: <strong>{grp.referrerEmail}</strong>
                            {grp.referrerSchool ? ` • ${grp.referrerSchool}` : ''}
                          </div>
                        </div>

                        <div
                          style={{
                            textAlign: 'center',
                            background: grp.totalReferred >= 5 ? '#15803d' : '#1e3a8a',
                            color: '#ffffff',
                            borderRadius: 10,
                            padding: '0.35rem 0.75rem',
                            minWidth: 92,
                          }}
                        >
                          <div style={{ fontSize: '1.15rem', fontWeight: 800, lineHeight: 1.1 }}>
                            {grp.totalReferred}
                          </div>
                          <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase' }}>
                            Referred
                          </div>
                        </div>
                      </div>

                      {/* Referred Teachers Table */}
                      <div className="table-wrap" style={{ margin: 0 }}>
                        <table className="results-table" style={{ fontSize: '0.82rem' }}>
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Referred Teacher Name</th>
                              <th>Email / Username</th>
                              <th>School &amp; Dept</th>
                              <th>Date Joined</th>
                            </tr>
                          </thead>
                          <tbody>
                            {grp.referredUsers.map((u, uIdx) => (
                              <tr key={u.id}>
                                <td>{uIdx + 1}</td>
                                <td><strong>{u.fullName}</strong></td>
                                <td>{u.email}</td>
                                <td>{[u.schoolName, u.department, u.gradeLevel].filter(Boolean).join(' • ') || '—'}</td>
                                <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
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
            </>
          )}

          <div className="card">
            <div className="card-title" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
              <span>
                <Shield size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Assign Teacher Accounts (Admin Only)
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAssignAccountsSection((v) => !v)}
              >
                {showAssignAccountsSection ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showAssignAccountsSection ? 'Hide' : 'Show'}</span>
              </button>
            </div>

            {showAssignAccountsSection && (
              <>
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
              <div
                className="modal-backdrop no-print"
                role="dialog"
                aria-modal="true"
                aria-label="Registered Accounts"
                style={{ zIndex: 240, padding: '0.75rem' }}
                onClick={() => setShowAccountsList(false)}
              >
                <div
                  className="modal-card"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: '100%',
                    maxWidth: 'min(980px, 96vw)',
                    maxHeight: '90dvh',
                    padding: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    border: '1px solid var(--border-strong)',
                    boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
                  }}
                >
                  <div
                    className="kp-modal-hero-head"
                    style={{
                      background: 'linear-gradient(135deg, #18181B 0%, #2B1218 55%, #991B1B 100%)',
                      padding: '0.95rem 1.15rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      flexShrink: 0,
                    }}
                  >
                    <div>
                      <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#ffffff' }}>
                        Registered Accounts ({accounts.length})
                      </h2>
                      <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: '#f4f4f5' }}>
                        Swipe left/right to view all columns, edit roles, reset passwords, or delete accounts.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAccountsList(false)}
                      aria-label="Close Registered Accounts"
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        border: '1px solid rgba(255,255,255,0.3)',
                        background: 'rgba(255,255,255,0.16)',
                        color: '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      borderBottom: '1px solid var(--border)',
                      background: 'var(--bg-subtle)',
                      flexShrink: 0,
                    }}
                  >
                    <input
                      className="input"
                      type="search"
                      placeholder="Search name, email, school, department, or grade…"
                      value={accountSearch}
                      onChange={(e) => setAccountSearch(e.target.value)}
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div className="table-wrap" style={{ flex: 1, overflow: 'auto', margin: 0, borderRadius: 0, border: 'none' }}>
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
                              style={{ minWidth: 120, padding: '2px 6px', fontSize: '0.8rem' }}
                              value={editRole}
                              onChange={(e) => setEditRole(e.target.value as UserRole)}
                            >
                              <option value="teacher">Teacher</option>
                              <option value="dept_admin">Department Admin</option>
                              <option value="super_admin">Super Admin</option>
                              {currentUser.role === 'developer' && (
                                <option value="developer">Developer Admin</option>
                              )}
                            </select>
                            {(editRole === 'teacher' || editRole === 'dept_admin' || editRole === 'super_admin') && (
                              <>
                                <input
                                  className="input"
                                  style={{ minWidth: 150, padding: '2px 6px', fontSize: '0.8rem' }}
                                  value={editSchool}
                                  placeholder="School Name"
                                  onChange={(e) => setEditSchool(e.target.value)}
                                />
                                {(editRole === 'teacher' || editRole === 'dept_admin') && (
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
                                )}
                                {editRole === 'teacher' && (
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
                                )}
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
                            {acct.role === 'developer'
                              ? 'Developer Admin'
                              : acct.role === 'super_admin'
                                ? 'Super Admin'
                                : acct.role === 'dept_admin'
                                  ? `Dept Admin (${acct.department || 'Unassigned'})`
                                  : 'Teacher'}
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
                                title="Delete account"
                                onClick={() => setConfirmDeleteAcct(acct)}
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

                <div
                  style={{
                    padding: '0.7rem 1rem',
                    borderTop: '1px solid var(--border)',
                    background: 'var(--bg-subtle)',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    flexShrink: 0,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowAccountsList(false)}
                  >
                    Close
                  </button>
                </div>
                </div>
              </div>
            )}
              </>
            )}
          </div>
        </div>
        )}

      {confirmDeleteAcct && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-acct-title">
          <div className="modal-card" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h3 id="delete-acct-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, color: '#b91c1c' }}>
                <AlertCircle size={18} />
                <span>Delete Teacher Account?</span>
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmDeleteAcct(null)}
                disabled={deletingAcct}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: '0.85rem 0', fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
              Are you sure you want to delete <strong>{confirmDeleteAcct.fullName}</strong> (<code>{confirmDeleteAcct.email}</code>)?
              <div style={{ marginTop: '0.5rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                This action cannot be undone and will remove this account from the shared KeyPop database.
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDeleteAcct(null)}
                disabled={deletingAcct}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
                onClick={() => void executeDeleteAccount(confirmDeleteAcct)}
                disabled={deletingAcct}
              >
                <Trash2 size={14} />
                <span>{deletingAcct ? 'Deleting…' : 'Yes, Delete Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {deletedAcctMsg && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="deleted-acct-title">
          <div className="modal-card" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h3 id="deleted-acct-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, color: '#15803d' }}>
                <CheckCircle2 size={18} />
                <span>Account Deleted</span>
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDeletedAcctMsg(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: '0.85rem 0', fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
              {deletedAcctMsg}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setDeletedAcctMsg(null)}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
