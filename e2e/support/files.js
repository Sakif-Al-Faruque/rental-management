// Checks on downloaded files
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

/** The download is a real PDF file. Returns its bytes. */
export async function expectPdf(download, namePattern) {
  if (namePattern) expect(download.suggestedFilename()).toMatch(namePattern);
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(5000); // a drawn page, not an empty file
  return bytes;
}

/** Collects every download the page starts while `action` runs, until `count` have arrived */
export async function downloadsDuring(page, count, action) {
  const files = [];
  const done = new Promise((resolve) => {
    const on = (d) => {
      files.push(d);
      if (files.length === count) {
        page.off('download', on);
        resolve();
      }
    };
    page.on('download', on);
  });
  await action();
  await Promise.race([done, page.waitForTimeout(20_000)]);
  return files;
}
