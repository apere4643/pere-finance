/**
 * Pere Finance - Google sync backend (Google Apps Script Web App).
 *
 * Setup (once): paste this file into a new project at script.google.com, select the
 * function "setup" and press Run. Approve the permissions. The Execution log shows your
 * SYNC KEY. Then Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone)
 * and copy the Web app URL. Enter the URL and key in the app (More > Sync & settings).
 *
 * Data lives in the Google Sheet "Pere Finance Data" (one tab per type) and receipt
 * photos in the Drive folder "Pere Finance Receipts". Every request must include the key.
 */

var SHEET_NAME = 'Pere Finance Data';
var FOLDER_NAME = 'Pere Finance Receipts';
var SYS_HEADERS = ['Deleted', 'id', 'updatedAt', 'rev', '_json'];

function money_(v) { return v === '' || v == null || isNaN(Number(v)) ? '' : Number(v); }
function txt_(v) {
  if (v == null) return '';
  var s = String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s; // never let a value become a formula
}

/* One tab per data type. Columns match the Pere Finance Tracker spreadsheet. */
var COLLS = {
  tx: { tab: 'Transactions', headers: ['Date', 'Section', 'Type', 'Category', 'Description', 'Amount', 'Account', 'Notes', 'Receipt'],
    row: function (r) { return [txt_(r.date), txt_(r.section), txt_(r.type), txt_(r.category), txt_(r.description), money_(r.amount), txt_(r.account), txt_(r.notes), txt_(r.receiptUrl)]; } },
  accounts: { tab: 'Accounts', headers: ['Account name', 'Bank', 'Opening balance', 'Notes'],
    row: function (r) { return [txt_(r.name), txt_(r.bank), money_(r.opening), txt_(r.notes)]; } },
  insurance: { tab: 'Insurance', headers: ['Policy', 'Insurer', 'Covers', 'Section', 'Premium', 'Frequency', 'Renewal date', 'Notes'],
    row: function (r) { return [txt_(r.policy), txt_(r.insurer), txt_(r.covers), txt_(r.section), money_(r.premium), txt_(r.frequency), txt_(r.renewal), txt_(r.notes)]; } },
  subs: { tab: 'Subscriptions', headers: ['Service', 'Section', 'Cost', 'Frequency', 'Renewal/next billing date', 'Account', 'Active', 'Notes'],
    row: function (r) { return [txt_(r.service), txt_(r.section), money_(r.cost), txt_(r.frequency), txt_(r.renewal), txt_(r.account), r.active === false ? 'No' : 'Yes', txt_(r.notes)]; } },
  assets: { tab: 'Assets', headers: ['Asset', 'Type', 'Section', 'Purchase date', 'Purchase price', 'Current est. value', 'Serial/Rego', 'Notes'],
    row: function (r) { return [txt_(r.name), txt_(r.type), txt_(r.section), txt_(r.purchaseDate), money_(r.purchasePrice), money_(r.value), txt_(r.serial), txt_(r.notes)]; } },
  maint: { tab: 'Maintenance', headers: ['Date', 'Asset', 'Work done', 'Cost', 'Odometer/Hours', 'Next service due', 'Notes'],
    row: function (r) { return [txt_(r.date), txt_(r.asset), txt_(r.work), money_(r.cost), money_(r.odo), txt_(r.next), txt_(r.notes)]; } },
  gc: { tab: 'Grasscut Log', headers: ['Date', 'Job/Client', 'Start km', 'End km', 'Km', 'Fuel litres', 'Fuel cost', 'Purchases', 'Purchase cost', 'Notes'],
    row: function (r) {
      var km = (r.startKm === '' || r.startKm == null || r.endKm === '' || r.endKm == null) ? '' : Number(r.endKm) - Number(r.startKm);
      return [txt_(r.date), txt_(r.job), money_(r.startKm), money_(r.endKm), km, money_(r.litres), money_(r.fuelCost), txt_(r.purchases), money_(r.purchaseCost), txt_(r.notes)];
    } }
};
var COLL_KEYS = ['tx', 'accounts', 'insurance', 'subs', 'assets', 'maint', 'gc'];

