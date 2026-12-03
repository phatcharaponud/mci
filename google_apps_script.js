// ===== Google Apps Script สำหรับ RCA Cloud Sync =====
// วิธีติดตั้ง:
// 1. เปิด Google Sheet: https://docs.google.com/spreadsheets/d/1V-0tLZMIQLWdzRYekl_KF8lxezNbP7POqjDhI7m75A4/edit
// 2. ไปที่เมนู Extensions > Apps Script
// 3. ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดนี้ลงไป
// 4. กด Deploy > New deployment
//    - Select type: Web app
//    - Execute as: Me
//    - Who has access: Anyone
// 5. กด Deploy แล้วคัดลอก URL ที่ได้
// 6. นำ URL ไปใส่ในไฟล์ rca_app.html ที่บรรทัด const GAS_URL='...'
//
// หมายเหตุ: ถ้าแก้ไขโค้ดนี้ ต้อง Deploy > Manage deployments > แก้ไข Version เป็น "New version" แล้วกด Deploy ใหม่
// =====================================================

var SHEET_NAME = 'RCA_Data';
var HEADERS = ['ID', 'เรื่อง', 'หน่วยงาน', 'วันที่', 'ความรุนแรง', 'สถานะ', 'JSON_Data'];

function getOrCreateSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.getRange('A1:G1').setFontWeight('bold').setBackground('#1a5276').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(2, 280);
    sheet.setColumnWidth(3, 160);
    sheet.setColumnWidth(4, 110);
    sheet.setColumnWidth(5, 110);
    sheet.setColumnWidth(6, 110);
    sheet.setColumnWidth(7, 80);
    // ซ่อน column G (JSON_Data) เพื่อความเรียบร้อย
    sheet.hideColumns(7);
  }
  return sheet;
}

// GET = อ่านข้อมูล (RCA หรือ Schedules)
function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || '';

    // อ่านกำหนดการ RCA
    if (action === 'schedules') {
      var schSheet = getOrCreateScheduleSheet();
      var lastRow = schSheet.getLastRow();
      if (lastRow < 2) return ContentService.createTextOutput('[]').setMimeType(ContentService.MimeType.JSON);
      var data = schSheet.getRange(2, 1, lastRow - 1, 7).getDisplayValues();
      var result = [];
      for (var i = 0; i < data.length; i++) {
        if (data[i][0]) result.push({id:data[i][0],title:data[i][1],department:data[i][2],rcaDate:data[i][3],rcaTime:data[i][4],location:data[i][5]});
      }
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }

    // อ่านข้อมูล RCA (default)
    var sheet = getOrCreateSheet();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return ContentService.createTextOutput('[]').setMimeType(ContentService.MimeType.JSON);
    }
    var data = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
    var result = [];
    for (var i = 0; i < data.length; i++) {
      try {
        var json = data[i][6]; // Column G = full JSON data
        if (json) result.push(JSON.parse(json));
      } catch(err) {
        // skip invalid rows
      }
    }
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    return ContentService.createTextOutput(JSON.stringify({error: err.message})).setMimeType(ContentService.MimeType.JSON);
  }
}

// POST = บันทึกข้อมูล RCA
function doPost(e) {
  try {
    var body = e.postData.contents;
    var parsed = JSON.parse(body);

    // Line Webhook: จด Group ID เมื่อบอทถูกเชิญเข้ากลุ่ม หรือมีคนพิมพ์ "groupid" ในกลุ่ม
    if (parsed.events && Array.isArray(parsed.events)) {
      handleLineEvents(parsed.events);
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
    }

    // ประกาศโพสต์ใหม่จากกระดานแลกเปลี่ยน (ต้องมาก่อนส่วนบันทึก RCA ด้านล่าง)
    if (parsed.action === 'announce') {
      var r = announceBoardPost(parsed.idToken, parsed.data || {});
      return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
    }

    // บันทึกกำหนดการ RCA (Schedule)
    if (parsed.action === 'schedules' && parsed.data) {
      saveSchedule(parsed.data);
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok', type: 'schedules' })).setMimeType(ContentService.MimeType.JSON);
    }

    // ปกติ = บันทึกข้อมูล RCA (รับเฉพาะ array เท่านั้น กันคำขออื่นล้างชีต)
    if (!Array.isArray(parsed)) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'unknown request' })).setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreateSheet();
    var records = parsed;

    // Clear old data (keep header row)
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, HEADERS.length).clearContent();
    }

    // Write all records as rows
    if (records.length > 0) {
      var rows = records.map(function(r) {
        return [
          r.id || '',
          r.title || '',
          r.department || '',
          r.date || '',
          (r.sevL || '') + '/' + (r.sevN || ''),
          r.followUpStatus === 'completed' ? 'เสร็จ' : r.followUpStatus === 'in_progress' ? 'ดำเนินการ' : 'รอ',
          JSON.stringify(r)
        ];
      });
      sheet.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
    }

    return ContentService.createTextOutput(
      JSON.stringify({ status: 'ok', count: records.length })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: 'error', message: err.message })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

