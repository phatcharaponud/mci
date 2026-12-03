// ทดสอบ storage.rules กับ Storage Emulator
// วิธีรัน: npx firebase emulators:exec --only storage --project rca-test "node tests/storage-rules.test.mjs"
// (ตั้ง emulators.storage.port = 9199 ใน firebase.json)
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { ref, uploadBytes, uploadString, getBytes, deleteObject } from 'firebase/storage';
const env = await initializeTestEnvironment({ projectId: 'rca-test', storage: { rules: readFileSync(new URL('../storage.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9199 } });
const st = (uid, email) => env.authenticatedContext(uid, { email }).storage();
const up = st('u1', 'er1@up.ac.th'), out = st('u2', 'someone@gmail.com'), anon = env.unauthenticatedContext().storage();
let pass = 0, fail = 0;
async function t(n, ok, fn) { try { await (ok ? assertSucceeds(fn()) : assertFails(fn())); pass++; console.log('  ✓', n); } catch (e) { fail++; console.log('  ✗', n, e.message.slice(0, 100)); } }
const png = new Uint8Array(2048), big = new Uint8Array(11 * 1024 * 1024);
await t('แนบรูป PNG ในโพสต์', true, () => uploadBytes(ref(up, 'post-attachments/p1/1_a.png'), png, { contentType: 'image/png' }));
await t('แนบ PDF ในโพสต์', true, () => uploadBytes(ref(up, 'post-attachments/p1/2_a.pdf'), png, { contentType: 'application/pdf' }));
await t('แนบไฟล์ RCA แบบ data URL (เหมือนหน้าเว็บ)', true, () => uploadString(ref(up, 'rca-attachments/RCA-001/3_x.jpg'), 'data:image/jpeg;base64,' + Buffer.from(png).toString('base64'), 'data_url'));
await t('ไฟล์เกิน 10 MB', false, () => uploadBytes(ref(up, 'post-attachments/p1/big.png'), big, { contentType: 'image/png' }));
await t('ไฟล์ประเภทอื่น (exe)', false, () => uploadBytes(ref(up, 'post-attachments/p1/x.exe'), png, { contentType: 'application/x-msdownload' }));
await t('บัญชีนอก @up.ac.th', false, () => uploadBytes(ref(out, 'post-attachments/p1/o.png'), png, { contentType: 'image/png' }));
await t('ไม่ล็อกอิน', false, () => uploadBytes(ref(anon, 'post-attachments/p1/n.png'), png, { contentType: 'image/png' }));
await t('โฟลเดอร์อื่น', false, () => uploadBytes(ref(up, 'other/x.png'), png, { contentType: 'image/png' }));
await t('เขียนทับไฟล์เดิม', false, () => uploadBytes(ref(up, 'post-attachments/p1/1_a.png'), png, { contentType: 'image/png' }));
await t('ลบไฟล์', false, () => deleteObject(ref(up, 'post-attachments/p1/1_a.png')));
await t('อ่านไฟล์ (@up.ac.th)', true, () => getBytes(ref(up, 'post-attachments/p1/1_a.png')));
await t('อ่านไฟล์ (ไม่ล็อกอิน)', false, () => getBytes(ref(anon, 'post-attachments/p1/1_a.png')));
console.log(`\nผ่าน ${pass} / ${pass + fail}`); await env.cleanup(); process.exit(fail ? 1 : 0);
