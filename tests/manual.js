// หน้าลืมลงเวลา ช่องใส่เวลาเอง: ใส่ได้ทุกวันรวมวันหยุด ล็อกช่องที่มีเวลาอยู่แล้ว เตือนเรื่องค่าแรงวันหยุด
// และกันวันในอนาคตกับเวลาออกก่อนเวลาเข้า
const { JSDOM, VirtualConsole } = require('/tmp/t/node_modules/jsdom');
const html = require('fs').readFileSync('/app/public/index.html', 'utf8');

const PERMS = Object.fromEntries(['overview','employees','shifts','schedule','leaves','logs','missing','ot','reports','pay',
  'advance','expenses','expensePermission','settings','admins'].map(k => [k, 'edit']));
const bangkok = offset => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' })
  .format(new Date(Date.now() + offset * 86400000));
const YESTERDAY = bangkok(-1), TODAY = bangkok(0), TOMORROW = bangkok(1);

const posts = [];
const attendanceCalls = [];
let lastOut = null;
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push((e.detail && e.detail.message) || e.message));
const dom = new JSDOM(html, {
  virtualConsole: vc, runScripts: 'dangerously', url: 'https://timework.scriptbin.dev/#missing', pretendToBeVisual: true,
  beforeParse(w) {
    w.bootstrap = { Modal: class { show(){} hide(){} static getInstance(){ return { hide(){} }; } } };
    w.scrollTo = () => {};
    w.confirm = () => true;
    w.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message)));
    w.fetch = async (url, options = {}) => {
      const full = String(url), u = full.split('?')[0];
      if (u === '/api/time-logs/manual' && options.method === 'POST') {
        const body = JSON.parse(options.body);
        posts.push(body);
        if (body.eventType === 'check_out') lastOut = body.time;
        return { ok: true, status: 201, json: async () => ({ id: '1', event_type: body.eventType }) };
      }
      if (u === '/api/reports/attendance') {
        attendanceCalls.push(full);
        const q = new URL(full, 'https://x').searchParams;
        return { ok: true, status: 200, json: async () => ({ from: q.get('from'), to: q.get('to'), rows: [{
          employee_id: '7', employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', work_date: q.get('from'),
          is_workday: false, leave_type: null, shift_name: null, shift_start: null, shift_end: null,
          first_in: '08:42', last_out: lastOut }] }) };
      }
      const body = u === '/api/me' ? { id: '1', name: 'ผู้ทดสอบ ระบบ', email: 't@t.co', role: 'admin', role_label: 'ผู้ดูแลระบบ',
            department_id: null, via_api_key: false, permissions: PERMS }
        : u === '/api/employees' ? [{ id: 7, employee_code: 'ZZ03', name: 'ทดสอบ ช่าง', active: true, department_id: 3, department_name: 'ช่าง' },
                                    { id: 8, employee_code: 'ZZ04', name: 'ทดสอบ ออกแล้ว', active: false, department_id: 3 }]
        : u === '/api/departments' ? [{ id: 3, name: 'ช่าง', active: true }]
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

(async () => {
  await new Promise(r => w.addEventListener('load', r));
  await settle();
  let fail = 0;
  const check = (label, ok) => { console.log(`  ${ok ? '✅' : '❌'} ${label}`); if (!ok) fail++; };

  console.log('--- โหลดหน้า ---');
  check('ไม่มี JavaScript error', errors.length === 0);
  if (errors.length) console.log('     ', errors.slice(0, 3).join(' | '));
  check('มีช่องใส่เวลาเองอยู่ในหน้าลืมลงเวลา', $('view-missing').contains($('manualSaveBtn')));
  const options = [...$('manualEmployee').options].map(o => o.textContent);
  check('รายชื่อมีเฉพาะพนักงานที่ยังใช้งาน', options.includes('ZZ03 ทดสอบ ช่าง') && !options.some(o => o.includes('ZZ04')));
  check('ปฏิทินเลือกวันในอนาคตไม่ได้', $('manualDate').max === TODAY);

  console.log('\n--- ตามตัวกรองด้านบน (เลือกช่างและเมื่อวาน) ---');
  $('missingFrom').value = YESTERDAY;
  await change($('missingTo'), YESTERDAY);
  await change($('missingEmployee'), '7');
  check('พนักงานในช่องใส่เวลาตามตัวกรอง', $('manualEmployee').value === '7');
  check('วันที่ตามตัวกรอง', $('manualDate').value === YESTERDAY);
  check('ดึงข้อมูลวันนั้นของคนนั้น', attendanceCalls.at(-1).includes(`from=${YESTERDAY}`) && attendanceCalls.at(-1).includes('employeeId=7'));
  check('มีเวลาเข้าอยู่แล้ว ช่องเวลาเข้าถูกล็อกไว้ที่ 08:42', $('manualIn').disabled && $('manualIn').value === '08:42');
  check('ช่องเวลาออกยังกรอกได้', !$('manualOut').disabled);
  check('บอกว่าเป็นวันหยุด', text('manualDayInfo').includes('วันหยุด / ไม่มีกะ'));
  check('เตือนว่าวันหยุดยังไม่นับค่าแรง พร้อมลิงก์ตารางรายวัน',
    text('manualDayInfo').includes('วันหยุดยังไม่นับค่าแรง') && !!$('manualDayInfo').querySelector('a[href="#schedule"]'));

  console.log('\n--- กันข้อมูลผิด ---');
  $('manualOut').value = '08:00';
  $('manualSaveBtn').click(); await settle(6);
  check('เวลาออกก่อนเวลาเข้าไม่ถูกบันทึก', posts.length === 0 && text('manualDayInfo').includes('เวลาออกต้องหลังเวลาเข้า'));

  console.log('\n--- บันทึกเวลาออกของวันหยุด ---');
  $('missingNote').value = 'ลงเวลาไม่ติด';
  $('manualOut').value = '17:30';
  $('manualSaveBtn').click(); await settle(10);
  check('ส่งไปหนึ่งรายการ เฉพาะเวลาออก', posts.length === 1 && posts[0].eventType === 'check_out');
  check('ข้อมูลที่ส่งถูกต้อง พร้อมหมายเหตุจากช่องด้านบน', JSON.stringify(posts[0]) ===
    JSON.stringify({ employeeId: '7', workDate: YESTERDAY, eventType: 'check_out', time: '17:30', note: 'ลงเวลาไม่ติด' }));
  check('บอกว่าบันทึกแล้ว', text('manualDayInfo').includes('บันทึกแล้ว'));
  check('หลังบันทึกช่องเวลาออกถูกล็อกไว้ที่ 17:30', $('manualOut').disabled && $('manualOut').value === '17:30');
  $('manualSaveBtn').click(); await settle(6);
  check('กดซ้ำไม่ส่งซ้ำ เพราะทั้งสองช่องมีเวลาแล้ว', posts.length === 1 && text('manualDayInfo').includes('อย่างน้อยหนึ่งช่อง'));

  console.log('\n--- วันในอนาคตและไม่ได้เลือกพนักงาน ---');
  await change($('manualDate'), TOMORROW);
  check('วันในอนาคตขึ้นข้อความเตือน', text('manualDayInfo').includes('ใส่เวลาของวันที่ยังไม่ถึงไม่ได้'));
  check('เปลี่ยนวันแล้วช่องที่ล็อกจากวันก่อนถูกปลดและล้างค่า', !$('manualIn').disabled && $('manualIn').value === '');
  $('manualIn').value = '08:00';
  $('manualSaveBtn').click(); await settle(6);
  check('วันในอนาคตไม่ถูกบันทึก', posts.length === 1);
  await change($('manualEmployee'), '');
  $('manualSaveBtn').click(); await settle(6);
  check('ไม่ได้เลือกพนักงานไม่ถูกบันทึก', posts.length === 1 && text('manualDayInfo').includes('เลือกพนักงานก่อน'));

  check('ไม่มี JavaScript error ตลอดการทดสอบ', errors.length === 0);
  console.log(fail ? `\n❌ ไม่ผ่าน ${fail} ข้อ` : '\n✅ ผ่านทั้งหมด');
  process.exit(fail ? 1 : 0);
})();
