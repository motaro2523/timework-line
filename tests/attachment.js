// แนบไฟล์ตอนบันทึกการเบิกและการจ่ายเงิน: หน้าเงินที่เบิก และหน้าจ่ายเงิน
// jsdom ไม่มี canvas จริง จึงสวม Image/canvas/createObjectURL ไว้ เพื่อเช็กการย่อรูปด้านยาวเหลือ 1600
const { JSDOM, VirtualConsole } = require('/tmp/t/node_modules/jsdom');
const html = require('fs').readFileSync('/app/public/index.html', 'utf8');

const PERMS = Object.fromEntries(['overview','employees','shifts','schedule','leaves','logs','missing','ot','reports','pay',
  'advance','expenses','expensePermission','settings','admins'].map(k => [k, 'edit']));
const posts = { entries: [], payruns: [] };
const historyCalls = [];
const canvases = [];
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push((e.detail && e.detail.message) || e.message));
const dom = new JSDOM(html, {
  virtualConsole: vc, runScripts: 'dangerously', url: 'https://timework.scriptbin.dev/#advance', pretendToBeVisual: true,
  beforeParse(w) {
    w.bootstrap = { Modal: class { show(){} hide(){} static getInstance(){ return { hide(){} }; } } };
    w.scrollTo = () => {};
    w.confirm = () => true;
    w.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message)));
    w.URL.createObjectURL = () => 'blob:test';
    w.URL.revokeObjectURL = () => {};
    w.Image = class { set src(value) { this.naturalWidth = 3200; this.naturalHeight = 1600; setTimeout(() => this.onload()); } };
    w.HTMLCanvasElement.prototype.getContext = function () { canvases.push([this.width, this.height]); return { drawImage() {} }; };
    w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    w.fetch = async (url, options = {}) => {
      const full = String(url), u = full.split('?')[0];
      const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
      if (u === '/api/payroll/entries' && options.method === 'POST') {
        const body = JSON.parse(options.body); posts.entries.push(body);
        return json({ id: '50', amount: body.amount, has_attachment: Boolean(body.attachment) }, 201);
      }
      if (u === '/api/payruns' && options.method === 'POST') {
        const body = JSON.parse(options.body); posts.payruns.push(body);
        return json({ id: null, total: 300, credit_used: 300, transfer: 0, items: 1, attachment: false, attachment_skipped: Boolean(body.attachment) }, 201);
      }
      if (u === '/api/payroll/entries') {
        if (full.includes('kind=payment') && full.includes('2000-01-01')) historyCalls.push(full);
        return json([
          { id: 11, employee_id: '7', employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', entry_date: '2026-11-10', kind: 'payment', amount: 800, method: 'โอนธนาคาร', note: null, has_attachment: true, attachment_mime: 'image/jpeg' },
          { id: 12, employee_id: '7', employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', entry_date: '2026-11-03', kind: 'advance', amount: 500, method: null, note: null, has_attachment: false, attachment_mime: null }
        ]);
      }
      if (u === '/api/payruns/outstanding') return json({ wage_paid_through: null, as_of: '2026-11-11', credit: 0, credits: [],
        items: [{ key: 'expense:5', source: 'expense', amount: 300, label: 'ค่าเดินทาง', expense_id: '5' }] });
      if (/^\/api\/payroll\/entries\/\d+\/allocations$/.test(u)) return json([]);
      const body = u === '/api/me' ? { id: '1', name: 'ผู้ทดสอบ ระบบ', email: 't@t.co', role: 'admin', role_label: 'ผู้ดูแลระบบ',
            department_id: null, via_api_key: false, permissions: PERMS }
        : u === '/api/employees' ? [{ id: 7, employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', active: true }]
        : u === '/api/settings/notify' ? { enabled: false, label: '', time: '18:00', lastSent: '', has_recipient: false }
        : u === '/api/role-permissions' ? { roles: [], pages: [], levels: [], matrix: {} }
        : u === '/api/payroll' ? { rows: [] }
        : [];
      return json(body);
    };
  }
});
const w = dom.window, d = w.document, $ = id => d.getElementById(id);
const settle = async (n = 25) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 60)); };
const goto = async h => { w.location.hash = h; w.dispatchEvent(new w.HashChangeEvent('hashchange')); await settle(10); };
const text = id => $(id).textContent.replace(/\s+/g, ' ').trim();
// ใส่ไฟล์ลงช่อง input type=file แล้วยิง change เหมือนผู้ใช้เลือกไฟล์
const pick = async (input, name, type, size = 1200) => {
  const file = new w.File([new Uint8Array(size).fill(0x25)], name, { type });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new w.Event('change')); await settle(6);
};

