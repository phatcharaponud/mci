# ตั้งค่าแจ้งเตือน RCA เข้ากลุ่ม LINE RM (น้องริ้กกี้ RM)

ระบบส่งแจ้งเตือนเป็น **ข้อความการ์ด** (Flex Message) ถ้าส่งการ์ดไม่สำเร็จจะส่งเป็น **ข้อความธรรมดา** แทนอัตโนมัติ
ส่งจาก Google Apps Script (`google_apps_script.js`) วันละครั้ง
Token และ Group ID เก็บใน **Script Properties** ของ Apps Script ไม่เขียนไว้ในโค้ด

| การ์ด | สีหัวการ์ด | ส่งเมื่อ |
|---|---|---|
| 📅 อีก 3 วัน ประชุม RCA | น้ำเงิน | 3 วันก่อนวันประชุม |
| ⏳ อีก 3 วัน ครบกำหนดส่งรายงาน RCA | ส้ม | 3 วันก่อนครบกำหนด (วันประชุม + จำนวนวันที่เลือก) |
| 🔔 วันนี้ครบกำหนดส่งรายงาน RCA | แดง | วันครบกำหนด |
| 📣 ข่าวสารใหม่ จากกระดานแลกเปลี่ยน | เขียวอมฟ้า | ทันทีเมื่อโพสต์ใหม่และติ๊ก "ประชาสัมพันธ์ผ่านน้องริ้กกี้" — แสดงหัวข้อ · หมวด · วันที่แจ้ง · ผู้แจ้ง |

ทุกการ์ดมีปุ่ม **"เปิดระบบ RCA"** ซึ่งเปิดหน้าปฏิทินใน Safari/Chrome (ไม่ใช่เบราว์เซอร์ในแอป LINE)

---

## ขั้นที่ 1 — เปิด Messaging API และคัดลอก Token (LINE Developers)

1. เข้า https://developers.line.biz/console/ ด้วยบัญชีที่เป็นผู้ดูแล LINE OA น้องริ้กกี้
2. เลือก Provider → Channel ของน้องริ้กกี้ (ประเภท Messaging API)
   - ถ้ายังไม่มี: เข้า https://manager.line.biz → เลือกบัญชีน้องริ้กกี้ → ตั้งค่า → **Messaging API** → กด **ใช้ Messaging API**
3. แท็บ **Messaging API** → ส่วน **Channel access token (long-lived)** → กด **Issue** → คัดลอก

## ขั้นที่ 2 — ให้บอทเข้ากลุ่มได้ (LINE Official Account Manager)

1. https://manager.line.biz → บัญชีน้องริ้กกี้ → **ตั้งค่า** → **ตั้งค่าบัญชี**
2. **อนุญาตให้บัญชีเข้าร่วมแชทกลุ่มและแชทหลายคน** → เปิด
3. **ตั้งค่าการตอบกลับ**: เปิด **Webhook** (การตอบกลับอัตโนมัติจะเปิดหรือปิดก็ได้)

## ขั้นที่ 3 — ใส่ Token และ Deploy Apps Script

1. เปิด Google Sheet ของระบบ → **ส่วนขยาย → Apps Script**
2. **สำรองโค้ดเดิมก่อน**: กด Ctrl+A ในไฟล์ `Code.gs` → คัดลอกไปเก็บ (เช่น วางใน Google Doc) — ถ้าโค้ดเดิมมี `var LINE_TOKEN = '...'` ที่มีค่าอยู่ ให้จดไว้
3. วางโค้ดจาก `google_apps_script.js` ฉบับล่าสุดทับทั้งไฟล์ `Code.gs` → กด 💾 บันทึก
4. ใส่ Token แบบไม่เขียนในโค้ด: ⚙️ **Project Settings** (เมนูซ้าย) → เลื่อนลงไป **Script Properties** → **Add script property**
   - Property: `LINE_TOKEN` · Value: token ที่คัดลอกจากขั้นที่ 1 → **Save script properties**
5. **Deploy → Manage deployments → แก้ไข (ดินสอ) → Version: New version → Deploy** (อย่ากด New deployment เพราะ URL จะเปลี่ยน)
6. คัดลอก **Web app URL** (ลงท้ายด้วย `/exec`)

