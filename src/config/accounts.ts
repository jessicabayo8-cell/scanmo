export const DEPARTMENT_OPTIONS = [
  'English',
  'Mathematics',
  'Science',
  'Filipino',
  'Araling Panlipunan',
  'MAPEH',
  'TLE',
  'EsP',
  'Other',
] as const;

export const GRADE_LEVEL_OPTIONS = [
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
  'College',
] as const;

export type LicenseDuration = 'trial' | '1m' | '3m' | '1y' | 'lifetime';

export interface LicenseCodeRecord {
  id: string;
  code: string;
  duration: LicenseDuration;
  createdAt: string;
  createdBy: string;
  redeemedByEmail?: string;
  redeemedByName?: string;
  redeemedAt?: string;
}

export interface TeacherAccount {
  id: string;
  email: string;
  password: string;
  fullName: string;
  role: 'developer' | 'teacher';
  schoolName?: string;
  department?: string;
  gradeLevel?: string;
  licenseDuration?: LicenseDuration;
  licenseExpiresAt?: string | null;
  referralCode?: string;
  referredByUserId?: string;
  referredByName?: string;
  referredByEmail?: string;
  referredByCode?: string;
  referredAt?: string;
  createdAt: string;
}

/**
 * Primary Admin account configured by the developer.
 * Only this Admin role can access account-assignment and admin settings in My Account.
 */
export const DEVELOPER_ASSIGNED_ACCOUNTS: readonly TeacherAccount[] = [
  {
    id: 'acct-admin-scanmo2026',
    email: 'scanmo2026',
    password: 'adminscanmo080995',
    fullName: 'ScanMO Administrator',
    role: 'developer',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];
