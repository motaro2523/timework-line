// หน้าภาพรวมวันนี้: การ์ดตัวเลข แท็บกรองสถานะ รายชื่อบนมือถือ ต้องจัดการ ความเคลื่อนไหว กราฟเจ็ดวัน
// ตัวเลือกแผนก และการรีเฟรชเองทุกนาทีเฉพาะตอนเปิดหน้านี้อยู่
const { JSDOM, VirtualConsole } = require('/tmp/t/node_modules/jsdom');
const html = require('fs').readFileSync('/app/public/index.html', 'utf8');

const PERMS = Object.fromEntries(['overview','employees','shifts','schedule','leaves','logs','missing','ot','reports','pay',
  'advance','expenses','expensePermission','settings','admins'].map(k => [k, 'edit']));
const person = (code, name, status, extra = {}) => ({ employee_id: code, employee_code: code, name, department_name: 'ช่าง',
  has_line: true, shift_name: 'กะเช้า', shift_start: '08:00', shift_end: '17:00', off_reason: null, leave_type: null,
  first_in: null, last_out: null, in_source: null, in_gps: false, outside_m: null, late_minutes: 0, status,
  attention: false, ...extra });
const TODAY = {
  date: '2026-10-08', now: '10:42',
  summary: { total: 7, expected: 4, came: 3, late: 1, late_minutes: 12, late_max: 12, missing: 1, attention: 2,
             working: 2, out: 1, leave: 1, off: 1, waiting: 1 },
  people: [
    person('ZZ01', 'ทดสอบ หนึ่ง', 'missing', { attention: true }),
    person('ZZ02', 'แก้ว ทดสอบ', 'working', { first_in: '08:12', in_source: 'liff', in_gps: true, outside_m: 350,
      late_minutes: 12, attention: true }),
    person('ZZ03', 'ทดสอบ สาม', 'out', { first_in: '07:55', last_out: '10:30', in_source: 'line' }),
    person('ZZ04', 'ทดสอบ สี่', 'leave', { leave_type: 'ลาป่วย' }),
    person('ZZ05', 'ทดสอบ ห้า', 'off', { off_reason: 'scheduled', shift_name: null, shift_start: null, shift_end: null }),
    person('ZZ06', 'ทดสอบ หก', 'waiting', { shift_name: 'กะบ่าย', shift_start: '13:00', shift_end: '22:00' }),
    person('ZZ07', 'ทดสอบ เจ็ด', 'working', { first_in: '07:58', in_source: 'manual' })
  ],
  activity: [
    { time: '10:30', name: 'ทดสอบ สาม', event_type: 'check_out', source: 'line', has_gps: false, outside_m: null, late_minutes: 0 },
    { time: '08:12', name: 'แก้ว ทดสอบ', event_type: 'check_in', source: 'liff', has_gps: true, outside_m: 350, late_minutes: 12 }
  ],
  week: [
    { day: '2026-10-02', dow: 5, is_today: false, expected: 4, came: 4, late: 1, on_time: 3, absent: 0 },
    { day: '2026-10-03', dow: 6, is_today: false, expected: 4, came: 3, late: 1, on_time: 2, absent: 1 },
    { day: '2026-10-04', dow: 0, is_today: false, expected: 0, came: 0, late: 0, on_time: 0, absent: 0 },
    { day: '2026-10-05', dow: 1, is_today: false, expected: 4, came: 4, late: 0, on_time: 4, absent: 0 },
    { day: '2026-10-06', dow: 2, is_today: false, expected: 4, came: 2, late: 0, on_time: 2, absent: 2 },
    { day: '2026-10-07', dow: 3, is_today: false, expected: 4, came: 4, late: 2, on_time: 2, absent: 0 },
    { day: '2026-10-08', dow: 4, is_today: true,  expected: 4, came: 3, late: 1, on_time: 2, absent: 1 }
  ],
  todo: { expenses: { count: 2, total: 1250, today: 1 }, ot: { count: 0, minutes: 0 }, missing: { count: 3 },
          admin_requests: { count: 1 }, no_line: { count: 0 }, outstanding: { total: 5900 },
          notify: { enabled: true, time: '18:30', sent_today: false } }
};

