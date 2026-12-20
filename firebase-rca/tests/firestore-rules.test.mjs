// ทดสอบ firestore.rules กับ Firestore Emulator
// วิธีรัน: npm i firebase-tools @firebase/rules-unit-testing@5 firebase@12
//         npx firebase emulators:exec --only firestore --project rca-test "node tests/firestore-rules.test.mjs"
// (ต้องตั้ง emulators.firestore.port = 8088 ใน firebase.json หรือแก้ port ด้านล่าง)
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, arrayUnion, deleteField, runTransaction, serverTimestamp, FieldPath } from 'firebase/firestore';
const ADMIN = 'phatcharapon.ud@up.ac.th';
const env = await initializeTestEnvironment({ projectId: 'rca-test', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8088 } });
const as = (uid, email) => env.authenticatedContext(uid, { email: email || uid + '@up.ac.th' }).firestore();
let pass = 0, fail = 0;
async function t(name, expect, fn) {
  try { await (expect ? assertSucceeds(fn()) : assertFails(fn())); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.log('  ✗', name, '—', e.message.slice(0, 120)); }
}
// ข้อมูลตั้งต้น
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'users/admin'), { email: ADMIN, status: 'approved', role: 'admin', department: 'RM' });
  await setDoc(doc(db, 'users/er1'), { email: 'er1@up.ac.th', fullName: 'ER One', status: 'approved', role: 'user', department: 'ER', pinHash: 'h' });
  await setDoc(doc(db, 'users/er2'), { email: 'er2@up.ac.th', fullName: 'ER Two', status: 'approved', role: 'user', department: 'ER' });
  await setDoc(doc(db, 'users/ph1'), { email: 'ph1@up.ac.th', fullName: 'Pharm', status: 'approved', role: 'user', department: 'Pharmacy' });
  await setDoc(doc(db, 'users/pend'), { email: 'pend@up.ac.th', fullName: 'Pending', status: 'pending', role: 'user', department: 'ER' });
  await setDoc(doc(db, 'users/rej'), { email: 'rej@up.ac.th', fullName: 'Rejected', status: 'rejected', role: 'user', department: 'ER' });
  await setDoc(doc(db, 'rca/RCA-001'), { title: 'ER case', ownerUid: 'er1', ownerEmail: 'er1@up.ac.th', ownerDept: 'ER', collaborators: ['ph1'] });
  await setDoc(doc(db, 'rca/RCA-002'), { title: 'Pharm case', ownerUid: 'ph1', ownerDept: 'Pharmacy', collaborators: [] });
  await setDoc(doc(db, 'settings/ai'), { geminiKey: 'k' });
  await setDoc(doc(db, 'users/icu1'), { email: 'icu1@up.ac.th', fullName: 'ICU One', status: 'approved', role: 'user', department: 'ICU' });
  await setDoc(doc(db, 'users/lab1'), { email: 'lab1@up.ac.th', fullName: 'Lab One', status: 'approved', role: 'user', department: 'Lab' });
  await setDoc(doc(db, 'users/ph2'), { email: 'ph2@up.ac.th', fullName: 'Pharm Two', status: 'approved', role: 'user', department: 'Pharmacy' });
  await setDoc(doc(db, 'rca/RCA-010'), { title: 'ER co-fix case', ownerUid: 'er1', ownerDept: 'ER', mainFixDept: 'ER', collaborators: [], coFixDepts: ['Pharmacy'] });
  await setDoc(doc(db, 'posts/p1'), { title: 'x', authorUid: 'er1' });
});
const adm = as('admin', ADMIN), er1 = as('er1'), er2 = as('er2'), ph1 = as('ph1'), pend = as('pend'), rej = as('rej'), nu = as('newbie');

