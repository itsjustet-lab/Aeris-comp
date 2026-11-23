import puppeteer from 'puppeteer';

(async () => {
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));
  
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle0' });
  
  // Start session to allow audio/video playback
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent.includes('Begin Voice Session'));
    if (btn) btn.click();
  });
  
  await new Promise(r => setTimeout(r, 1000));
  
  // Inject mock trigger and transcript
  await page.evaluate(() => {
    // Force a transcript
    window.postMessage({ type: 'mock-transcript', text: 'wow that is crazy' }, '*');
  });
  
  await new Promise(r => setTimeout(r, 1000));
  
  await browser.close();
})();
