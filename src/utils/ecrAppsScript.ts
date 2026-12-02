export interface EcrColumnPreset {
  id: string;
  label: string;
  column: string;
}

export const ECR_COLUMN_PRESETS: readonly EcrColumnPreset[] = [
  { id: 'st1', label: 'ST 1 (Quarterly Assessment • Col AC)', column: 'AC' },
  { id: 'st2', label: 'ST 2 (Quarterly Assessment • Col AD)', column: 'AD' },
  { id: 'te', label: 'Term Exam / TE (Quarterly • Col AE)', column: 'AE' },
  { id: 'q1', label: 'Long Quiz / WW 1 (Q1 • Col C)', column: 'C' },
  { id: 'q2', label: 'Long Quiz / WW 2 (Q2 • Col D)', column: 'D' },
  { id: 'q3', label: 'Long Quiz / WW 3 (Q3 • Col E)', column: 'E' },
  { id: 'q4', label: 'Long Quiz / WW 4 (Q4 • Col F)', column: 'F' },
  { id: 'q5', label: 'Long Quiz / WW 5 (Q5 • Col G)', column: 'G' },
  { id: 'q6', label: 'Long Quiz / WW 6 (Q6 • Col H)', column: 'H' },
  { id: 'q7', label: 'Long Quiz / WW 7 (Q7 • Col I)', column: 'I' },
  { id: 'q8', label: 'Long Quiz / WW 8 (Q8 • Col J)', column: 'J' },
  { id: 'q9', label: 'Long Quiz / WW 9 (Q9 • Col K)', column: 'K' },
  { id: 'q10', label: 'Long Quiz / WW 10 (Q10 • Col L)', column: 'L' },
] as const;

export const KEYPOP_ECR_APPS_SCRIPT = `/**
 * KeyPop -> Google Sheets eCR Auto-Sync Script
 * 1. Open your eCR Google Sheet -> Extensions -> Apps Script
 * 2. Paste this code, Save, then click Deploy -> New deployment -> Web app
 *    (Execute as: Me | Who has access: Anyone)
 * 3. Copy the Web App URL and paste it in KeyPop's eCR Sync setup.
 */
function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = payload.sheetName ? ss.getSheetByName(payload.sheetName) : ss.getSheets()[0];
    if (!sheet) {
      return jsonOut({ ok: false, error: 'Sheet tab not found: ' + payload.sheetName });
    }

    var data = sheet.getDataRange().getValues();
    if (data.length === 0) {
      return jsonOut({ ok: false, error: 'Sheet is empty.' });
    }

    // 1. Resolve target column (exact column letter like "AC", "AD", "AE", "C", or header text)
    var targetCol = -1; // 0-based
    var colSpec = (payload.targetColumn || '').trim();
    if (/^[A-Za-z]{1,2}$/.test(colSpec)) {
      targetCol = colLetterToIndex(colSpec);
    } else if (colSpec) {
      var needle = colSpec.toLowerCase();
      for (var r = 0; r < Math.min(12, data.length); r++) {
        for (var c = 0; c < data[r].length; c++) {
          var cell = String(data[r][c] || '').trim().toLowerCase();
          if (cell === needle || cell.indexOf(needle) !== -1) {
            targetCol = c;
            break;
          }
        }
        if (targetCol !== -1) break;
      }
    }

    if (targetCol === -1) {
      return jsonOut({ ok: false, error: 'Could not find column "' + colSpec + '" in ' + sheet.getName() });
    }

    // Optional: update Highest Possible Score (Row 8) if provided
    if (payload.hps && Number(payload.hps) > 0) {
      var hpsRow = Number(payload.hpsRow || 8);
      sheet.getRange(hpsRow, targetCol + 1).setValue(Number(payload.hps));
    }

    // 2. Locate Name / LRN columns (defaults to Column B for eCR)
    var nameCol = 1; // Column B
    var lrnCol = -1;
    for (var hr = 0; hr < Math.min(12, data.length); hr++) {
      for (var hc = 0; hc < data[hr].length; hc++) {
        var h = String(data[hr][hc] || '').trim().toLowerCase();
        if (lrnCol === -1 && (h === 'lrn' || h.indexOf('learner reference') !== -1)) lrnCol = hc;
        if (h === 'name' || h === 'learner name' || h.indexOf('learners name') !== -1) nameCol = hc;
      }
    }

    // 3. Build lookup map for student rows (supports "LASTNAME,FIRSTNAME MIDDLE" & "FIRSTNAME LASTNAME")
    var rowByKey = {};
    for (var rowIdx = 0; rowIdx < data.length; rowIdx++) {
      if (lrnCol !== -1) {
        var lrnVal = String(data[rowIdx][lrnCol] || '').trim().toLowerCase();
        if (lrnVal) rowByKey['lrn:' + lrnVal] = rowIdx + 1;
      }
      var rawName = String(data[rowIdx][nameCol] || '').trim();
      if (rawName) {
        rowByKey['name:' + normName(rawName)] = rowIdx + 1;
        rowByKey['tokens:' + sortTokens(rawName)] = rowIdx + 1;
        // Also index "LAST, FIRST" without middle name for flexible matching
        var parts = rawName.split(',');
        if (parts.length >= 2) {
          var lastP = normName(parts[0]);
          var firstTok = normName(parts[1]).split(' ')[0] || '';
          if (lastP && firstTok) {
            rowByKey['lf:' + lastP + '|' + firstTok] = rowIdx + 1;
          }
        }
      }
    }

    // 4. Write scores
    var updated = 0;
    var unmatched = [];
    var rows = payload.rows || [];
    for (var i = 0; i < rows.length; i++) {
      var item = rows[i];
      var targetRow = null;
      if (item.lrn) {
        targetRow = rowByKey['lrn:' + String(item.lrn).trim().toLowerCase()];
      }
      if (!targetRow && item.fullName) {
        targetRow =
          rowByKey['name:' + normName(item.fullName)] ||
          rowByKey['tokens:' + sortTokens(item.fullName)];
      }
      if (!targetRow && item.lastName && item.firstName) {
        var lfKey = 'lf:' + normName(item.lastName) + '|' + (normName(item.firstName).split(' ')[0] || '');
        targetRow = rowByKey[lfKey];
      }

      if (targetRow) {
        sheet.getRange(targetRow, targetCol + 1).setValue(item.score);
        updated++;
      } else {
        unmatched.push(item.fullName || item.lrn || 'Unknown');
      }
    }

    return jsonOut({
      ok: true,
      sheetName: sheet.getName(),
      targetColumn: colSpec,
      updated: updated,
      unmatchedCount: unmatched.length,
      unmatched: unmatched.slice(0, 10),
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function colLetterToIndex(letter) {
  var s = letter.toUpperCase();
  var col = 0;
  for (var i = 0; i < s.length; i++) {
    col = col * 26 + (s.charCodeAt(i) - 64);
  }
  return col - 1;
}

function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function sortTokens(s) {
  return normName(s).split(' ').filter(Boolean).sort().join(' ');
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