// ===== Line Webhook Handler =====
// ตั้ง Webhook URL ใน LINE Developers = URL ของ Web app นี้ แล้วเปิด "Use webhook"
// - เชิญบอทเข้ากลุ่ม → บอททักทายในกลุ่ม (ไม่แสดง Group ID) และจด ID ไว้ที่ชีต "Line_IDs"
// - ผู้ดูแลรันฟังก์ชัน useLatestGroupId() จาก Apps Script → ตั้ง LINE_GROUP_ID ให้อัตโนมัติ
//   (ไม่ต้องคัดลอก ID เอง และคนในกลุ่มไม่เห็น ID)
// - ถ้าตั้ง ADMIN_LINE_USER_ID ไว้ บอทจะส่ง Group ID ให้ผู้ดูแลทางแชทส่วนตัวด้วย
//   หา User ID ของตัวเอง: แชทส่วนตัวกับน้องริ้กกี้ แล้วพิมพ์ myid
// เพื่อความปลอดภัย webhook ไม่เปลี่ยนกลุ่มปลายทางเอง (Apps Script อ่าน header ลายเซ็นของ LINE ไม่ได้)
function handleLineEvents(events) {
  for (var i = 0; i < events.length; i++) {
    var ev = events[i] || {};
    var src = ev.source || {};
    var text = ev.type === 'message' && ev.message && ev.message.type === 'text' ? String(ev.message.text || '').trim() : '';

    // แชทส่วนตัว: พิมพ์ myid เพื่อดู User ID ของตัวเอง (เห็นเฉพาะคนที่พิมพ์)
    if (src.type === 'user' && /^(myid|my id|ไอดีของฉัน)$/i.test(text) && ev.replyToken && LINE_TOKEN) {
      lineApi('reply', { replyToken: ev.replyToken, messages: [{ type: 'text',
        text: 'User ID ของคุณ:\n' + src.userId + '\n\nถ้าเป็นผู้ดูแลระบบ ใส่ค่านี้ใน Script Properties ชื่อ ADMIN_LINE_USER_ID เพื่อรับ Group ID ทางแชทส่วนตัว' }] });
      continue;
    }

    // พิมพ์ขึ้นต้นด้วย "น้องริ้กกี้" / "ริ้กกี้" / "rikky" → ตอบการ์ดเมนู
    if (text && RIKKY_CALL.test(text) && ev.replyToken && LINE_TOKEN) {
      replyRikkyMenu(ev.replyToken, src);
      continue;
    }

    var id = src.groupId || src.roomId || '';
    if (!id) continue;
    var isJoin = ev.type === 'join';
    var asked = /^(groupid|group id|ไอดีกลุ่ม)$/i.test(text);
    if (!isJoin && !asked) continue;
    try { saveLineId(src.groupId ? 'group' : 'room', id, isJoin ? 'บอทถูกเชิญเข้ากลุ่ม' : 'ขอ Group ID ในกลุ่ม'); } catch (e) {}
    if (!LINE_TOKEN) continue;
    var adminId = SCRIPT_PROPS.getProperty('ADMIN_LINE_USER_ID') || '';
    if (adminId) {
      lineApi('push', { to: adminId, messages: [{ type: 'text',
        text: '🔐 Group ID ของกลุ่มที่เชิญน้องริ้กกี้ (เห็นเฉพาะคุณ):\n' + id +
              '\n\nตั้งเป็นกลุ่มแจ้งเตือน: รันฟังก์ชัน useLatestGroupId ใน Apps Script' }] });
    }
    if (ev.replyToken) {
      lineApi('reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text: isJoin
        ? 'สวัสดีครับ 🙏 น้องริ้กกี้ RM พร้อมแจ้งเตือนกำหนดการ RCA และข่าวสารจากระบบ RCA Management System'
        : 'บันทึกรหัสกลุ่มไว้ให้ผู้ดูแลระบบแล้วครับ' + (adminId ? ' (ส่งทางแชทส่วนตัว)' : ' (ดูในชีต Line_IDs)') }] });
    }
  }
}

// ===== การ์ดเมนูน้องริ้กกี้ (ตอบเมื่อมีคนเรียกชื่อ) =====
// รองรับการสะกดหลายแบบ: น้องริ้กกี้ / น้องริ๊กกี้ / ริกกี้ / Rikky ฯลฯ (ต้องอยู่ต้นข้อความ)
var RIKKY_CALL = /^\s*(@?\s*น้อง\s*)?ร[ิี][้๊]?ก+[ี][้๊]?|^\s*@?\s*rikk?y/i;
var SITE = 'https://rca-up-hospital.web.app/?openExternalBrowser=1';
var MENU_COOLDOWN_SEC = 20; // กันเรียกเมนูรัว ๆ ในแชทเดียวกัน

// กำหนดการ RCA ภายใน n วันข้างหน้า (จากชีต RCA_Schedule)
function upcomingSchedules(days) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SCHEDULE_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getDisplayValues();
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var d = parseDateBE(rows[i][3]);
    if (!d) continue;
    d.setHours(0, 0, 0, 0);
    var diff = Math.round((d - today) / 86400000);
    if (diff >= 0 && diff <= days) out.push({ diff: diff, date: rows[i][3], title: rows[i][1], dept: rows[i][2], time: rows[i][4], place: rows[i][5] });
  }
  out.sort(function(a, b) { return a.diff - b.diff || String(a.time).localeCompare(String(b.time)); });
  return out;
}