(async () => {
  await new Promise(r => w.addEventListener('load', r));
  await settle();
  let fail = 0;
  const check = (label, ok) => { console.log(`  ${ok ? '✅' : '❌'} ${label}`); if (!ok) fail++; };

  console.log('--- หน้าเงินที่เบิก ---');
  check('ไม่มี JavaScript error', errors.length === 0);
  if (errors.length) console.log('     ', errors.slice(0, 3).join(' | '));
  check('มีช่องแนบไฟล์ รับรูปและ PDF', $('entryFile')?.type === 'file' && $('entryFile').accept === 'image/*,application/pdf');
  const rows = [...$('entryTable').querySelectorAll('tr')];
  const link = rows[0].querySelector('a[href="/api/payroll/entries/11/attachment"]');
  check('รายการที่มีไฟล์แนบมีปุ่มคลิปเปิดในแท็บใหม่', !!link && link.target === '_blank' && link.rel === 'noopener' && !!link.querySelector('.bi-paperclip'));
  check('รายการที่ไม่มีไฟล์ไม่มีปุ่มคลิป', !rows[1].querySelector('.bi-paperclip'));

  await pick($('entryFile'), 'slip.pdf', 'application/pdf');
  check('เลือก PDF แล้วบอกชื่อไฟล์และขนาด', text('entryFileInfo').startsWith('slip.pdf · ') && text('entryFileInfo').includes('KB'));
  $('entryEmployee').value = '7'; $('entryAmount').value = '500';
  $('entrySaveBtn').click(); await settle(8);
  check('บันทึกแล้วส่ง PDF ไปด้วย', posts.entries.length === 1 && posts.entries[0].attachment.startsWith('data:application/pdf;base64,'));
  check('ข้อความบอกว่าบันทึกพร้อมไฟล์แนบ', text('entryFormSummary').includes('พร้อมไฟล์แนบ'));
  check('บันทึกแล้วล้างช่องแนบไฟล์', $('entryFile').value === '' && text('entryFileInfo') === '');

  await pick($('entryFile'), 'slip.jpg', 'image/jpeg');
  check('เลือกรูปแล้วย่อด้านยาวเหลือ 1600 (3200×1600 → 1600×800)', JSON.stringify(canvases.at(-1)) === '[1600,800]');
  check('บอกว่าย่อรูปแล้ว', text('entryFileInfo').includes('หลังย่อรูป'));
  $('entryAmount').value = '200';
  $('entrySaveBtn').click(); await settle(8);
  check('รูปถูกส่งเป็น JPEG ที่ย่อแล้ว', posts.entries[1].attachment === 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');

  await pick($('entryFile'), 'note.txt', 'text/plain');
  check('ไฟล์ที่ไม่ใช่รูปหรือ PDF ขึ้นข้อความเตือนสีแดง', text('entryFileInfo') === 'แนบได้เฉพาะรูปภาพหรือ PDF' && $('entryFileInfo').classList.contains('text-danger'));
  $('entryAmount').value = '100';
  $('entrySaveBtn').click(); await settle(8);
  check('ไฟล์ที่ไม่ผ่านไม่ถูกส่งไปด้วย', posts.entries.length === 3 && posts.entries[2].attachment === null);
  await pick($('entryFile'), 'big.pdf', 'application/pdf', 3.2 * 1024 * 1024);
  check('PDF เกิน 3 MB ขึ้นข้อความเตือน', text('entryFileInfo') === 'ไฟล์ PDF ต้องไม่เกิน 3 MB');

  console.log('\n--- หน้าจ่ายเงิน ---');
  await goto('#payrun');
  check('มีช่องแนบไฟล์ในการ์ดบันทึกการจ่าย', $('payrunFile')?.type === 'file' && $('view-payrun').contains($('payrunFile')));
  $('payrunEmployee').value = '7';
  $('payrunEmployee').dispatchEvent(new w.Event('change', { bubbles: true })); await settle(10);
  check('ประวัติการจ่ายขอเฉพาะคนที่เลือก', historyCalls.at(-1)?.includes('employeeId=7'));
  check('ประวัติการจ่ายที่มีสลิปมีปุ่มคลิป', !!$('payrunHistory').querySelector('a[href="/api/payroll/entries/11/attachment"] .bi-paperclip'));
  const box = $('payrunTable').querySelector('input[data-pick]');
  box.checked = true; box.dispatchEvent(new w.Event('change', { bubbles: true })); await settle(4);
  await pick($('payrunFile'), 'transfer.pdf', 'application/pdf');
  $('payrunSaveBtn').dispatchEvent(new w.Event('click', { bubbles: true })); await settle(10);
  check('บันทึกการจ่ายส่งไฟล์ไปด้วย', posts.payruns.length === 1 && posts.payruns[0].attachment.startsWith('data:application/pdf;base64,'));
  check('ไม่มียอดโอนใหม่ บอกว่าไม่ได้เก็บไฟล์แนบ', text('payrunMsg').includes('ไม่มียอดโอนใหม่ จึงไม่ได้เก็บไฟล์แนบ'));
  check('บันทึกแล้วล้างช่องแนบไฟล์', $('payrunFile').value === '' && text('payrunFileInfo') === '');

  check('ไม่มี JavaScript error ตลอดการทดสอบ', errors.length === 0);
  if (errors.length) console.log('     ', errors.slice(0, 3).join(' | '));
  console.log(fail ? `\n❌ ไม่ผ่าน ${fail} ข้อ` : '\n✅ ผ่านทั้งหมด');
  process.exit(fail ? 1 : 0);
})();