console.log('users: สมัครและแก้โปรไฟล์ตัวเอง');
await t('สมัครใหม่ pending/user', true, () => setDoc(doc(nu, 'users/newbie'), { email: 'newbie@up.ac.th', fullName: 'N', department: 'ER', status: 'pending', role: 'user', createdAt: serverTimestamp() }));
await t('สมัครใหม่แต่ตั้ง status approved เอง', false, () => setDoc(doc(as('x1'), 'users/x1'), { email: 'x1@up.ac.th', status: 'approved', role: 'user' }));
await t('สมัครใหม่แต่ตั้ง role admin เอง', false, () => setDoc(doc(as('x2'), 'users/x2'), { email: 'x2@up.ac.th', status: 'pending', role: 'admin' }));
await t('สมัครด้วยอีเมลคนอื่น', false, () => setDoc(doc(as('x3'), 'users/x3'), { email: 'boss@up.ac.th', status: 'pending', role: 'user' }));
await t('สร้างเอกสารของ uid อื่น', false, () => setDoc(doc(nu, 'users/other'), { email: 'newbie@up.ac.th', status: 'pending', role: 'user' }));
await t('รออนุมัติ → อนุมัติตัวเอง', false, () => updateDoc(doc(pend, 'users/pend'), { status: 'approved' }));
await t('รออนุมัติ → แก้หน่วยงานตัวเอง', true, () => updateDoc(doc(pend, 'users/pend'), { department: 'ICU' }));
await t('อนุมัติแล้ว → ย้ายหน่วยงานตัวเอง', false, () => updateDoc(doc(er1, 'users/er1'), { department: 'Pharmacy' }));
await t('อนุมัติแล้ว → เปลี่ยนชื่อตัวเอง', false, () => updateDoc(doc(er1, 'users/er1'), { fullName: 'Someone Else' }));
await t('อนุมัติแล้ว → เปลี่ยน role เป็น admin', false, () => updateDoc(doc(er1, 'users/er1'), { role: 'admin' }));
await t('อนุมัติแล้ว → ตั้ง PIN ใหม่', true, () => updateDoc(doc(er1, 'users/er1'), { pinHash: 'h2', pinSalt: 's', pinFails: 0, pinLockUntil: null }));
await t('อนุมัติแล้ว → บันทึกเวลาเปิดดูกระดาน', true, () => updateDoc(doc(er1, 'users/er1'), { boardSeenAt: new Date() }));
await t('อนุมัติแล้ว → บันทึก PIN ผิด/ล็อก', true, () => updateDoc(doc(er1, 'users/er1'), { pinFails: 3, pinLockUntil: Date.now() + 900000 }));
await t('ถูกปฏิเสธ → ตั้งตัวเองกลับเป็น pending (ขอใหม่)', true, () => updateDoc(doc(rej, 'users/rej'), { status: 'pending' }));
await t('ถูกปฏิเสธ → ตั้งตัวเองเป็น approved', false, () => updateDoc(doc(as('rej'), 'users/rej'), { status: 'approved' }));
await t('อ่านโปรไฟล์ตัวเอง', true, () => getDoc(doc(er1, 'users/er1')));
await t('อ่านโปรไฟล์คนอื่น', false, () => getDoc(doc(er1, 'users/er2')));
console.log('users: Admin');
await t('Admin อ่านทุกคน', true, () => getDocs(collection(adm, 'users')));
await t('Admin อนุมัติ + กำหนดหน่วยงาน', true, () => updateDoc(doc(adm, 'users/pend'), { department: 'ER', status: 'approved', approvedAt: serverTimestamp() }));
await t('Admin รีเซ็ต PIN', true, () => updateDoc(doc(adm, 'users/er1'), { pinHash: deleteField(), pinSalt: deleteField() }));
await t('Admin เปลี่ยนบทบาท', true, () => updateDoc(doc(adm, 'users/er2'), { role: 'admin' }));
await t('Admin เข้าครั้งแรก สร้างเอกสารตัวเอง approved', true, () => setDoc(doc(as('admin2', ADMIN), 'users/admin2'), { email: ADMIN, status: 'approved', role: 'admin' }));