function buildRikkyMenu() {
  var list = upcomingSchedules(7);
  var items = [];
  list.slice(0, 5).forEach(function(x) {
    var when = x.diff === 0 ? 'วันนี้' : x.diff === 1 ? 'พรุ่งนี้' : x.date;
    items.push({ type: 'box', layout: 'vertical', margin: 'md', contents: [
      { type: 'text', text: when + (x.time ? ' · ' + x.time + ' น.' : ''), size: 'xs', color: '#e67e22', weight: 'bold' },
      { type: 'text', text: x.title || '-', size: 'sm', color: '#1f2d3d', wrap: true, weight: 'bold' },
      { type: 'text', text: [x.dept, x.place].filter(String).join(' · ') || '-', size: 'xs', color: '#7f8c8d', wrap: true }
    ]});
  });
  if (!items.length) items.push({ type: 'text', text: 'ไม่มีกำหนดการ RCA ใน 7 วันข้างหน้า', size: 'sm', color: '#7f8c8d', margin: 'md' });
  if (list.length > 5) items.push({ type: 'text', text: 'และอีก ' + (list.length - 5) + ' รายการ ดูในปฏิทิน RCA', size: 'xs', color: '#7f8c8d', margin: 'md' });

  var btn = function(label, hash, primary) {
    return { type: 'button', style: primary ? 'primary' : 'secondary', height: 'sm', color: primary ? '#1a5276' : '#eaf2f8',
             action: { type: 'uri', label: label, uri: SITE + hash } };
  };
  var alt = 'น้องริ้กกี้ RM: เมนูระบบ RCA' + (list.length ? ' · กำหนดการ RCA 7 วันข้างหน้า ' + list.length + ' รายการ' : '');
  return {
    type: 'flex', altText: alt,
    contents: { type: 'bubble', size: 'mega',
      header: { type: 'box', layout: 'vertical', backgroundColor: '#1a5276', paddingAll: '16px', contents: [
        { type: 'text', text: 'น้องริ้กกี้ RM', size: 'xs', color: '#ffffffcc' },
        { type: 'text', text: 'สวัสดีครับ มีอะไรให้ช่วยครับ 🙏', weight: 'bold', size: 'lg', color: '#ffffff', wrap: true, margin: 'sm' }] },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: [
        { type: 'text', text: '📅 กำหนดการ RCA 7 วันข้างหน้า', weight: 'bold', size: 'sm', color: '#0e2f44' },
        { type: 'separator', margin: 'sm' }].concat(items) },
      footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '12px', contents: [
        btn('🏥 เข้าระบบ RCA', '#form', true),
        btn('📅 ปฏิทิน RCA', '#cal'),
        btn('💬 กระดาน & RM News', '#board'),
        btn('🤖 น้องริ้กกี้ AI', '#ai'),
        btn('📖 คู่มือการใช้งาน', '#manual'),
        { type: 'text', text: 'พิมพ์ "น้องริ้กกี้" เพื่อเปิดเมนูนี้อีกครั้ง', size: 'xxs', color: '#95a5a6', align: 'center', margin: 'sm' }] }
    }
  };
}

function replyRikkyMenu(replyToken, src) {
  var chat = src.groupId || src.roomId || src.userId || 'x';
  var cache = CacheService.getScriptCache();
  if (cache.get('menu_' + chat)) return; // เพิ่งตอบไปเมื่อครู่ ไม่ตอบซ้ำ
  cache.put('menu_' + chat, '1', MENU_COOLDOWN_SEC);
  var msg;
  try { msg = buildRikkyMenu(); } catch (e) { Logger.log('build menu failed: ' + e.message); }
  if (msg && USE_FLEX && lineApi('reply', { replyToken: replyToken, messages: [msg] })) return;
  // สำรอง: ข้อความธรรมดา
  var list = []; try { list = upcomingSchedules(7); } catch (e) {}
  var text = 'สวัสดีครับ 🙏 น้องริ้กกี้ RM\n\n📅 กำหนดการ RCA 7 วันข้างหน้า\n'
    + (list.length ? list.slice(0, 5).map(function(x) { return '• ' + x.date + (x.time ? ' ' + x.time + ' น.' : '') + ' ' + x.title + (x.dept ? ' (' + x.dept + ')' : ''); }).join('\n') : '• ไม่มีกำหนดการ')
    + '\n\n🏥 เข้าระบบ RCA: ' + SITE + '#form\n📖 คู่มือ: ' + SITE + '#manual';
  var target = src.groupId || src.roomId || src.userId;
  if (!lineApi('reply', { replyToken: replyToken, messages: [{ type: 'text', text: text }] }) && target) {
    lineApi('push', { to: target, messages: [{ type: 'text', text: text }] });
  }
}

// ทดสอบส่งการ์ดเมนูเข้ากลุ่ม (รันจาก Apps Script Editor)
function testRikkyMenu() {
  if (!LINE_GROUP_ID) { Logger.log('ยังไม่ได้ตั้ง LINE_GROUP_ID'); return; }
  var ok = lineApi('push', { to: LINE_GROUP_ID, messages: [buildRikkyMenu()] });
  Logger.log(ok ? 'ส่งการ์ดเมนูแล้ว' : 'ส่งไม่สำเร็จ ดู log ด้านบน');
}

// รันจาก Apps Script Editor: ตั้งกลุ่มแจ้งเตือนเป็นกลุ่มล่าสุดที่เชิญน้องริ้กกี้ (จากชีต Line_IDs)
function useLatestGroupId() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Line_IDs');
  if (!sheet || sheet.getLastRow() < 2) { Logger.log('ยังไม่มี Group ID — เชิญน้องริ้กกี้เข้ากลุ่มก่อน'); return; }
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    if (rows[i][0] === 'group' || rows[i][0] === 'room') {
      SCRIPT_PROPS.setProperty('LINE_GROUP_ID', String(rows[i][1]));
      Logger.log('ตั้ง LINE_GROUP_ID เรียบร้อย (บันทึกเมื่อ ' + rows[i][3] + ') — รัน testLineNotification เพื่อทดสอบ');
      return;
    }
  }
  Logger.log('ไม่พบ Group ID ในชีต Line_IDs');
}

// หมายเหตุ: Google Apps Script Web App ตอบ 302 redirect ซึ่ง Line Webhook
// ต้องการ 200 OK ตรงๆ ดังนั้น Webhook verify จะ error
// แต่ Line ยังส่ง event มาได้ (แค่ verify ไม่ผ่าน)
// ถ้าต้องการ Webhook ที่ verify ผ่าน ใช้ Cloud Functions หรือ Heroku แทน
//
// === วิธีรับ Group ID แบบไม่ต้องใช้ Webhook ===
// 1. ใส่ LINE_TOKEN ใน Script Properties (Project Settings)
// 2. เชิญ Bot เข้ากลุ่ม Line
// 3. รันฟังก์ชัน getGroupIdFromRecentChats() จาก Apps Script Editor
// 4. ดูผลที่ Sheet "Line_IDs"

