import { chromium } from 'playwright';

const URL = 'http://localhost:3000/chaos';

(async () => {
  const browser = await chromium.launch({
    headless: false,
    args: ['--window-size=1920,1080'],
  });

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: {
      dir: './videos',
      size: { width: 1920, height: 1080 },
    },
  });

  const page = await context.newPage();
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.locator('canvas').waitFor({ state: 'visible' });

  // 1. Estado sano inicial (3.5s)
  await page.waitForTimeout(3500);

  // 2. Desatar caos total y acercar cámara al Núcleo y Herramientas
  await page.getByRole('button', { name: /DESATAR CAOS TOTAL/i }).click();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /^Núcleo$/i }).click();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /^Herramientas$/i }).click();
  await page.waitForTimeout(2000);

  // 3. Volver a Vista General y activar las 4 defensas una por una
  await page.getByRole('button', { name: /^Vista General$/i }).click();
  await page.waitForTimeout(1200);

  const defensas = [
    /Cola Redis/i,
    /Guardrails/i,
    /Auto-Recuperación/i,
    /Corte de Bucle/i,
  ];

  for (const defensa of defensas) {
    await page.getByRole('switch', { name: defensa }).click();
    await page.waitForTimeout(1600);
  }

  // 4. Mostrar el sistema recuperado (4.5s)
  await page.waitForTimeout(4500);

  const videoPath = await page.video()?.path();
  await context.close();
  await browser.close();
  console.log('Video guardado en:', videoPath);
})();