console.log('rca: อ่าน/สร้าง/แก้');
await t('ER อ่านรายการ ER', true, () => getDoc(doc(er2, 'rca/RCA-001')));
await t('ER อ่านรายการเภสัช', false, () => getDoc(doc(er2, 'rca/RCA-002')));
await t('ผู้ร่วมแก้ไขต่างหน่วยงานอ่านได้', true, () => getDoc(doc(ph1, 'rca/RCA-001')));
await t('query ตามหน่วยงาน', true, () => getDocs(query(collection(er2, 'rca'), where('ownerDept', '==', 'ER'))));
await t('รออนุมัติ (rej→pending) อ่านรายการ ER', false, () => getDoc(doc(rej, 'rca/RCA-001')));
await t('ตรวจเลขเอกสารว่าง (ไม่มีเอกสาร)', true, () => getDoc(doc(er2, 'rca/RCA-099')));
await t('จองเลขใหม่ด้วย transaction', true, () => runTransaction(er2, async tx => { const r = doc(er2, 'rca/RCA-003'); const s = await tx.get(r); if (s.exists()) throw new Error('taken'); tx.set(r, { title: 'n', ownerUid: 'er2', ownerDept: 'ER' }); }));
await t('เขียนทับเลขที่หน่วยงานอื่นใช้แล้ว', false, () => setDoc(doc(er2, 'rca/RCA-002'), { title: 'overwrite', ownerUid: 'er2', ownerDept: 'ER' }));
await t('สร้างในชื่อคนอื่น', false, () => setDoc(doc(er2, 'rca/RCA-004'), { title: 'n', ownerUid: 'er1', ownerDept: 'ER' }));
await t('รออนุมัติสร้าง RCA', false, () => setDoc(doc(rej, 'rca/RCA-005'), { title: 'n', ownerUid: 'rej', ownerDept: 'ER' }));
await t('ผู้ร่วมแก้ไขบันทึกเนื้อหา (merge ไม่มีช่องเจ้าของ)', true, () => setDoc(doc(ph1, 'rca/RCA-001'), { title: 'ER case edited', savedAt: 'now' }, { merge: true }));
await t('ผู้ร่วมแก้ไขเปลี่ยนรายชื่อผู้ร่วมแก้ไข', false, () => updateDoc(doc(ph1, 'rca/RCA-001'), { collaborators: ['ph1', 'er2'] }));
await t('ผู้ร่วมแก้ไขเปลี่ยนหน่วยงานเจ้าของ', false, () => updateDoc(doc(ph1, 'rca/RCA-001'), { ownerDept: 'Pharmacy' }));
await t('ผู้ร่วมแก้ไขยึดเป็นเจ้าของ', false, () => updateDoc(doc(ph1, 'rca/RCA-001'), { ownerUid: 'ph1' }));
await t('เจ้าของอนุมัติผู้ร่วมแก้ไข (arrayUnion)', true, () => updateDoc(doc(er1, 'rca/RCA-001'), { collaborators: arrayUnion('er2') }));
await t('เจ้าของโอนเจ้าของเอง', false, () => updateDoc(doc(er1, 'rca/RCA-001'), { ownerUid: 'er2' }));
await t('Admin ทำเครื่องหมายอ่านแล้ว', true, () => updateDoc(doc(adm, 'rca/RCA-002'), { adminViewed: true }));
await t('คนในหน่วยงานที่ไม่ใช่เจ้าของ/ผู้ร่วม แก้ไข', false, () => updateDoc(doc(as('er2b'), 'rca/RCA-002'), { title: 'x' }));
await t('ผู้ร่วมแก้ไขลบรายการ', false, () => deleteDoc(doc(ph1, 'rca/RCA-001')));
await t('เจ้าของลบรายการ', true, () => deleteDoc(doc(er2, 'rca/RCA-003')));