// ดึง Group ID จาก Bot ที่เข้าร่วมกลุ่มอยู่
function getGroupIdFromRecentChats() {
  if (!LINE_TOKEN) {
    Logger.log('ERROR: กรุณาใส่ LINE_TOKEN ใน Script Properties ก่อน');
    return;
  }

  // ใช้ Line Get Bot Info API เพื่อตรวจว่า Bot ทำงานได้
  try {
    var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/info', {
      headers: { 'Authorization': 'Bearer ' + LINE_TOKEN }
    });
    var botInfo = JSON.parse(res.getContentText());
    Logger.log('Bot: ' + botInfo.displayName + ' (userId: ' + botInfo.userId + ')');
  } catch(err) {
    Logger.log('ERROR: LINE_TOKEN ไม่ถูกต้อง - ' + err.message);
    return;
  }

  Logger.log('');
  Logger.log('=== วิธีรับ Group ID ===');
  Logger.log('1. เชิญ Bot เข้ากลุ่ม Line ที่ต้องการ');
  Logger.log('2. ในกลุ่ม เปิด URL นี้ในเบราว์เซอร์มือถือ:');
  Logger.log('   line://nv/chat');
  Logger.log('3. หรือใช้วิธีดังนี้:');
  Logger.log('');
  Logger.log('วิธีง่ายที่สุด: ใส่ Group ID ด้วยตนเอง');
  Logger.log('- เปิด LINE Official Account Manager (manager.line.biz)');
  Logger.log('- ไปที่ Chat > เลือกกลุ่ม > ดู URL จะมี Group ID');
  Logger.log('');
  Logger.log('หรือ: ใช้ LIFF URL ด้านล่างเปิดในกลุ่ม แล้วกรอก Group ID ด้วยตนเอง');
  Logger.log('');
  Logger.log('Bot User ID ของคุณ: ' + botInfo.userId);
  Logger.log('นำ User ID นี้ไปใส่ LINE_GROUP_ID ได้ ถ้าต้องการแจ้งเตือนแชทส่วนตัว');

  // บันทึก Bot User ID ลง Sheet
  saveLineId('user', botInfo.userId, botInfo.displayName + ' (Bot)');
}

// บันทึก Group ID ด้วยตนเอง - รันจาก Apps Script แล้วแก้ ID
function saveGroupIdManually() {
  // ===== แก้ไข Group ID ตรงนี้ =====
  var groupId = '';  // ← ใส่ Group ID ที่ได้จาก LINE OA Manager
  var groupName = 'ทีม RCA'; // ← ใส่ชื่อกลุ่ม
  // ==================================

  if (!groupId) {
    Logger.log('กรุณาใส่ groupId ในฟังก์ชัน saveGroupIdManually() ก่อนรัน');
    return;
  }
  saveLineId('group', groupId, groupName);
  Logger.log('บันทึก Group ID เรียบร้อย: ' + groupId);
  Logger.log('นำ ID นี้ไปใส่ที่ LINE_GROUP_ID ด้านบน');
}

function saveLineId(type, id, label) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Line_IDs');
  if (!sheet) {
    sheet = ss.insertSheet('Line_IDs');
    sheet.getRange('A1:D1').setValues([['ประเภท', 'ID', 'ชื่อ', 'วันที่บันทึก']]);
    sheet.getRange('A1:D1').setFontWeight('bold').setBackground('#06c755').setFontColor('#fff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(2, 350);
  }
  // เช็คซ้ำ
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var existing = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
    for (var i = 0; i < existing.length; i++) {
      if (existing[i][0] === id) { Logger.log('ID นี้มีอยู่แล้ว'); return; }
    }
  }
  sheet.appendRow([type, id, label, new Date().toISOString()]);
}

// ส่งข้อความทดสอบหา User ID ของตัวเอง (แชทส่วนตัว)
function testSendToMyself() {
  if (!LINE_TOKEN) { Logger.log('ใส่ LINE_TOKEN ใน Script Properties ก่อน'); return; }
  try {
    var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/info', {
      headers: { 'Authorization': 'Bearer ' + LINE_TOKEN }
    });
    var botInfo = JSON.parse(res.getContentText());
    Logger.log('Bot OK: ' + botInfo.displayName);
  } catch(err) {
    Logger.log('LINE_TOKEN ผิด: ' + err.message);
  }
}

// ฟังก์ชันทดสอบ - รันจาก Apps Script Editor เพื่อเช็คว่า Sheet ทำงานปกติ
function testSetup() {
  var sheet = getOrCreateSheet();
  Logger.log('Sheet "' + SHEET_NAME + '" ready. Rows: ' + sheet.getLastRow());
  Logger.log('Test passed!');
}

// =====================================================
// ===== Line OA Notification สำหรับปฏิทิน RCA =====
// =====================================================
// วิธีตั้งค่า:
// 1. สร้าง Line Official Account ที่ https://developers.line.biz/
// 2. เปิด Messaging API แล้วคัดลอก Channel Access Token
// 3. ใส่ Token ใน Script Properties ชื่อ LINE_TOKEN (Project Settings → Script Properties)
// 4. สร้าง Sheet ชื่อ "RCA_Schedule" (หรือจะสร้างอัตโนมัติจากฟังก์ชัน)
// 5. ตั้ง Trigger: Apps Script > Triggers > Add Trigger
//    - Function: checkAndNotify
//    - Event source: Time-driven
//    - Type: Day timer
//    - Time: 07:00 - 08:00 (ก่อนเข้างาน)
//    - ตรวจ Project Settings → Time zone ให้เป็น (GMT+07:00) Bangkok
// =====================================================

