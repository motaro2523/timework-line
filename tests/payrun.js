// หน้าจ่ายเงินเดือน: แถวละหนึ่งเดือน หักเงินเบิกของเดือนนั้นให้เอง จ่ายเรียงเดือน แก้ยอดได้แค่เดือนล่าสุดที่เลือก
// และจำลองการเปิดหน้าตรงๆ ตอนรายชื่อพนักงานยังโหลดไม่เสร็จ (เคยเป็นบั๊กจริง ช่องเลือกพนักงานค้างว่าง)
const { JSDOM, VirtualConsole } = require('/tmp/t/node_modules/jsdom');
const html = require('fs').readFileSync('/app/public/index.html', 'utf8');
const PERMS = Object.fromEntries(['overview','employees','shifts','schedule','leaves','logs','missing','ot',
  'reports','pay','advance','expenses','expensePermission','settings','admins'].map(k => [k, 'edit']));
const EMPLOYEES = [
  { id:2, employee_code:'ZZ02', name:'ทดสอบ สอง', active:true,  line_user_id:'U2' },
  { id:3, employee_code:'ZZ03', name:'ทดสอบ สาม', active:false, line_user_id:'U3' }
];
// ต.ค. ค่าแรง 12,800 เบิกไปเท่ากันพอดี · พ.ย. ค่าแรง 12,000 เบิก 5,900 · มีเงินที่จ่ายไว้ก่อน 1,000 และค่าใช้จ่าย 300
const OUTSTANDING = { wage_paid_through:'2026-09-30', as_of:'2026-12-08', credit:1000, credits:[{ id:'10', remaining:1000 }],
  items:[
    { key:'wage:2026-10', source:'wage', month:'2026-10', amount:12800, label:'ค่าแรงและ OT เดือน ต.ค. 69', detail:'ทำงาน 16 วัน · ค่าแรง 12,800.00' },
    { key:'wage:2026-11', source:'wage', month:'2026-11', amount:12000, label:'ค่าแรงและ OT เดือน พ.ย. 69', detail:'ทำงาน 15 วัน · ค่าแรง 12,000.00' },
    { key:'advance:21', source:'advance', month:'2026-10', date:'2026-10-04', amount:-8000, label:'หักเงินเบิกล่วงหน้า 4 ต.ค. 69', detail:'' },
    { key:'advance:22', source:'advance', month:'2026-10', date:'2026-10-31', amount:-4800, label:'หักเงินเบิกล่วงหน้า 31 ต.ค. 69', detail:'' },
    { key:'advance:23', source:'advance', month:'2026-11', date:'2026-11-03', amount:-5900, label:'หักเงินเบิกล่วงหน้า 3 พ.ย. 69', detail:'ค่าแรง' },
    { key:'expense:5', source:'expense', month:'2026-11', date:'2026-11-15', amount:300, label:'ค่าใช้จ่าย ค่าน้ำมัน 15 พ.ย. 69', detail:'' },
    { key:'settled:10', source:'settled', amount:-1000, locked:true, label:'จ่ายไปแล้วเมื่อ 28 ก.ย. 69', detail:'' }
  ] };