function props_() { return PropertiesService.getScriptProperties(); }

/** Run this once from the editor. Creates the Sheet, tabs, Drive folder and the sync key. */
function setup() {
  var p = props_();
  var ss = null, id = p.getProperty('SHEET_ID');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) { ss = SpreadsheetApp.create(SHEET_NAME); p.setProperty('SHEET_ID', ss.getId()); }
  COLL_KEYS.forEach(function (k) { sheetFor_(ss, k); });
  var first = ss.getSheets()[0];
  if (first && first.getName() === 'Sheet1' && ss.getSheets().length > 1) ss.deleteSheet(first);
  var folder = null, fid = p.getProperty('FOLDER_ID');
  if (fid) { try { folder = DriveApp.getFolderById(fid); } catch (e) { folder = null; } }
  if (!folder) { folder = DriveApp.createFolder(FOLDER_NAME); p.setProperty('FOLDER_ID', folder.getId()); }
  var key = p.getProperty('SYNC_KEY');
  if (!key) { key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); p.setProperty('SYNC_KEY', key); }
  if (!p.getProperty('REV')) p.setProperty('REV', '0');
  Logger.log('Sheet: ' + ss.getUrl());
  Logger.log('Receipts folder id: ' + folder.getId());
  Logger.log('SYNC KEY (enter this in the app on both phones): ' + key);
  return { sheetUrl: ss.getUrl(), folderId: folder.getId(), key: key };
}

/** Shows the existing key again in the Execution log. */
function showKey() { Logger.log('SYNC KEY: ' + props_().getProperty('SYNC_KEY')); return props_().getProperty('SYNC_KEY'); }

