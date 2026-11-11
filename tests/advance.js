// หน้าเงินที่เบิก: ดูรายการเบิกและจ่ายเงินรายบุคคล การ์ดตัวเลขด้านบนต้องเป็นยอดของคนที่เลือก
const { JSDOM, VirtualConsole } = require('/tmp/t/node_modules/jsdom');
const html = require('fs').readFileSync('/app/public/index.html', 'utf8');

const PERMS = Object.fromEntries(['overview','employees','shifts','schedule','leaves','logs','missing','ot','reports','pay',
  'advance','expenses','expensePermission','settings','admins'].map(k => [k, 'edit']));
const EMPLOYEES = [
  { id: 7, employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', active: true },
  { id: 8, employee_code: 'ZZ04', name: 'ทดสอบ ไอที', active: true },
  { id: 9, employee_code: 'ZZ05', name: 'ทดสอบ ลาออก', active: false }
];
const ENTRIES = [
  { id: 1, employee_id: '7', employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', entry_date: '2026-11-10', kind: 'advance', amount: 500, method: 'โอนธนาคาร', note: null },
  { id: 2, employee_id: '7', employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', entry_date: '2026-11-03', kind: 'advance', amount: 800, method: 'โอนธนาคาร', note: null },
  { id: 3, employee_id: '8', employee_code: 'ZZ04', name: 'ทดสอบ ไอที', entry_date: '2026-11-02', kind: 'payment', amount: 5193, method: null, note: null }
];
const entryCalls = [];
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push((e.detail && e.detail.message) || e.message));
const dom = new JSDOM(html, {
  virtualConsole: vc, runScripts: 'dangerously', url: 'https://timework.scriptbin.dev/#advance', pretendToBeVisual: true,
  beforeParse(w) {
    w.bootstrap = { Modal: class { show(){} hide(){} static getInstance(){ return { hide(){} }; } } };
    w.scrollTo = () => {};
    w.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message)));
    w.fetch = async url => {
      const full = String(url), u = full.split('?')[0];
      if (u === '/api/payroll/entries') {
        entryCalls.push(full);
        const q = new URL(full, 'https://x').searchParams;
        // เลียนแบบเซิร์ฟเวอร์: กรองตาม employeeId และ kind
        const rows = ENTRIES.filter(row => (!q.get('employeeId') || row.employee_id === q.get('employeeId'))
          && (!q.get('kind') || row.kind === q.get('kind')));
        return { ok: true, status: 200, json: async () => rows };
      }
      const body = u === '/api/me' ? { id: '1', name: 'ผู้ทดสอบ ระบบ', email: 't@t.co', role: 'admin', role_label: 'ผู้ดูแลระบบ',
            department_id: null, via_api_key: false, permissions: PERMS }
        : u === '/api/employees' ? EMPLOYEES
        : u === '/api/settings/notify' ? { enabled: false, label: '', time: '18:00', lastSent: '', has_recipient: false }
        : u === '/api/role-permissions' ? { roles: [], pages: [], levels: [], matrix: {} }
        : u === '/api/payroll' ? { rows: [] }
        : u === '/api/payruns/outstanding' ? { items: [], credit: 0, credits: [] }
        : [];
      return { ok: true, status: 200, json: async () => body };
    };
  }
});
const w = dom.window, d = w.document, $ = id => d.getElementById(id);
const settle = async (n = 25) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 60)); };
const text = id => $(id).textContent.replace(/\s+/g, ' ').trim();
const change = async (el, value) => { el.value = value; el.dispatchEvent(new w.Event('change')); await settle(6); };
const rows = () => [...$('entryTable').querySelectorAll('tr')];

(async () => {
  await new Promise(r => w.addEventListener('load', r));
  await settle();
  let fail = 0;
  const check = (label, ok) => { console.log(`  ${ok ? '✅' : '❌'} ${label}`); if (!ok) fail++; };

  console.log('--- โหลดหน้า ---');
  check('ไม่มี JavaScript error', errors.length === 0);
  if (errors.length) console.log('     ', errors.slice(0, 3).join(' | '));
  const options = [...$('entryEmployeeFilter').options].map(o => o.textContent);
  check('ช่องเลือกพนักงานอยู่ในการ์ดรายการ', $('entryEmployeeFilter').closest('section').contains($('entryTable')));
  check('มีตัวเลือกพนักงานทุกคน และคนที่ปิดใช้งานแล้วติดป้ายไว้',
    options[0] === 'พนักงานทุกคน' && options.includes('ZZ03 ทดสอบ ช่าง') && options.includes('ZZ05 ทดสอบ ลาออก (ปิดใช้งาน)'));
  check('ค่าเริ่มต้นแสดงทุกคน 3 รายการ', rows().length === 3 && !entryCalls.at(-1).includes('employeeId'));

  console.log('\n--- เลือกช่าง ---');
  await change($('entryEmployeeFilter'), '7');
  check('ขอข้อมูลเฉพาะคนนั้น', entryCalls.at(-1).includes('employeeId=7'));
  check('ตารางเหลือ 2 รายการของคนนั้น', rows().length === 2 && rows().every(row => row.textContent.includes('ZZ03')));
  check('การ์ดเบิกล่วงหน้าเป็นยอดของคนนั้น 1,300.00', text('advStatAdvance') === '1,300.00');
  check('การ์ดจ่ายเงินเป็น 0.00', text('advStatPayment') === '0.00');
  check('การ์ดจำนวนรายการ 2 รายการ', text('advStatCount') === '2 รายการ');
  check('สรุปบอกว่าดูเฉพาะคนไหน', text('entryListSummary').includes('เฉพาะ ZZ03 ทดสอบ ช่าง') && text('entryListSummary').includes('ทั้งหมด 2 รายการ'));

  console.log('\n--- ใช้คู่กับตัวกรองประเภท ---');
  await change($('entryKindFilter'), 'payment');
  check('ส่งทั้งคนและประเภทไปพร้อมกัน', entryCalls.at(-1).includes('employeeId=7') && entryCalls.at(-1).includes('kind=payment'));
  check('ช่างไม่มีรายการจ่ายเงิน', rows().length === 1 && rows()[0].textContent.includes('ยังไม่มีรายการ'));
  await change($('entryKindFilter'), '');

  console.log('\n--- กลับไปดูทุกคน ---');
  await change($('entryEmployeeFilter'), '');
  check('กลับมา 3 รายการ', rows().length === 3);
  check('การ์ดกลับเป็นยอดรวม', text('advStatAdvance') === '1,300.00' && text('advStatPayment') === '5,193.00' && text('advStatCount') === '3 รายการ');
  check('สรุปไม่มีชื่อคน', !text('entryListSummary').includes('เฉพาะ'));

  check('ไม่มี JavaScript error ตลอดการทดสอบ', errors.length === 0);
  console.log(fail ? `\n❌ ไม่ผ่าน ${fail} ข้อ` : '\n✅ ผ่านทั้งหมด');
  process.exit(fail ? 1 : 0);
})();
