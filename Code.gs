// ===== CONFIG (edit these to make it yours) =====
const CONFIG = {
  STUDIO_NAME: 'CQ Studio',        // shown in the page header
  OPEN_HOUR: 10,                   // first slot starts 10:00
  CLOSE_HOUR: 18,                  // last slot is 17:00–18:00
  SLOT_MINUTES: 60,                // fixed hourly slots
  DAYS_AHEAD: 14,                  // booking window from today
  CLOSED_WEEKDAYS: [1],            // 0=Sun … 6=Sat; 1 = closed Mondays
  BOOKINGS_TAB: 'Bookings',
};

const THAI_WEEKDAYS_ = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const THAI_MONTHS_ = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

// ===== DEV SETUP (already run once — kept commented for reference/reuse) =====
// function devSetupBookingsSheet() {
//   const ss = SpreadsheetApp.getActiveSpreadsheet();
//   let sheet = ss.getSheetByName(CONFIG.BOOKINGS_TAB);
//   if (!sheet) sheet = ss.insertSheet(CONFIG.BOOKINGS_TAB);
//
//   const headers = ['Timestamp', 'Date', 'Time', 'Name', 'Phone', 'Note', 'Ref'];
//   sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
//
//   // Date/Time columns must stay plain text or Sheets will coerce "10:00" into a time value.
//   sheet.getRange(2, 2, sheet.getMaxRows() - 1, 2).setNumberFormat('@');
// }

// ===== WEB APP (doGet) =====
function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(CONFIG.STUDIO_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ===== SERVER API =====
function getInitData() {
  const dates = [];
  const today = new Date();
  for (let i = 0; i < CONFIG.DAYS_AHEAD; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    if (CONFIG.CLOSED_WEEKDAYS.indexOf(d.getDay()) !== -1) continue;
    dates.push({
      date: formatDateStr_(d),
      label: formatThaiLabel_(d),
    });
  }
  return {
    studioName: CONFIG.STUDIO_NAME,
    dates: dates,
  };
}

function getSlots(dateStr) {
  return generateSlots_(dateStr).map(function (time) {
    return { time: time, available: !isBooked_(dateStr, time) };
  });
}

// ===== SHEET HELPERS =====
function getSheet_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.BOOKINGS_TAB);
}

function isBooked_(dateStr, timeStr) {
  const sheet = getSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const rows = sheet.getRange(2, 2, lastRow - 1, 2).getDisplayValues(); // Date, Time
  return rows.some(function (row) {
    return row[0] === dateStr && row[1] === timeStr;
  });
}

// ===== DOMAIN LOGIC =====
function generateSlots_(dateStr) {
  const slots = [];
  const totalMinutes = (CONFIG.CLOSE_HOUR - CONFIG.OPEN_HOUR) * 60;
  const slotCount = totalMinutes / CONFIG.SLOT_MINUTES;
  for (let i = 0; i < slotCount; i++) {
    const startMinutes = i * CONFIG.SLOT_MINUTES;
    const hour = CONFIG.OPEN_HOUR + Math.floor(startMinutes / 60);
    const minute = startMinutes % 60;
    slots.push(Utilities.formatString('%02d:%02d', hour, minute));
  }
  return slots;
}

function formatDateStr_(date) {
  const y = date.getFullYear();
  const m = ('0' + (date.getMonth() + 1)).slice(-2);
  const d = ('0' + date.getDate()).slice(-2);
  return y + '-' + m + '-' + d;
}

function formatThaiLabel_(date) {
  return THAI_WEEKDAYS_[date.getDay()] + ' ' + date.getDate() + ' ' + THAI_MONTHS_[date.getMonth()];
}

// ===== CHECKPOINT 1 TEMP TEST (already run once — kept commented for reference/reuse) =====
// function tempTestCheckpoint1() {
//   const init = getInitData();
//   Logger.log('getInitData(): %s', JSON.stringify(init, null, 2));
//
//   const today = formatDateStr_(new Date());
//   Logger.log('getSlots(%s): %s', today, JSON.stringify(getSlots(today), null, 2));
// }