## ขั้นที่ 4 — ตั้ง Webhook URL

1. LINE Developers → แท็บ **Messaging API** → **Webhook settings**
2. **Webhook URL** = Web app URL จากขั้นที่ 3 → Update
3. เปิด **Use webhook**
4. ถ้ากด **Verify** แล้วขึ้น error ไม่ต้องกังวล (Apps Script ตอบแบบ redirect) — ข้อความยังส่งมาถึงได้ตามปกติ

## ขั้นที่ 5 — เชิญน้องริ้กกี้เข้ากลุ่ม RM และรับ Group ID

1. ในกลุ่ม LINE RM → เชิญเพื่อน → ค้นหาบัญชีน้องริ้กกี้ → เชิญ
2. น้องริ้กกี้จะตอบในกลุ่มว่า **"Group ID ของกลุ่มนี้: Cxxxxxxxx..."**
   - ถ้าไม่ตอบ พิมพ์ `groupid` ในกลุ่ม
   - ID ถูกจดไว้ที่ชีต **Line_IDs** ด้วย
3. นำ ID ไปเพิ่มใน **Project Settings → Script Properties**: Property `LINE_GROUP_ID` · Value `C...` → Save
   (ค่าใน Script Properties มีผลทันที ไม่ต้อง Deploy ใหม่)

> ระบบไม่เปลี่ยนกลุ่มปลายทางเองอัตโนมัติ เพราะ Apps Script ตรวจลายเซ็นของ LINE ไม่ได้ จึงให้ผู้ดูแลใส่ ID เองเพื่อความปลอดภัย

## ขั้นที่ 6 — ทดสอบ และตั้งเวลาส่งรายวัน

1. ใน Apps Script เลือกฟังก์ชัน **testLineNotification** → Run → กลุ่มควรได้การ์ดสีเขียว "ทดสอบการแจ้งเตือน"
2. อยากดูการ์ดครบ 3 แบบ: Run **testAllCards**
   - การ์ดข่าวสารจากกระดานแลกเปลี่ยน: Run **testAnnounceCard**
3. ตั้งเวลา: เมนู **Triggers (นาฬิกา)** → Add Trigger
   - Function: `checkAndNotify` · Event source: Time-driven · Day timer · 08:00–09:00

## ถ้าอยากได้ข้อความธรรมดาแทนการ์ด

แก้ `var USE_FLEX = true;` เป็น `false` แล้ว Deploy ใหม่

## แก้ปัญหา

| อาการ | สาเหตุที่พบบ่อย |
|---|---|
| Run แล้วไม่มีอะไรเข้ากลุ่ม | ยังไม่ใส่ `LINE_GROUP_ID` / `LINE_TOKEN` ใน Script Properties หรือสะกดชื่อผิด (ตัวพิมพ์ใหญ่ทั้งหมด) — ดู Execution log |
| Log ขึ้น `error 400` ตอนส่งการ์ด แล้วได้ข้อความธรรมดาแทน | การ์ดถูกปฏิเสธ (เช่น ข้อความยาวเกิน) ระบบส่งข้อความธรรมดาให้แล้ว |
| Log ขึ้น `error 429` | ใช้โควตาข้อความฟรีของ LINE OA ในเดือนนั้นหมด |
| เชิญบอทแล้วบอทไม่ตอบ | ยังไม่เปิดการเข้าร่วมกลุ่ม (ขั้นที่ 2) หรือ Webhook URL / Use webhook (ขั้นที่ 4) |

## ประกาศข่าวจากกระดานแลกเปลี่ยน — ความปลอดภัย

- หน้าเว็บส่ง Firebase ID token ของผู้โพสต์ไปด้วย Apps Script ตรวจกับ Google ว่าเป็นบัญชี @up.ac.th จริง
  และอ่านสถานะผู้ใช้ใน Firestore ต้องเป็น **approved** จึงจะส่ง
- ส่งเฉพาะหัวข้อ หมวด วันที่ และชื่อผู้แจ้ง (ไม่ส่งเนื้อหาและไฟล์แนบ)
- จำกัด 5 ประกาศ/คน/ชั่วโมง และ 20 ประกาศรวม/ชั่วโมง โพสต์เดิมไม่ส่งซ้ำ