const HISTORY_PARTS = [
  { source:'wage', label:'ค่าแรงและ OT เดือน ก.ย. 69', amount:12600 },
  { source:'advance', label:'หักเงินเบิกล่วงหน้า 8 ก.ย. 69', amount:-2400 },
  { source:'advance', label:'หักเงินเบิกล่วงหน้า 9 ก.ย. 69', amount:-2000 },
  { source:'advance', label:'หักเงินเบิกล่วงหน้า 17 ก.ย. 69', amount:-1000 }
];
const posted = [];
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push((e.detail && e.detail.message) || e.message));
const dom = new JSDOM(html, {
  virtualConsole: vc, runScripts:'dangerously', url:'https://timework.scriptbin.dev/#payrun', pretendToBeVisual:true,
  beforeParse(w) {
    w.bootstrap = { Modal: class { show(){} hide(){} static getInstance(){ return { hide(){} }; } } };
    w.scrollTo = () => {};
    w.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message)));
    w.fetch = async (url, options) => {
      const u = String(url);
      if (u.includes('/api/payruns') && options?.method === 'POST') {
        posted.push(JSON.parse(options.body));
        return { ok:true, status:201, json:async () => ({ id:'99', total:6400, credit_used:1000, transfer:5400, items:5 }) };
      }
      // รายชื่อพนักงานมาช้ากว่า /api/me ตั้งใจให้หน้าจ่ายเงินโหลดก่อนรายชื่อมาถึง
      if (u.includes('/api/employees')) await new Promise(r => setTimeout(r, 600));
      const body = u.includes('/api/me') ? { id:'1', name:'ผู้ทดสอบ', email:'t@t.co', role:'admin', role_label:'ผู้ดูแลระบบ',
            department_id:null, via_api_key:false, permissions:PERMS }
        : u.includes('/api/payruns/outstanding') ? OUTSTANDING
        : u.includes('/allocations') ? HISTORY_PARTS
        : u.includes('/api/payroll/entries') && u.includes('kind=payment') ? [{ id:7, employee_id:'2', entry_date:'2026-09-30', kind:'payment', amount:7200, method:'โอนธนาคาร', has_attachment:false }]
        : u.includes('/api/employees') ? EMPLOYEES
        : u.includes('/api/payroll') && !u.includes('entries') ? { rows: [] }
        : [];
      return { ok:true, status:200, json:async () => body };
    };
  }
});
const w = dom.window, d = w.document, $ = id => d.getElementById(id);
const settle = async (n = 25) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 60)); };
const text = el => el.textContent.replace(/\s+/g, ' ').trim();
(async () => {
  await new Promise(r => w.addEventListener('load', r));
  await settle(40);
  let fail = 0;
  const check = (label, ok) => { console.log(`  ${ok ? '✅' : '❌'} ${label}`); if (!ok) fail++; };

  console.log('--- เมนูและการเปิดหน้าตรงๆ ตอนรายชื่อยังมาไม่ถึง ---');
  const menu = [...d.querySelectorAll('.sidebar .nav-link[data-page]')].map(a => a.dataset.page);
  check('เมนูชื่อ จ่ายเงินเดือน', text(d.querySelector('.nav-link[data-page="payrun"] .nav-text')) === 'จ่ายเงินเดือน');
  check('เมนูการเงินเรียง ค่าตอบแทน → จ่ายเงินเดือน → เงินที่เบิก', menu.indexOf('pay') + 1 === menu.indexOf('payrun') && menu.indexOf('payrun') + 1 === menu.indexOf('advance'));
  check('หน้าจ่ายเงินเดือนแสดงอยู่', !$('view-payrun').classList.contains('d-none'));
  const options = [...$('payrunEmployee').options].map(o => o.textContent);
  check(`ช่องเลือกพนักงานมีรายชื่อแล้ว (พบ ${options.length - 1} คน)`, options.length === 2 && options.some(o => o.includes('ZZ02')));
  check('ไม่มีพนักงานที่ปิดใช้งาน', !options.some(o => o.includes('ZZ03')));

  console.log('\n--- เลือกพนักงานแล้วเห็นเป็นรายเดือน ---');
  $('payrunEmployee').value = '2';
  $('payrunEmployee').dispatchEvent(new w.Event('change', { bubbles:true }));
  await settle(10);
  const months = [...$('payrunTable').querySelectorAll('tr[data-month]')];
  check('แถวละเดือน 2 แถว ต.ค. และ พ.ย.', months.length === 2 && months[0].dataset.month === '2026-10' && months[1].dataset.month === '2026-11');
  check('ต.ค. ค้าง 0.00 เพราะเบิกไปเท่าค่าแรง', text(months[0].children[2]) === '0.00');
  check('พ.ย. ค้าง 6,100.00 (12,000 − 5,900)', text(months[1].children[2]) === '6,100.00');
  check('บรรยายค่าแรงและเงินเบิกของเดือน', text(months[1]).includes('ทำงาน 15 วัน') && text(months[1]).includes('เบิกไปแล้ว -5,900.00') && text(months[1]).includes('(1 รายการ)'));
  check('เงินเบิกไม่ขึ้นเป็นแถวแยกให้ติ๊กทีละรายการ', !$('payrunTable').querySelector('tr[data-key^="advance:"]'));
  const list = months[0].querySelector('[data-advance-list]');
  check('รายการเบิกย่อยซ่อนไว้ก่อน', list.classList.contains('d-none'));
  months[0].querySelector('[data-toggle-advances]').click(); await settle(2);
  check('กดดูแล้วเห็นเงินเบิก 2 รายการพร้อมวันที่', !list.classList.contains('d-none') && list.children.length === 2);
  check('ค่าใช้จ่ายแยกหัวข้อของตัวเอง ติ๊กได้', text($('payrunTable')).includes('ค่าใช้จ่ายที่อนุมัติแล้ว') && !!$('payrunTable').querySelector('tr[data-key="expense:5"] input[data-pick]'));
  check('เงินที่จ่ายไว้ก่อนอยู่หัวข้อของตัวเอง ติ๊กไม่ได้', !$('payrunTable').querySelector('tr[data-key="settled:10"] input[data-pick]'));
  check('สรุปยอดค้างรวม 5,400 (6,100 + 300 − 1,000)', text($('payrunSummary')).startsWith('ค้างจ่ายรวม 5,400.00'));

  console.log('\n--- ติ๊กเดือนต้องเรียงจากเดือนเก่า ---');
  const novBox = months[1].querySelector('[data-pick-month]');
  const octBox = months[0].querySelector('[data-pick-month]');
  novBox.checked = true; novBox.dispatchEvent(new w.Event('change', { bubbles:true })); await settle(3);
  check('ติ๊ก พ.ย. แล้ว ต.ค. ถูกติ๊กให้ด้วย', octBox.checked);
  check('แก้ยอดได้เฉพาะเดือนล่าสุดที่ติ๊ก', months[0].querySelector('[data-amount]').disabled && !months[1].querySelector('[data-amount]').disabled);
  check('รวมที่เลือก 6,100.00 หักเงินที่จ่ายไว้ 1,000 เหลือโอน 5,100.00',
    $('payrunPickedTotal').textContent === '6,100.00' && $('payrunCredit').textContent === '−1,000.00' && $('payrunTotal').textContent === '5,100.00');
  check('บอกจำนวนเดือนที่เลือก', text($('payrunCount')) === 'เลือก เงินเดือน 2 เดือน');
  octBox.checked = false; octBox.dispatchEvent(new w.Event('change', { bubbles:true })); await settle(3);
  check('เอา ต.ค. ออก แล้ว พ.ย. ถูกเอาออกด้วย', !novBox.checked);
  check('ไม่มีอะไรเลือก ปุ่มบันทึกกดไม่ได้', $('payrunSaveBtn').disabled);

  console.log('\n--- จ่ายบางส่วนของเดือนล่าสุด ---');
  novBox.checked = true; novBox.dispatchEvent(new w.Event('change', { bubbles:true })); await settle(3);
  const novAmount = months[1].querySelector('[data-amount]');
  novAmount.value = '7000'; novAmount.dispatchEvent(new w.Event('input', { bubbles:true })); await settle(2);
  check('ใส่เกินยอดค้างของเดือน ขึ้นเตือนและบันทึกไม่ได้', text($('payrunCount')).includes('ต้องอยู่ระหว่าง') && $('payrunSaveBtn').disabled);
  novAmount.value = '3000'; novAmount.dispatchEvent(new w.Event('input', { bubbles:true })); await settle(2);
  check('ใส่ 3,000 ได้ ยอดโอน 2,000.00 (3,000 − 1,000 ที่จ่ายไว้)', $('payrunTotal').textContent === '2,000.00' && !$('payrunSaveBtn').disabled);
  const expenseBox = $('payrunTable').querySelector('tr[data-key="expense:5"] input[data-pick]');
  expenseBox.checked = true; expenseBox.dispatchEvent(new w.Event('change', { bubbles:true })); await settle(2);
  check('ติ๊กค่าใช้จ่ายเพิ่ม บอกทั้งเดือนและรายการ', text($('payrunCount')) === 'เลือก เงินเดือน 2 เดือน · ค่าใช้จ่าย 1 รายการ');

  $('payrunSaveBtn').dispatchEvent(new w.Event('click', { bubbles:true }));
  await settle(10);
  const items = posted[0]?.items ?? [];
  const byKey = Object.fromEntries(items.map(item => [item.key, item.amount]));
  check(`ส่งเงินเบิกทุกรายการของเดือนที่เลือก (${items.length} รายการ)`, byKey['advance:21'] === -8000 && byKey['advance:22'] === -4800 && byKey['advance:23'] === -5900);
  check('ต.ค. ส่งค่าแรงเต็ม 12,800', byKey['wage:2026-10'] === 12800);
  check('พ.ย. ส่งค่าแรง 8,900 (ยอดที่ใส่ 3,000 + เงินเบิก 5,900)', byKey['wage:2026-11'] === 8900);
  check('ส่งค่าใช้จ่ายด้วย', byKey['expense:5'] === 300);
  check('แจ้งผลว่าโอนเท่าไร', /5,400\.00/.test($('payrunMsg').textContent));

  console.log('\n--- ประวัติการจ่ายอ่านง่าย ---');
  const history = $('payrunHistory');
  check('ค่าแรงแสดงเป็นบรรทัดของตัวเอง', text(history).includes('ค่าแรงและ OT เดือน ก.ย. 69'));
  const group = history.querySelector('details');
  check('เงินเบิกหลายรายการรวมเป็นก้อนเดียว กดดูได้', !!group && text(group.querySelector('summary')) === 'หักเงินเบิกล่วงหน้า 3 รายการ -5,400.00' && group.querySelectorAll('.border-start > div').length === 3);

  check('ไม่มี JavaScript error', errors.length === 0);
  if (errors.length) console.log('     ', errors.slice(0, 3).join(' | '));
  console.log(fail ? `\n❌ ไม่ผ่าน ${fail} ข้อ` : '\n✅ ผ่านทั้งหมด');
  process.exit(fail ? 1 : 0);
})();