console.log('อื่น ๆ');
await t('ผู้ใช้อนุมัติแล้วอ่านคีย์ AI', true, () => getDoc(doc(er1, 'settings/ai')));
await t('ผู้ไม่อนุมัติอ่านคีย์ AI', false, () => getDoc(doc(nu, 'settings/ai')));
await t('ผู้ใช้ทั่วไปแก้ settings', false, () => setDoc(doc(er1, 'settings/ai'), { geminiKey: 'x' }));
await t('โพสต์ในชื่อตัวเอง', true, () => setDoc(doc(er1, 'posts/p2'), { title: 't', authorUid: 'er1' }));
await t('โพสต์ปลอมเป็นคนอื่น', false, () => setDoc(doc(er1, 'posts/p3'), { title: 't', authorUid: 'er2' }));
await t('ผู้ไม่อนุมัติอ่านกระดาน', false, () => getDocs(collection(nu, 'posts')));
await t('เจ้าของโพสต์ทำเครื่องหมายประกาศแล้ว', true, () => updateDoc(doc(er1, 'posts/p1'), { lineAnnouncedAt: serverTimestamp() }));
console.log('rca: หน่วยงานร่วมแก้ไข (co-fix)');
{
  const icu1 = as('icu1'), ph2 = as('ph2');
  const R = 'rca/RCA-010', L = 'rca/RCA-010/coFixLog';
  const note = (who, dept, extra) => ({ text: 'มาตรการของ ' + dept, byUid: who, byName: who, at: '2026-12-20', ...(extra || {}) });
  const acc = who => ({ uid: who, name: who, at: '2026-12-20' });
  const log = (who, type, dept, extra) => ({ type, dept, uid: who, name: who, at: '2026-12-20', ...(extra || {}) });
  await t('หน่วยงานที่ถูกระบุอ่านรายการได้', true, () => getDoc(doc(ph1, R)));
  await t('query ตามหน่วยงานร่วมแก้ไข', true, () => getDocs(query(collection(ph1, 'rca'), where('coFixDepts', 'array-contains', 'Pharmacy'))));
  await t('หน่วยงานที่ไม่ถูกระบุอ่านไม่ได้', false, () => getDoc(doc(icu1, R)));
  await t('ยังไม่รับทราบ เขียนรายละเอียด', false, () => updateDoc(doc(ph1, R), new FieldPath('coFixNotes', 'Pharmacy'), note('ph1', 'Pharmacy')));
  await t('หน่วยงานอื่นกดรับทราบ', false, () => updateDoc(doc(icu1, R), new FieldPath('coFixAccepted', 'ICU'), acc('icu1')));
  await t('รับทราบแทนหน่วยงานอื่น', false, () => updateDoc(doc(ph1, R), new FieldPath('coFixAccepted', 'ER'), acc('ph1')));
  await t('รับทราบแต่ลงชื่อคนอื่น', false, () => updateDoc(doc(ph1, R), new FieldPath('coFixAccepted', 'Pharmacy'), acc('ph2')));
  await t('กดรับทราบในนามหน่วยงาน (ชื่อตัวเอง)', true, () => updateDoc(doc(ph1, R), new FieldPath('coFixAccepted', 'Pharmacy'), acc('ph1')));
  await t('อีกคนในหน่วยงานกดรับทราบทับ', false, () => updateDoc(doc(ph2, R), new FieldPath('coFixAccepted', 'Pharmacy'), acc('ph2')));
  await t('คนที่ไม่ได้กดรับทราบ (หน่วยงานเดียวกัน) เขียนรายละเอียดได้', true, () => updateDoc(doc(ph2, R), new FieldPath('coFixNotes', 'Pharmacy'), note('ph2', 'Pharmacy')));
  await t('เขียนรายละเอียดของหน่วยงานตัวเอง', true, () => updateDoc(doc(ph1, R), new FieldPath('coFixNotes', 'Pharmacy'), note('ph1', 'Pharmacy')));
  await t('เขียนรายละเอียดของหน่วยงานหลัก/อื่น', false, () => updateDoc(doc(ph1, R), new FieldPath('coFixNotes', 'ER'), note('ph1', 'ER')));
  await t('ผู้ร่วมแก้ไขแก้เนื้อหาหลัก', false, () => updateDoc(doc(ph1, R), { title: 'hack' }));
  await t('แก้รายละเอียดพร้อมเนื้อหาหลัก', false, () => updateDoc(doc(ph1, R), new FieldPath('coFixNotes', 'Pharmacy'), note('ph1', 'Pharmacy'), 'title', 'hack'));
  await t('ผู้ร่วมแก้ไขเปลี่ยนรายชื่อหน่วยงานร่วม', false, () => updateDoc(doc(ph1, R), { coFixDepts: ['Pharmacy', 'ICU'] }));
  await t('รายละเอียดแอบอ้างผู้เขียน', false, () => updateDoc(doc(ph1, R), new FieldPath('coFixNotes', 'Pharmacy'), note('er1', 'Pharmacy')));
  await t('รายละเอียดยาวเกิน 5000 ตัวอักษร', false, () => updateDoc(doc(ph1, R), new FieldPath('coFixNotes', 'Pharmacy'), note('ph1', 'Pharmacy', { text: 'x'.repeat(5001) })));
  await t('เจ้าของแก้รายละเอียดของหน่วยงานร่วม', false, () => updateDoc(doc(er1, R), new FieldPath('coFixNotes', 'Pharmacy'), note('er1', 'Pharmacy')));
  await t('เจ้าของลบการรับทราบ', false, () => updateDoc(doc(er1, R), { coFixAccepted: {} }));
  await t('เจ้าของบันทึกแบบฟอร์ม (merge ไม่มีช่อง co-fix)', true, () => setDoc(doc(er1, R), { title: 'ER co-fix case v2', whatHappened: 'x' }, { merge: true }));
  await t('เจ้าของเพิ่มหน่วยงานร่วมแก้ไข', true, () => updateDoc(doc(er1, R), { coFixDepts: ['Pharmacy', 'ICU'] }));
  await t('Admin แก้รายละเอียดหน่วยงานร่วม', true, () => updateDoc(doc(adm, R), new FieldPath('coFixNotes', 'ICU'), note('admin', 'ICU')));
  // ประวัติ (append-only)
  await t('log: หน่วยงานร่วมบันทึกการรับทราบของตัวเอง', true, () => setDoc(doc(ph1, L + '/a1'), log('ph1', 'accept', 'Pharmacy')));
  await t('log: แอบอ้างชื่อคนอื่น', false, () => setDoc(doc(ph1, L + '/a2'), log('ph2', 'accept', 'Pharmacy')));
  await t('log: แอบอ้างหน่วยงานอื่น', false, () => setDoc(doc(ph1, L + '/a3'), log('ph1', 'note', 'ER')));
  await t('log: หน่วยงานร่วมบันทึกการระบุหน่วยงาน', false, () => setDoc(doc(ph1, L + '/a4'), log('ph1', 'tag', 'ICU')));
  await t('log: เจ้าของบันทึกการระบุหน่วยงาน', true, () => setDoc(doc(er1, L + '/t1'), log('er1', 'tag', 'ICU')));
  await t('log: ช่องเกินที่กำหนด', false, () => setDoc(doc(er1, L + '/t2'), log('er1', 'tag', 'ICU', { extra: 1 })));
  await t('log: แก้ประวัติ', false, () => updateDoc(doc(ph1, L + '/a1'), { name: 'someone' }));
  await t('log: ลบประวัติ (เจ้าของ)', false, () => deleteDoc(doc(er1, L + '/a1')));
  await t('log: ลบประวัติ (Admin)', false, () => deleteDoc(doc(adm, L + '/a1')));
  await t('log: หน่วยงานร่วมอ่านประวัติ', true, () => getDocs(collection(ph1, L)));
  await t('log: หน่วยงานที่ไม่เกี่ยวข้องอ่านประวัติ', false, () => getDocs(collection(as('lab1'), L)));
  await t('หน่วยงานที่ไม่เกี่ยวข้องอ่านรายการ', false, () => getDoc(doc(as('lab1'), R)));
}
console.log('posts: ยอดผู้เข้าชม');
await t('เข้าชมโพสต์ (เพิ่ม uid ตัวเอง)', true, () => updateDoc(doc(er2, 'posts/p1'), { viewers: arrayUnion('er2') }));
await t('เข้าชมซ้ำ (arrayUnion ไม่เพิ่ม)', true, () => updateDoc(doc(er2, 'posts/p1'), { viewers: arrayUnion('er2') }));
await t('ปั๊มยอดด้วย uid ซ้ำ', false, () => updateDoc(doc(er2, 'posts/p1'), { viewers: ['er2', 'er2'] }));
await t('เพิ่ม uid คนอื่น', false, () => updateDoc(doc(ph1, 'posts/p1'), { viewers: arrayUnion('ph1', 'fake1') }));
await t('ลบยอดของคนอื่น', false, () => updateDoc(doc(ph1, 'posts/p1'), { viewers: ['ph1'] }));
await t('เข้าชมพร้อมแก้หัวข้อ', false, () => updateDoc(doc(ph1, 'posts/p1'), { viewers: arrayUnion('ph1'), title: 'hack' }));
await t('เจ้าของแก้ยอดเข้าชม', false, () => updateDoc(doc(er1, 'posts/p1'), { viewers: arrayUnion('a', 'b', 'c') }));
await t('เจ้าของแก้เนื้อหา (ยอดคงเดิม)', true, () => updateDoc(doc(er1, 'posts/p1'), { title: 'x2' }));
await t('สร้างโพสต์พร้อมยอดปลอม', false, () => setDoc(doc(er1, 'posts/p4'), { title: 't', authorUid: 'er1', viewers: ['a', 'b'] }));
await t('ผู้ถูกปฏิเสธเข้าชม', false, () => updateDoc(doc(rej, 'posts/p1'), { viewers: arrayUnion('rej') }));
await t('ผู้ใช้อื่นลบโพสต์', false, () => deleteDoc(doc(er2, 'posts/p2')));
await t('ตอบกลับในชื่อตัวเอง', true, () => setDoc(doc(er2, 'posts/p1/replies/r1'), { content: 'c', authorUid: 'er2' }));
await t('ผู้ใช้อนุมัติแล้วเขียนกำหนดการ', true, () => setDoc(doc(er1, 'schedules/s1'), { title: 's', ownerUid: 'er1' }));
await t('ผู้ไม่อนุมัติอ่านกำหนดการ', false, () => getDocs(collection(nu, 'schedules')));
await t('ขอร่วมแก้ไข (ผู้อนุมัติแล้ว)', true, () => setDoc(doc(er2, 'editRequests/q1'), { requesterUid: 'er2', ownerUid: 'ph1', rcaId: 'RCA-002', status: 'pending' }));
await t('ผู้ไม่อนุมัติขอร่วมแก้ไข', false, () => setDoc(doc(nu, 'editRequests/q2'), { requesterUid: 'newbie', status: 'pending' }));
await t('บันทึก log เข้าใช้งานของตัวเอง', true, () => setDoc(doc(er1, 'logs/l1'), { uid: 'er1', action: 'login' }));
await t('ผู้ใช้ทั่วไปอ่าน log', false, () => getDocs(collection(er1, 'logs')));

console.log(`\nผ่าน ${pass} / ${pass + fail}`);
await env.cleanup();
process.exit(fail ? 1 : 0);