// ค่าลับไม่เขียนไว้ในโค้ด — เก็บใน Script Properties:
//   Apps Script → ⚙️ Project Settings → Script Properties → Add script property
//   LINE_TOKEN    = Channel access token (long-lived)
//   LINE_GROUP_ID = Group ID ของกลุ่ม RM (ขึ้นต้นด้วย C...)
var SCRIPT_PROPS = PropertiesService.getScriptProperties();
var LINE_TOKEN = SCRIPT_PROPS.getProperty('LINE_TOKEN') || '';
var LINE_GROUP_ID = SCRIPT_PROPS.getProperty('LINE_GROUP_ID') || '';
var USE_FLEX = true;    // true = ส่งเป็นข้อความการ์ด (ถ้าส่งไม่สำเร็จจะส่งเป็นข้อความธรรมดาแทน), false = ข้อความธรรมดาเสมอ
var APP_URL = 'https://rca-up-hospital.web.app/?openExternalBrowser=1#cal';

// จำนวนวันหลังประชุม RCA ที่ต้องส่งรายงาน ใช้เมื่อกำหนดการไม่ได้ระบุไว้
var DEFAULT_DUE_DAYS = 7;
var SCHEDULE_SHEET = 'RCA_Schedule';

function getOrCreateScheduleSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SCHEDULE_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SCHEDULE_SHEET);
    sheet.getRange('A1:H1').setValues([['ID', 'เรื่อง', 'หน่วยงาน', 'วันที่', 'เวลา', 'สถานที่', 'ส่งรายงานภายใน(วัน)', 'แจ้งเตือนแล้ว']]);
    sheet.getRange('A1:H1').setFontWeight('bold').setBackground('#e67e22').setFontColor('#fff');
    sheet.setFrozenRows(1);
  } else if (String(sheet.getRange('G1').getValue()).indexOf('ส่งรายงาน') < 0) {
    // อัปเกรดชีตเดิมที่มี 7 คอลัมน์ ให้มีคอลัมน์ "ส่งรายงานภายใน(วัน)" แทรกก่อน "แจ้งเตือนแล้ว"
    sheet.insertColumnBefore(7);
    sheet.getRange('G1').setValue('ส่งรายงานภายใน(วัน)')
      .setFontWeight('bold').setBackground('#e67e22').setFontColor('#fff');
    var n = sheet.getLastRow() - 1;
    if (n > 0) sheet.getRange(2, 7, n, 1).setValue(DEFAULT_DUE_DAYS);
  }
  return sheet;
}

// เรียก LINE Messaging API (push / reply) คืนค่า true ถ้าสำเร็จ
function lineApi(kind, payload) {
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + kind, {
    method: 'post', muteHttpExceptions: true,
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + LINE_TOKEN },
    payload: JSON.stringify(payload)
  });
  var code = res.getResponseCode();
  if (code !== 200) Logger.log('LINE ' + kind + ' error ' + code + ': ' + res.getContentText());
  return code === 200;
}

// ส่งข้อความผ่าน Line OA: ส่งการ์ดก่อน ถ้าไม่สำเร็จส่งข้อความธรรมดาแทน
// message = ข้อความธรรมดา (ใช้เป็นข้อความสำรอง), card = {color, head, title, rows:[[ป้าย, ค่า]], note}
function sendLineMessage(message, card) {
  if (!LINE_TOKEN || !LINE_GROUP_ID) {
    Logger.log('LINE_TOKEN หรือ LINE_GROUP_ID ยังไม่ได้ตั้งค่าใน Script Properties');
    return false;
  }
  if (USE_FLEX && card) {
    var ok = lineApi('push', { to: LINE_GROUP_ID, messages: [buildFlexCard(card, message)] });
    if (ok) { Logger.log('Line card sent: ' + card.head); return true; }
    Logger.log('ส่งการ์ดไม่สำเร็จ จะส่งเป็นข้อความธรรมดาแทน');
  }
  var sent = lineApi('push', { to: LINE_GROUP_ID, messages: [{ type: 'text', text: message }] });
  if (sent) Logger.log('Line text sent: ' + message.substring(0, 50));
  return sent;
}

// สร้างข้อความการ์ด (Flex Message) — altText คือข้อความที่แสดงในรายการแชทและการแจ้งเตือนบนมือถือ
function buildFlexCard(c, altText) {
  var rows = (c.rows || []).filter(function(r) { return r[1]; }).map(function(r) {
    return { type: 'box', layout: 'baseline', spacing: 'sm', contents: [
      { type: 'text', text: r[0], size: 'sm', color: '#7f8c8d', flex: 3 },
      { type: 'text', text: String(r[1]), size: 'sm', color: '#1f2d3d', flex: 7, wrap: true, weight: r[2] ? 'bold' : 'regular' }
    ]};
  });
  var body = [{ type: 'text', text: c.title || '-', weight: 'bold', size: 'md', wrap: true, color: '#0e2f44' },
              { type: 'separator', margin: 'md' },
              { type: 'box', layout: 'vertical', margin: 'md', spacing: 'sm', contents: rows }];
  if (c.note) body.push({ type: 'box', layout: 'vertical', margin: 'lg', paddingAll: '10px', cornerRadius: '8px',
    backgroundColor: '#f4f6f8', contents: [{ type: 'text', text: c.note, size: 'sm', wrap: true, color: '#1f2d3d' }] });
  return {
    type: 'flex', altText: String(altText || c.head).substring(0, 400),
    contents: { type: 'bubble', size: 'mega',
      header: { type: 'box', layout: 'vertical', backgroundColor: c.color || '#1a5276', paddingAll: '16px', contents: [
        { type: 'text', text: 'น้องริ้กกี้ RM · RCA Management System', size: 'xxs', color: '#ffffffcc' },
        { type: 'text', text: c.head, weight: 'bold', size: 'lg', color: '#ffffff', wrap: true, margin: 'sm' }] },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: body },
      footer: { type: 'box', layout: 'vertical', paddingAll: '12px', contents: [
        { type: 'button', style: 'primary', height: 'sm', color: c.color || '#1a5276',
          action: { type: 'uri', label: c.btn || 'เปิดระบบ RCA', uri: c.url || APP_URL } }] }
    }
  };
}

