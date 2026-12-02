export interface DirectSheetSyncRow {
  lrn?: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  score: number;
}

export interface DirectSheetSyncResult {
  sheetName: string;
  updated: number;
  unmatchedCount: number;
  unmatched: string[];
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string; error_description?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return '';
}

export function requestGoogleSheetsAccessToken(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google Sign-In library is still loading. Please try again in a moment.'));
      return;
    }
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google Sign-In was cancelled.'));
          return;
        }
        resolve(resp.access_token);
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

function normLrn(v: unknown): string {
  return String(v ?? '').replace(/[^0-9]/g, '').trim();
}

function normName(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sortTokens(s: unknown): string {
  return normName(s).split(' ').filter(Boolean).sort().join(' ');
}

export async function syncScoresDirectToGoogleSheet(params: {
  accessToken: string;
  spreadsheetId: string;
  sheetName: string;
  targetColumn: string;
  hps?: number;
  hpsRow?: number;
  rows: DirectSheetSyncRow[];
}): Promise<DirectSheetSyncResult> {
  const { accessToken, spreadsheetId, targetColumn, hps, hpsRow = 8, rows } = params;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Resolve sheet tab name (if blank, fetch spreadsheet metadata and pick first tab)
  let resolvedSheet = params.sheetName.trim();
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    { headers },
  );
  if (!metaRes.ok) {
    const errText = await metaRes.text();
    throw new Error(`Cannot access Google Sheet (${metaRes.status}): ${errText}`);
  }
  const metaJson = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const titles = (metaJson.sheets ?? [])
    .map((s) => s.properties?.title ?? '')
    .filter(Boolean);

  if (!resolvedSheet) {
    resolvedSheet = titles[0] ?? 'Sheet1';
  } else if (!titles.includes(resolvedSheet)) {
    throw new Error(`Sheet tab "${resolvedSheet}" not found. Available tabs: ${titles.join(', ')}`);
  }

  // 2. Read target tab Column A:B (student names) and Info!A16:B300 (LRN -> Name)
  const targetRange = encodeURIComponent(`'${resolvedSheet}'!A1:B300`);
  const targetRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${targetRange}`,
    { headers },
  );
  if (!targetRes.ok) {
    throw new Error(`Failed to read tab "${resolvedSheet}".`);
  }
  const targetData = ((await targetRes.json()) as { values?: string[][] }).values ?? [];

  const rowByName: Record<string, number> = {};
  const rowByTokens: Record<string, number> = {};
  const rowByLastFirst: Record<string, number> = {};

  for (let i = 0; i < targetData.length; i++) {
    const rawName = String(targetData[i]?.[1] ?? '').trim();
    if (!rawName) continue;
    const rowNum = i + 1;
    rowByName[normName(rawName)] = rowNum;
    rowByTokens[sortTokens(rawName)] = rowNum;
    const parts = rawName.split(',');
    if (parts.length >= 2) {
      const lastP = normName(parts[0]);
      const firstTok = normName(parts[1]).split(' ')[0] || '';
      if (lastP && firstTok) rowByLastFirst[`${lastP}|${firstTok}`] = rowNum;
    }
  }

  const rowByLrn: Record<string, number> = {};
  if (titles.includes('Info')) {
    const infoRange = encodeURIComponent(`'Info'!A16:B300`);
    const infoRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${infoRange}`,
      { headers },
    );
    if (infoRes.ok) {
      const infoValues = ((await infoRes.json()) as { values?: string[][] }).values ?? [];
      for (let i = 0; i < infoValues.length; i++) {
        const infoLrn = normLrn(infoValues[i]?.[0]);
        const infoName = String(infoValues[i]?.[1] ?? '').trim();
        if (!infoLrn) continue;
        let matchedRow =
          (infoName && (rowByName[normName(infoName)] || rowByTokens[sortTokens(infoName)])) || null;
        if (!matchedRow && infoName) {
          const ip = infoName.split(',');
          if (ip.length >= 2) {
            const il = normName(ip[0]);
            const ift = normName(ip[1]).split(' ')[0] || '';
            if (il && ift) matchedRow = rowByLastFirst[`${il}|${ift}`] || null;
          }
        }
        // Fallback: Info Row 16 maps to Term Row 9 (1-based: (16 + i) - 7 = 9 + i)
        if (!matchedRow && 9 + i <= targetData.length) {
          matchedRow = 9 + i;
        }
        if (matchedRow) {
          rowByLrn[infoLrn] = matchedRow;
        }
      }
    }
  }

  // 3. Prepare atomic batchUpdate data
  const dataUpdates: Array<{ range: string; values: Array<Array<number>> }> = [];
  if (hps && hps > 0) {
    dataUpdates.push({
      range: `'${resolvedSheet}'!${targetColumn}${hpsRow}`,
      values: [[hps]],
    });
  }

  let updated = 0;
  const unmatched: string[] = [];

  for (const item of rows) {
    let targetRow: number | null = null;
    const itemLrn = normLrn(item.lrn);
    if (itemLrn && rowByLrn[itemLrn]) {
      targetRow = rowByLrn[itemLrn];
    }
    if (!targetRow && item.fullName) {
      targetRow = rowByName[normName(item.fullName)] || rowByTokens[sortTokens(item.fullName)] || null;
    }
    if (!targetRow && item.lastName && item.firstName) {
      const lfKey = `${normName(item.lastName)}|${normName(item.firstName).split(' ')[0] || ''}`;
      targetRow = rowByLastFirst[lfKey] || null;
    }

    if (targetRow) {
      dataUpdates.push({
        range: `'${resolvedSheet}'!${targetColumn}${targetRow}`,
        values: [[item.score]],
      });
      updated++;
    } else {
      unmatched.push(`${item.lrn ? `${item.lrn} - ` : ''}${item.fullName || 'Unknown'}`);
    }
  }

  if (dataUpdates.length > 0) {
    const batchRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: dataUpdates,
        }),
      },
    );
    if (!batchRes.ok) {
      const errText = await batchRes.text();
      throw new Error(`Failed writing scores to Google Sheet (${batchRes.status}): ${errText}`);
    }
  }

  return {
    sheetName: resolvedSheet,
    updated,
    unmatchedCount: unmatched.length,
    unmatched: unmatched.slice(0, 10),
  };
}
