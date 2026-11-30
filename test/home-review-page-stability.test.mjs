import assert from 'node:assert/strict';
import test from 'node:test';
import { createReviewPageStability } from '../frontend/src/lib/review-page-stability.js';

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

for (const action of ['Confirm', 'Mark Done']) {
  test(`loads every remaining row once when ${action} commits before the page response`, async () => {
    const stability = createReviewPageStability();
    let serverRows = Array.from({ length: 25 }, (_, index) => `review-${String(index + 1).padStart(2, '0')}`);
    let loadedRows = serverRows.slice(0, 10);
    const offsets = [];
    const pageRequestStarted = deferred();
    const allowPageSlice = deferred();
    const firstPageSliced = deferred();
    const completionApplied = deferred();
    const allowCompletionResponse = deferred();

    const fetchPage = async (offset) => {
      offsets.push(offset);
      if (offsets.length === 1) {
        pageRequestStarted.resolve();
        await allowPageSlice.promise;
      }
      const page = { rows: serverRows.slice(offset, offset + 10), total: serverRows.length };
      if (offsets.length === 1) firstPageSliced.resolve();
      return page;
    };

    const firstLoad = stability.loadPage(fetchPage, () => loadedRows.length);
    await pageRequestStarted.promise;
    const completion = stability.trackCompletion(async () => {
      serverRows = serverRows.filter((row) => row !== 'review-02');
      completionApplied.resolve();
      await allowCompletionResponse.promise;
      loadedRows = loadedRows.filter((row) => row !== 'review-02');
    });
    await completionApplied.promise;
    allowPageSlice.resolve();
    await firstPageSliced.promise;

    let pageFinishedBeforeCompletion = false;
    firstLoad.then(() => { pageFinishedBeforeCompletion = true; });
    await Promise.resolve();
    assert.equal(pageFinishedBeforeCompletion, false);

    allowCompletionResponse.resolve();
    await completion;
    const firstPage = await firstLoad;
    loadedRows = [...loadedRows, ...firstPage.rows.filter((row) => !loadedRows.includes(row))];
    assert.equal(firstPage.rows[0], 'review-11');

    while (loadedRows.length < serverRows.length) {
      const page = await stability.loadPage(fetchPage, () => loadedRows.length);
      loadedRows = [...loadedRows, ...page.rows.filter((row) => !loadedRows.includes(row))];
    }

    assert.deepEqual(offsets, [10, 9, 19]);
    assert.equal(loadedRows.length, 24);
    assert.equal(new Set(loadedRows).size, 24);
    assert.deepEqual(loadedRows, serverRows);
  });
}