// Parse วันที่ DD/MM/YYYY (ค.ศ.) → Date object
// รองรับข้อมูลเก่าที่เป็นปี พ.ศ. (>2500) ด้วย
function parseDateBE(dateStr) {
  var p = String(dateStr).split('/');
  if (p.length !== 3) return null;
  var y = parseInt(p[2], 10);
  if (y > 2500) y -= 543; // legacy พ.ศ. data
  return new Date(y, parseInt(p[1], 10) - 1, parseInt(p[0], 10));
}

// ฟังก์ชันหลัก - เรียกจาก Daily Trigger
function checkAndNotify() {
  var sheet = getOrCreateScheduleSheet();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  var data = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
  var today = new Date();
  today.setHours(0, 0, 0, 0);

  for (var i = 0; i < data.length; i++) {
    var id = data[i][0];
    var title = data[i][1];
    var dept = data[i][2];
    var dateStr = data[i][3];
    var time = data[i][4];
    var location = data[i][5];
    var dueDays = parseInt(data[i][6], 10);
    if (!dueDays || dueDays < 1) dueDays = DEFAULT_DUE_DAYS;
    var notified = data[i][7] || '';

    if (!dateStr) continue;
    var rcaDate = parseDateBE(dateStr);
    if (!rcaDate) continue;
    rcaDate.setHours(0, 0, 0, 0);

    var diffDays = Math.round((rcaDate - today) / (1000 * 60 * 60 * 24));

    // แจ้งเตือน 3 วันก่อนทำ RCA
    if (diffDays === 3 && notified.indexOf('3d') < 0) {
      var msg = '📅 แจ้งเตือน: กำหนดทำ RCA อีก 3 วัน\n\n'
        + '📋 เรื่อง: ' + title + '\n'
        + '🏥 หน่วยงาน: ' + dept + '\n'
        + '📆 วันที่: ' + dateStr + '\n'
        + (time ? '⏰ เวลา: ' + time + '\n' : '')
        + (location ? '📍 สถานที่: ' + location + '\n' : '')
        + '\nกรุณาเตรียมข้อมูลและผู้เข้าร่วมให้พร้อม';
      sendLineMessage(msg, { color: '#1a5276', head: '📅 อีก 3 วัน ประชุม RCA', title: title,
        rows: [['หน่วยงาน', dept, true], ['วันที่', dateStr, true], ['เวลา', time], ['สถานที่', location]],
        note: 'กรุณาเตรียมข้อมูลและผู้เข้าร่วมให้พร้อม' });
      sheet.getRange(i + 2, 8).setValue(notified + '3d,');
      notified += '3d,';
    }

    // กำหนดส่งรายงาน = วันประชุม RCA + จำนวนวันที่กำหนดไว้
    // daysLeft > 0 คือยังเหลืออีกกี่วันจึงจะครบกำหนด
    var daysLeft = diffDays + dueDays;

    // แจ้งเตือนหน่วยงาน ล่วงหน้า 3 วันก่อนครบกำหนดส่งรายงาน
    if (daysLeft === 3 && notified.indexOf('due3', 0) < 0) {
      var due = new Date(rcaDate.getTime());
      due.setDate(due.getDate() + dueDays);
      var msg2 = '⏳ แจ้งเตือนหน่วยงาน: อีก 3 วันครบกำหนดส่งรายงาน RCA\n\n'
        + '🏥 หน่วยงาน: ' + dept + '\n'
        + '📋 เรื่อง: ' + title + '\n'
        + '📆 ประชุม RCA เมื่อ: ' + dateStr + '\n'
        + '🗓 ครบกำหนดส่งรายงาน: ' + formatDate(due) + ' (ภายใน ' + dueDays + ' วันหลังประชุม)\n\n'
        + '✅ กรุณาดำเนินการให้แล้วเสร็จ:\n'
        + '1. บันทึกรายงาน RCA ฉบับสมบูรณ์ในระบบ\n'
        + '2. บันทึกการแก้ไขในระบบ HRMS';
      sendLineMessage(msg2, { color: '#e67e22', head: '⏳ อีก 3 วัน ครบกำหนดส่งรายงาน RCA', title: title,
        rows: [['หน่วยงาน', dept, true], ['ประชุม RCA', dateStr], ['ครบกำหนดส่ง', formatDate(due) + ' (ภายใน ' + dueDays + ' วัน)', true]],
        note: '1. บันทึกรายงาน RCA ฉบับสมบูรณ์ในระบบ\n2. บันทึกการแก้ไขในระบบ HRMS' });
      sheet.getRange(i + 2, 8).setValue(notified + 'due3,');
      notified += 'due3,';
    }

    // แจ้งเตือนในวันครบกำหนดส่งรายงาน
    if (daysLeft === 0 && notified.indexOf('due0', 0) < 0) {
      var msg3 = '🔔 แจ้งเตือนหน่วยงาน: วันนี้ครบกำหนดส่งรายงาน RCA\n\n'
        + '🏥 หน่วยงาน: ' + dept + '\n'
        + '📋 เรื่อง: ' + title + '\n'
        + '📆 ประชุม RCA เมื่อ: ' + dateStr + '\n\n'
        + '⚠️ กรุณาส่งรายงานฉบับสมบูรณ์และบันทึกในระบบ HRMS วันนี้';
      sendLineMessage(msg3, { color: '#c0392b', head: '🔔 วันนี้ครบกำหนดส่งรายงาน RCA', title: title,
        rows: [['หน่วยงาน', dept, true], ['ประชุม RCA', dateStr]],
        note: 'กรุณาส่งรายงานฉบับสมบูรณ์และบันทึกในระบบ HRMS วันนี้' });
      sheet.getRange(i + 2, 8).setValue(notified + 'due0,');
    }
  }
}