const errors = [];
const todayCalls = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push((e.detail && e.detail.message) || e.message));
const dom = new JSDOM(html, {
  virtualConsole: vc, runScripts: 'dangerously', url: 'https://timework.scriptbin.dev/#overview', pretendToBeVisual: true,
  beforeParse(w) {
    w.bootstrap = { Modal: class { show(){} hide(){} static getInstance(){ return { hide(){} }; } } };
    w.scrollTo = () => {};
    w.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message)));
    // เก็บตัวจับเวลารีเฟรชของหน้าภาพรวมไว้เรียกเอง ไม่ต้องรอหนึ่งนาทีจริง
    const realSetInterval = w.setInterval.bind(w);
    w.setInterval = (fn, ms, ...rest) => {
      if (String(fn).includes('loadOverview')) w.__overviewTick = fn;
      return realSetInterval(fn, ms, ...rest);
    };
    w.fetch = async url => {
      const full = String(url), u = full.split('?')[0];
      if (u === '/api/reports/today') todayCalls.push(full);
      const body = u === '/api/me' ? { id: '1', name: 'เอก ทดสอบ', email: 't@t.co', role: 'admin', role_label: 'ผู้ดูแลระบบ',
            department_id: null, via_api_key: false, permissions: PERMS }
        : u === '/api/reports/today' ? TODAY
        : u === '/api/departments' ? [{ id: 3, name: 'ช่าง', active: true }, { id: 4, name: 'เลิกใช้', active: false }]
        : u === '/api/settings/notify' ? { enabled: true, label: '', time: '18:30', lastSent: '', has_recipient: true }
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
const goto = async h => { w.location.hash = h; w.dispatchEvent(new w.HashChangeEvent('hashchange')); await settle(10); };
const text = id => $(id).textContent.replace(/\s+/g, ' ').trim();

(async () => {
  await new Promise(r => w.addEventListener('load', r));
  await settle();
  let fail = 0;
  const check = (label, ok) => { console.log(`  ${ok ? '✅' : '❌'} ${label}`); if (!ok) fail++; };

  console.log('--- โหลดหน้า ---');
  check('ไม่มี JavaScript error', errors.length === 0);
  if (errors.length) console.log('     ', errors.slice(0, 3).join(' | '));
  check('หน้าภาพรวมเปิดอยู่', !$('view-overview').classList.contains('d-none'));

  console.log('\n--- การ์ดตัวเลข ---');
  check('มาทำงาน 3 / 4 คน', text('ovCame') === '3' && text('ovExpected') === '4');
  check('แถบความคืบหน้า 75%', $('ovCameBar').style.width === '75%');
  check('หมายเหตุบอกว่าไม่นับคนลาและวันหยุด', text('ovCameNote').startsWith('75% ของคนที่ต้องมาวันนี้'));
  check('มาสาย 1 คน รวม 12 นาที', text('ovLate') === '1' && text('ovLateNote').includes('รวม 12 นาที'));
  check('ยังไม่ลงเวลาเข้า 1 คน', text('ovMissing') === '1');
  check('ไม่ต้องมาตอนนี้ = ลา + หยุด + รอเข้ากะ = 3', text('ovAway') === '3'
    && text('ovAwayNote').includes('ลา 1') && text('ovAwayNote').includes('รอเข้ากะ 1'));

  console.log('\n--- แท็บและตาราง ---');
  const counts = Object.fromEntries([...d.querySelectorAll('#ovTabs [data-count]')].map(el => [el.dataset.count, el.textContent]));
  check(`ตัวเลขบนแท็บ ${JSON.stringify(counts)}`,
    JSON.stringify(counts) === JSON.stringify({ all: '7', attention: '2', working: '2', out: '1', away: '3' }));
  const rows = () => [...$('ovPeopleTable').querySelectorAll('tr')];
  check('ตารางแสดงครบ 7 คน', rows().length === 7);
  check('คนแรกมีป้าย ยังไม่ลงเวลาเข้า', rows()[0].textContent.includes('ยังไม่ลงเวลาเข้า'));
  const zz02 = rows()[1];
  check('คนที่ลง GPS มีไอคอนหมุด ป้ายสาย และป้ายนอกพื้นที่',
    !!zz02.querySelector('.bi-geo-alt') && zz02.textContent.includes('สาย 12 นาที') && zz02.textContent.includes('นอกพื้นที่ 350 ม.'));
  check('ชื่อขึ้นต้นด้วยสระหน้าใช้พยัญชนะเป็นอักษรย่อ (แก้ว → ก)', zz02.querySelector('.ov-avatar').textContent === 'ก');
  check('อักษรย่อบนเมนูผู้ใช้ข้ามสระหน้าด้วย (เอก → อ)', $('meInitial').textContent === 'อ' && $('mobileMeInitial').textContent === 'อ');
  check('ลงทางแชทมีไอคอนแชท', !!rows()[2].querySelector('.bi-chat-left'));
  check('ผู้ดูแลเติมย้อนหลังมีไอคอนดินสอ', !!rows()[6].querySelector('.bi-pencil'));
  check('วันหยุดตามตารางแสดงในช่องกะ', rows()[4].textContent.includes('ตามตารางประจำสัปดาห์'));
  check('รอเข้ากะบอกเวลาเข้ากะ', rows()[5].textContent.includes('รอเข้ากะ 13:00 น.'));

  $('ovTabs').querySelector('[data-tab="attention"]').click();
  check('แท็บต้องติดตามเหลือ 2 คน', rows().length === 2);
  check('แท็บที่กดถูกไฮไลต์', $('ovTabs').querySelector('[data-tab="attention"]').classList.contains('active')
    && !$('ovTabs').querySelector('[data-tab="all"]').classList.contains('active'));
  $('ovTabs').querySelector('[data-tab="away"]').click();
  check('แท็บลา · หยุด · รอเข้ากะ มี 3 คน', rows().length === 3);
  $('ovTabs').querySelector('[data-tab="out"]').click();
  check('แท็บออกแล้วมี 1 คน', rows().length === 1 && rows()[0].textContent.includes('ZZ03'));
  $('ovTabs').querySelector('[data-tab="all"]').click();

  console.log('\n--- รายชื่อบนมือถือ ---');
  const cards = () => $('ovPeopleList').querySelectorAll('.ov-person').length;
  check('แสดง 5 คนแรก', cards() === 5);
  check('ปุ่มดูทั้งหมดบอกจำนวน 7 คน', text('ovShowAll') === 'ดูทั้งหมด 7 คน' && !$('ovShowAll').classList.contains('d-none'));
  $('ovShowAll').click();
  check('กดดูทั้งหมดแล้วเห็นครบ 7 คน และปุ่มเปลี่ยนเป็นย่อรายการ', cards() === 7 && text('ovShowAll') === 'ย่อรายการ');
  $('ovTabs').querySelector('[data-tab="attention"]').click();
  check('เปลี่ยนแท็บแล้วซ่อนปุ่มเมื่อไม่ถึง 5 คน', cards() === 2 && $('ovShowAll').classList.contains('d-none'));
  $('ovTabs').querySelector('[data-tab="all"]').click();

  console.log('\n--- ต้องจัดการ ---');
  const links = [...$('ovTodo').querySelectorAll('a.todo-item')].map(a => a.getAttribute('href'));
  check(`ลิงก์ไปห้าหน้า ${links.join(' ')}`, links.join() === '#expenses,#pay,#missing,#admins,#employees');
  const zero = [...$('ovTodo').querySelectorAll('.todo-item.zero')].map(a => a.getAttribute('href'));
  check('รายการที่เป็นศูนย์ถูกทำให้จาง (OT และ LINE)', zero.join() === '#pay,#employees');
  check('ค่าใช้จ่ายบอกยอดรวมและที่ส่งวันนี้', $('ovTodo').textContent.includes('รวม ฿1,250.00 · ส่งวันนี้ 1 รายการ'));
  check('ยอดค้างจ่าย ฿5,900.00 พร้อมลิงก์ไปหน้าจ่ายเงิน',
    text('ovOutstanding').includes('฿5,900.00') && !!$('ovOutstanding').querySelector('a[href="#payrun"]'));
  check('แถบแจ้งเวลาที่จะส่งสรุปเข้า LINE', text('ovNotify').includes('สรุปวันนี้จะส่งเข้า LINE เวลา 18:30 น.')
    && !!$('ovNotify').querySelector('a[href="#settings"]'));

  console.log('\n--- ความเคลื่อนไหวล่าสุด ---');
  const feed = [...$('ovActivity').querySelectorAll('.ov-feed')];
  check('มี 2 รายการ', feed.length === 2);
  check('รายการแรกเป็นลงเวลาออกทางแชท ไม่มีพิกัด', feed[0].textContent.includes('ลงเวลาออก') && feed[0].textContent.includes('แชท LINE · ไม่มีพิกัด'));
  check('รายการที่สองบอก LIFF · GPS สาย และนอกพื้นที่', feed[1].textContent.includes('LIFF · GPS')
    && feed[1].textContent.includes('สาย 12 นาที') && feed[1].textContent.includes('นอกพื้นที่ 350 ม.'));

  console.log('\n--- กราฟเจ็ดวัน ---');
  const bars = [...$('ovChart').querySelectorAll('.ov-day')];
  check('มี 7 แท่ง', bars.length === 7);
  check('สรุปบนหัวการ์ด', text('ovWeekSummary') === 'มาทำงานเฉลี่ย 83% · มาสายรวม 5 ครั้ง');
  check('วันหยุดแสดงคำว่า หยุด และไม่มีแท่ง', bars[2].querySelector('.top').textContent === 'หยุด' && bars[2].querySelectorAll('.seg').length === 0);
  check('แท่งสุดท้ายเป็นวันนี้และถูกเน้น', bars[6].querySelector('.x').textContent === 'วันนี้' && bars[6].querySelector('.x').classList.contains('today'));
  check('วันที่ครบทั้งตรงเวลา สาย ไม่มา มีสามท่อน', bars[1].querySelectorAll('.seg').length === 3);
  check('ป้ายบนแท่งเป็น มา/ต้องมา', bars[1].querySelector('.top').textContent === '3/4');
  check('ชื่อวันภาษาไทยใต้แท่ง (ส 3)', bars[1].querySelector('.x').textContent === 'ส 3');
  check('มี aria-label ให้โปรแกรมอ่านหน้าจอ', bars[1].getAttribute('aria-label') === 'ส 3 ต้องมา 4 คน มา 3 ตรงเวลา 2 สาย 1 ไม่มา 1');
  bars[1].focus();
  check('โฟกัสแท่งแล้วกล่องรายละเอียดขึ้น', !$('ovTip').hidden && $('ovTip').textContent.includes('ตรงเวลา 2 · สาย 1 · ไม่มา 1'));
  bars[1].blur();
  check('ออกจากแท่งแล้วกล่องหาย', $('ovTip').hidden);

  console.log('\n--- เวลาอัปเดตและตัวเลือกแผนก ---');
  check('บอกเวลาอัปเดตและการรีเฟรชเอง', text('lastUpdated') === 'อัปเดต 10:42 น. · รีเฟรชเองทุก 1 นาที');
  check('ผู้ดูแลระบบเห็นตัวเลือกแผนก', !$('overviewDeptWrap').classList.contains('d-none'));
  const opts = [...$('overviewDepartment').options].map(o => o.textContent);
  check('มีทุกแผนกและเฉพาะแผนกที่ยังใช้งาน', opts.join() === 'ทุกแผนก,ช่าง');
  const before = todayCalls.length;
  $('overviewDepartment').value = '3';
  $('overviewDepartment').dispatchEvent(new w.Event('change'));
  await settle(5);
  check('เปลี่ยนแผนกแล้วโหลดใหม่พร้อม departmentId=3', todayCalls.length === before + 1 && todayCalls.at(-1).endsWith('?departmentId=3'));

  console.log('\n--- รีเฟรชเองทุกนาที ---');
  check('ตั้งตัวจับเวลาไว้', typeof w.__overviewTick === 'function');
  let n = todayCalls.length;
  w.__overviewTick(); await settle(5);
  check('อยู่หน้าภาพรวม ถึงเวลาแล้วโหลดใหม่', todayCalls.length === n + 1);
  await goto('#employees');
  check('ออกจากหน้าภาพรวมแล้วตัวเลือกแผนกถูกซ่อน', $('overviewDeptWrap').classList.contains('d-none'));
  check('ข้อความ รีเฟรชเองทุก 1 นาที ไม่ค้างอยู่ในหน้าอื่น', !text('lastUpdated').includes('รีเฟรชเอง'));
  n = todayCalls.length;
  w.__overviewTick(); await settle(5);
  check('อยู่หน้าอื่น ถึงเวลาแล้วไม่โหลด', todayCalls.length === n);

  console.log(fail ? `\n❌ ไม่ผ่าน ${fail} ข้อ` : '\n✅ ผ่านทั้งหมด');
  process.exit(fail ? 1 : 0);
})();