function sheetFor_(ss, k) {
  var c = COLLS[k], sh = ss.getSheetByName(c.tab);
  if (!sh) {
    sh = ss.insertSheet(c.tab);
    var headers = c.headers.concat(SYS_HEADERS), n = headers.length;
    sh.getRange(1, 1, 1, n).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    // Keep text and dates exactly as typed (no auto-conversion); amounts stay numbers.
    var numCols = { 'Amount': 1, 'Opening balance': 1, 'Premium': 1, 'Cost': 1, 'Purchase price': 1, 'Current est. value': 1, 'Odometer/Hours': 1, 'Start km': 1, 'End km': 1, 'Km': 1, 'Fuel litres': 1, 'Fuel cost': 1, 'Purchase cost': 1, 'rev': 1 };
    for (var i = 0; i < n; i++) sh.getRange(2, i + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat(numCols[headers[i]] ? '#,##0.00' : '@');
  }
  return sh;
}

function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e) {
  var key = e && e.parameter ? e.parameter.key : '';
  if (!checkKey_(key)) return out_({ ok: false, error: 'bad key' });
  return out_({ ok: true, app: 'pere-finance', rev: Number(props_().getProperty('REV') || 0) });
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e && e.postData ? e.postData.contents : ''); } catch (err) { return out_({ ok: false, error: 'bad request' }); }
  if (!body || !checkKey_(body.key)) return out_({ ok: false, error: 'bad key' });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) { return out_({ ok: false, error: 'busy, try again' }); }
  try {
    if (body.action === 'ping') return out_({ ok: true, app: 'pere-finance', rev: Number(props_().getProperty('REV') || 0) });
    if (body.action === 'sync') return out_(sync_(body));
    if (body.action === 'putReceipt') return out_(putReceipt_(body));
    if (body.action === 'getReceipt') return out_(getReceipt_(body));
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function checkKey_(key) {
  var real = props_().getProperty('SYNC_KEY');
  if (!real || typeof key !== 'string' || key.length !== real.length) return false;
  var diff = 0;
  for (var i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0;
}

function ss_() {
  var id = props_().getProperty('SHEET_ID');
  if (!id) throw new Error('Run setup first');
  return SpreadsheetApp.openById(id);
}
function folder_() {
  var id = props_().getProperty('FOLDER_ID');
  if (!id) throw new Error('Run setup first');
  return DriveApp.getFolderById(id);
}

/** Push changes (last write wins by updatedAt) then return everything changed since `since`. */
function sync_(body) {
  var ss = ss_(), p = props_();
  var rev = Number(p.getProperty('REV') || 0), since = Number(body.since || 0);
  var changes = body.changes || {}, applied = 0, skipped = 0, result = {};
  COLL_KEYS.forEach(function (k) {
    var c = COLLS[k], sh = sheetFor_(ss, k), width = c.headers.length + SYS_HEADERS.length;
    var idCol = c.headers.length + 1; // 0-based index of 'id' within row
    var last = sh.getLastRow();
    var data = last > 1 ? sh.getRange(2, 1, last - 1, width).getValues() : [];
    var index = {};
    for (var i = 0; i < data.length; i++) index[String(data[i][idCol])] = i;
    var incoming = Array.isArray(changes[k]) ? changes[k] : [];
    var appends = [];
    incoming.forEach(function (rec) {
      if (!rec || typeof rec.id !== 'string' || !rec.id || typeof rec.updatedAt !== 'string') { skipped++; return; }
      var at = index[rec.id];
      if (at != null) {
        var curAt = '';
        try { curAt = String(JSON.parse(String(data[at][idCol + 3])).updatedAt || ''); } catch (err) { curAt = ''; }
        if (curAt >= rec.updatedAt) { skipped++; return; }
      }
      rev++;
      var row = rowFor_(k, rec, rev);
      if (at != null) { data[at] = row; sh.getRange(at + 2, 1, 1, width).setValues([row]); }
      else { index[rec.id] = data.length; data.push(row); appends.push(row); }
      if (k === 'tx' && rec.deleted && rec.receiptFileId) trashReceipt_(rec.receiptFileId);
      applied++;
    });
    if (appends.length) sh.getRange(sh.getLastRow() + 1, 1, appends.length, width).setValues(appends);
    var out = [];
    for (var j = 0; j < data.length; j++) {
      if (Number(data[j][idCol + 2]) > since) {
        try { out.push(JSON.parse(String(data[j][idCol + 3]))); } catch (err) { /* skip damaged row */ }
      }
    }
    result[k] = out;
  });
  p.setProperty('REV', String(rev));
  return { ok: true, rev: rev, applied: applied, skipped: skipped, changes: result };
}

function rowFor_(k, rec, rev) {
  var c = COLLS[k], cells;
  if (rec.deleted) { cells = c.headers.map(function () { return ''; }); cells[0] = '(deleted)'; }
  else cells = c.headers.length ? c.row(rec) : [];
  return cells.concat([rec.deleted ? 'Yes' : '', rec.id, rec.updatedAt, rev, JSON.stringify(rec)]);
}

function putReceipt_(body) {
  if (typeof body.id !== 'string' || !/^[A-Za-z0-9-]{6,64}$/.test(body.id) || typeof body.data !== 'string') return { ok: false, error: 'bad receipt' };
  var folder = folder_(), name = body.id + '.jpg';
  var existing = folder.getFilesByName(name);
  if (existing.hasNext()) { var f0 = existing.next(); return { ok: true, fileId: f0.getId(), url: f0.getUrl() }; }
  var blob = Utilities.newBlob(Utilities.base64Decode(body.data), body.mime || 'image/jpeg', name);
  var f = folder.createFile(blob);
  return { ok: true, fileId: f.getId(), url: f.getUrl() };
}

function inFolder_(file) {
  var fid = props_().getProperty('FOLDER_ID'), parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === fid) return true;
  return false;
}

function getReceipt_(body) {
  if (typeof body.fileId !== 'string' || !body.fileId) return { ok: false, error: 'bad file id' };
  var f;
  try { f = DriveApp.getFileById(body.fileId); } catch (err) { return { ok: false, error: 'receipt not found' }; }
  if (!inFolder_(f) || (f.isTrashed && f.isTrashed())) return { ok: false, error: 'receipt not found' };
  var b = f.getBlob();
  return { ok: true, mime: b.getContentType() || 'image/jpeg', data: Utilities.base64Encode(b.getBytes()) };
}

function trashReceipt_(fileId) {
  try { var f = DriveApp.getFileById(fileId); if (inFolder_(f)) f.setTrashed(true); } catch (err) { /* already gone */ }
}
