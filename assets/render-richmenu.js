// เรนเดอร์ assets/richmenu-employee.html เป็น richmenu-employee.png ขนาด 2500×843 (วิธีรันอยู่ใน docs/MEMORY.md)
const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 2500, height: 843, deviceScaleFactor: 1 });
  await page.goto('file:///in/richmenu-employee.html', { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  // ปรับขนาดตัวอักษรให้คำว่า ลงเวลาเข้า กว้าง 590 จุด เท่ากับในภาพหน้าจอเดิม (205 จาก 869 จุด)
  const result = await page.evaluate(() => {
    const probe = document.createElement('span'); probe.textContent = 'ลงเวลาเข้า';
    probe.style.cssText = 'position:absolute;font-size:100px;visibility:hidden';
    document.body.appendChild(probe);
    const size = Math.round(100 * 590 / probe.getBoundingClientRect().width);
    probe.remove();
    document.documentElement.style.setProperty('--size', size + 'px');
    return { size, font: document.fonts.check('500 100px "Noto Sans Thai"') };
  });
  await page.screenshot({ path: '/out/richmenu-employee.png', type: 'png' });
  console.log(JSON.stringify(result));
  await browser.close();
})();