// แปลง Date เป็น DD/MM/YYYY (ปี ค.ศ.) ให้ตรงกับรูปแบบที่ใช้ทั้งระบบ
function formatDate(d) {
  var p = function(n) { return (n < 10 ? '0' : '') + n; };
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
}

// บันทึกกำหนดการจากหน้าเว็บ (เรียกผ่าน POST ?action=schedule)
function saveSchedule(schedules) {
  var sheet = getOrCreateScheduleSheet();
  var lastRow = sheet.getLastRow();

  // เก็บสถานะ "แจ้งเตือนแล้ว" ของเดิมไว้ก่อน แล้วนำกลับมาใส่ตาม ID
  // ไม่เช่นนั้นทุกครั้งที่หน้าเว็บ sync สถานะจะถูกล้าง และ Line จะแจ้งซ้ำ
  var prevNotified = {};
  if (lastRow > 1) {
    var old = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
    for (var j = 0; j < old.length; j++) {
      if (old[j][0]) prevNotified[old[j][0]] = old[j][7] || '';
    }
    sheet.getRange(2, 1, lastRow - 1, 8).clearContent();
  }

  if (schedules.length > 0) {
    var rows = schedules.map(function(s) {
      return [s.id || '', s.title || '', s.department || '', s.rcaDate || '', s.rcaTime || '',
              s.location || '', s.dueDays || DEFAULT_DUE_DAYS, prevNotified[s.id] || ''];
    });
    sheet.getRange(2, 1, rows.length, 8).setValues(rows);
    // กำหนดรูปแบบคอลัมน์วันที่และเวลาเป็น text เพื่อไม่ให้ Sheets แปลงเป็น Date object
    sheet.getRange(2, 4, rows.length, 2).setNumberFormat('@');
  }
}

// =====================================================
// ===== ประชาสัมพันธ์โพสต์ใหม่จากกระดานแลกเปลี่ยน =====
// =====================================================
// หน้าเว็บส่ง Firebase ID token มาด้วย → ตรวจกับ Google ว่าเป็นผู้ใช้จริง (@up.ac.th)
// และอ่านเอกสารผู้ใช้ใน Firestore ด้วยสิทธิ์ของผู้ใช้คนนั้น ต้องมีสถานะ approved จึงจะส่ง
var FIREBASE_API_KEY = 'AIzaSyAoaSDiYzeDeQHmZVl9wMXWSXGBvuJO1i8'; // web API key สาธารณะของโปรเจกต์ (ไม่ใช่ความลับ)
var FIREBASE_PROJECT = 'rca-up-hospital';
var BOARD_URL = 'https://rca-up-hospital.web.app/?openExternalBrowser=1#board';
var ANNOUNCE_PER_USER_HOUR = 5;   // จำกัดจำนวนประกาศต่อคนต่อชั่วโมง
var ANNOUNCE_TOTAL_HOUR = 20;     // จำกัดจำนวนประกาศรวมต่อชั่วโมง

function verifyFirebaseUser(idToken) {
  if (!idToken) throw new Error('no token');
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    // ถ้า API key ถูกจำกัดให้ใช้จากเว็บ RCA เท่านั้น ต้องส่ง Referer ของเว็บไปด้วย
    headers: { Referer: 'https://rca-up-hospital.web.app/' },
    payload: JSON.stringify({ idToken: idToken })
  });
  if (res.getResponseCode() !== 200) throw new Error('ตรวจ token ไม่ผ่าน (HTTP ' + res.getResponseCode() + '): ' + res.getContentText().substring(0, 300));
  var u = (JSON.parse(res.getContentText()).users || [])[0];
  if (!u || !/@up\.ac\.th$/i.test(u.email || '')) throw new Error('not an up.ac.th account');
  var doc = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + FIREBASE_PROJECT +
    '/databases/(default)/documents/users/' + encodeURIComponent(u.localId), {
    headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true });
  if (doc.getResponseCode() !== 200) throw new Error('อ่านข้อมูลผู้ใช้ไม่ได้ (HTTP ' + doc.getResponseCode() + '): ' + doc.getContentText().substring(0, 300));
  var f = JSON.parse(doc.getContentText()).fields || {};
  var val = function(k) { return f[k] && f[k].stringValue ? f[k].stringValue : ''; };
  if (val('status') !== 'approved') throw new Error('ผู้ใช้ยังไม่ได้รับอนุมัติ (status=' + val('status') + ')');
  return { uid: u.localId, email: u.email, fullName: val('fullName') || u.email, department: val('department') };
}

