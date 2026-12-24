import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';

import { parsePdfBuffer } from '../pdf-parser';

// Runs where the server's OCR tools are (deploy/install.sh); skipped on Windows.
function hasTools(): boolean {
  if (process.platform === 'win32') return false;
  try { execFileSync('tesseract', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

(hasTools() ? it : it.skip)('reads a scanned application on Linux', async () => {
  const text = await PDFDocument.create();
  text.registerFontkit(fontkit);
  const font = await text.embedFont(readFileSync(join(process.cwd(), 'assets/fonts/Inter_400Regular.ttf')));
  const page = text.addPage([595, 842]);
  const rows = [['Номер заявки', '369912844'], ['Состояние', 'В обработке'], ['Пароль для проверки', '11214']];
  page.drawText('Согласование проектно-сметной документации', { x: 50, y: 760, size: 14, font });
  rows.forEach(([label, value], i) => {
    page.drawText(label, { x: 50, y: 700 - i * 30, size: 13, font });
    page.drawText(value, { x: 300, y: 700 - i * 30, size: 13, font });
  });
  const dir = mkdtempSync(join(tmpdir(), 'ocr-test-'));
  writeFileSync(join(dir, 'a.pdf'), await text.save());
  execFileSync('pdftoppm', ['-r', '150', '-singlefile', '-png', join(dir, 'a.pdf'), join(dir, 'scan')]);
  const scan = await PDFDocument.create();
  const image = await scan.embedPng(readFileSync(join(dir, 'scan.png')));
  scan.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });

  const parsed = await parsePdfBuffer(Buffer.from(await scan.save()));
  expect(parsed.application_number).toBe('369912844');
  expect(parsed.verification_password).toBe('11214');
  expect(parsed.status).toMatch(/обработке/i);
}, 90_000);

// The status PDF is skipped without a font, so make sure the server has one.
(process.platform === 'linux' ? it : it.skip)('has the fonts for the status PDF', () => {
  expect(existsSync('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf')).toBe(true);
  expect(existsSync('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf')).toBe(true);
});