function announceBoardPost(idToken, data) {
  var user;
  Logger.log('ได้รับคำขอประกาศ: ' + String(data.title || '').substring(0, 80));
  try { user = verifyFirebaseUser(idToken); } catch (e) { Logger.log('ไม่ส่งประกาศ: ' + e.message); return { status: 'error', message: 'unauthorized' }; }
  var title = String(data.title || '').replace(/\s+/g, ' ').trim().substring(0, 150);
  if (!title) return { status: 'error', message: 'no title' };
  var cache = CacheService.getScriptCache();
  // กันส่งซ้ำโพสต์เดิม และจำกัดจำนวนครั้ง
  var postKey = 'ann_post_' + String(data.postId || title).substring(0, 100);
  if (cache.get(postKey)) { Logger.log('ไม่ส่งซ้ำ: โพสต์นี้เพิ่งประกาศไปแล้ว'); return { status: 'ok', duplicate: true }; }
  var userKey = 'ann_user_' + user.uid, totalKey = 'ann_total';
  var nUser = parseInt(cache.get(userKey) || '0', 10), nTotal = parseInt(cache.get(totalKey) || '0', 10);
  if (nUser >= ANNOUNCE_PER_USER_HOUR || nTotal >= ANNOUNCE_TOTAL_HOUR) { Logger.log('ไม่ส่งประกาศ: เกินจำนวนที่กำหนดต่อชั่วโมง'); return { status: 'error', message: 'rate limited' }; }
  cache.put(userKey, String(nUser + 1), 3600); cache.put(totalKey, String(nTotal + 1), 3600);

  var when = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm') + ' น.';
  var cat = data.category === 'RM News' ? 'RM News' : 'RCA';
  var author = user.fullName + (user.department ? ' · ' + user.department : '');
  var text = '📣 ข่าวสารใหม่ จากกระดานแลกเปลี่ยน\n\n'
    + '📌 ' + title + '\n'
    + '🏷 หมวด: ' + cat + '\n'
    + '🗓 วันที่แจ้ง: ' + when + '\n'
    + '✍️ ผู้แจ้ง: ' + author + '\n\n'
    + 'อ่านรายละเอียด: ' + BOARD_URL;
  var ok = sendLineMessage(text, { color: '#16a085', head: '📣 ข่าวสารใหม่ จากกระดานแลกเปลี่ยน', title: title,
    rows: [['หมวด', cat, true], ['วันที่แจ้ง', when], ['ผู้แจ้ง', author]],
    btn: 'อ่านในระบบ RCA', url: BOARD_URL });
  if (ok) cache.put(postKey, '1', 21600); // จดว่าประกาศแล้วเฉพาะเมื่อส่งสำเร็จ จะได้กดส่งใหม่ได้ถ้าครั้งแรกล้มเหลว
  return { status: ok ? 'ok' : 'error' };
}

// ทดสอบการ์ดข่าวสาร (ไม่ตรวจผู้ใช้)
function testAnnounceCard() {
  sendLineMessage('ตัวอย่าง: ข่าวสารใหม่ จากกระดานแลกเปลี่ยน', { color: '#16a085', head: '📣 ข่าวสารใหม่ จากกระดานแลกเปลี่ยน',
    title: 'ตัวอย่างหัวข้อข่าว RM News', rows: [['หมวด', 'RM News', true],
    ['วันที่แจ้ง', Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm') + ' น.'], ['ผู้แจ้ง', 'ผู้ใช้ ตัวอย่าง · งานบริหารความเสี่ยง']],
    btn: 'อ่านในระบบ RCA', url: BOARD_URL });
}

// ทดสอบส่ง Line (การ์ด ถ้าไม่ได้จะเป็นข้อความธรรมดา)
function testLineNotification() {
  sendLineMessage('🔔 ทดสอบแจ้งเตือน RCA Management System\nระบบแจ้งเตือนทำงานปกติ', {
    color: '#27ae60', head: '🔔 ทดสอบการแจ้งเตือน', title: 'ระบบแจ้งเตือน RCA ทำงานปกติ',
    rows: [['ส่งถึง', 'กลุ่มนี้'], ['รูปแบบ', 'ข้อความการ์ด']], note: 'ถ้าเห็นการ์ดนี้ แปลว่าตั้งค่าเรียบร้อยแล้ว' });
}

// ดูตัวอย่างการ์ดทั้ง 3 แบบในกลุ่ม (ไม่บันทึกสถานะแจ้งเตือน)
function testAllCards() {
  sendLineMessage('ตัวอย่าง: อีก 3 วัน ประชุม RCA', { color: '#1a5276', head: '📅 อีก 3 วัน ประชุม RCA', title: 'RCA: ตัวอย่างเรื่อง',
    rows: [['หน่วยงาน', 'งานพยาบาลแผนก ER', true], ['วันที่', '10/12/2026', true], ['เวลา', '13:30'], ['สถานที่', 'ห้องประชุม 2']],
    note: 'กรุณาเตรียมข้อมูลและผู้เข้าร่วมให้พร้อม' });
  sendLineMessage('ตัวอย่าง: อีก 3 วัน ครบกำหนดส่งรายงาน', { color: '#e67e22', head: '⏳ อีก 3 วัน ครบกำหนดส่งรายงาน RCA', title: 'RCA: ตัวอย่างเรื่อง',
    rows: [['หน่วยงาน', 'งานพยาบาลแผนก ER', true], ['ประชุม RCA', '03/12/2026'], ['ครบกำหนดส่ง', '10/12/2026 (ภายใน 7 วัน)', true]],
    note: '1. บันทึกรายงาน RCA ฉบับสมบูรณ์ในระบบ\n2. บันทึกการแก้ไขในระบบ HRMS' });
  sendLineMessage('ตัวอย่าง: วันนี้ครบกำหนดส่งรายงาน', { color: '#c0392b', head: '🔔 วันนี้ครบกำหนดส่งรายงาน RCA', title: 'RCA: ตัวอย่างเรื่อง',
    rows: [['หน่วยงาน', 'งานพยาบาลแผนก ER', true], ['ประชุม RCA', '03/12/2026']],
    note: 'กรุณาส่งรายงานฉบับสมบูรณ์และบันทึกในระบบ HRMS วันนี้' });
}
