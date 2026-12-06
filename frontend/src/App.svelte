<script>
  import { version as appVersion } from '../../package.json';
  import { onMount, tick } from 'svelte';
  import { request } from './lib/api.js';
  import { createSummaryCache } from './lib/client-state.js';
  import { createReviewPageStability } from './lib/review-page-stability.js';
  import { isUnmodifiedPrimaryClick, pathForRoute, routeFromPath } from './lib/router.js';
  import { itemName, matchItem } from './lib/expense-form.js';
  import Picker from './lib/Picker.svelte';
  import DictationButton from './lib/DictationButton.svelte';

  let csrf = '';
  let boot = null;
  let signedIn = false;
  let view = 'home';
  let loginPassword = '';
  let loginError = '';
  let quickError = '';
  let quick = { merchant: '', amount: '', date: today(), account: '', category: '', note: '' };
  let search = '';
  let transactions = [];
  let purchaseGroupSelection = [];
  let purchaseGroupCategoryId = '';
  let purchaseGroupComment = '';
  let purchaseGroupError = '';
  let purchaseGroupBusy = false;
  let purchaseGroupActionId = '';
  let batch = [];
  let assistantJobs = [];
  let chatOpen = false;
  let chatTab = 'chat';
  let chatText = '';
  let chatImageInput;
  let receiptLoading = false;
  let pendingReceipt = null;
  let pendingReceiptPreview = '';
  let receiptPreviewOpen = false;
  let receiptRetryTimer = null;
  let receiptRetryAt = null;
  let receiptRetries = 0;
  let chatPoll = null;
  let hideAmounts = false;
  let summaryPeriod = '90';
  let summaryData = null;
  let categoryPlanData = null;
  let categoryPlanError = '';
  let categoryPlanMonth = today().slice(0, 7);
  let sharedData = null;
  let accountsData = null;
  let accountsError = '';
  let plaidData = null;
  let plaidError = '';
  let plaidBusy = false;
  let plaidSyncing = new Set();
  let reviewsData = [];
  let homeReviews = [];
  const homeReviewPageStability = createReviewPageStability();
  const HOME_REVIEW_PAGE_SIZE = 10;
  const HOME_REVIEW_REFILL_SIZE = 5;
  let homeReviewTotal = 0;
  let homeReviewCompletionCount = 0;
  let homeReviewRefillsPending = 0;
  let homeReviewsLoading = false;
  let homeReviewError = '';
  let homeAttentionTransactionIds = [];
  let homeReviewBusyId = '';
  let displayedReviews = [];
  let reviewDetailId = '';
  let reviewDetail = null;
  let reviewDetailLoading = false;
  let reviewDetailError = '';
  let reviewDraft = { id: '', category: '', note: '' };
  let reviewsError = '';
  let reviewsStatus = 'completed';
  let reviewQuery = '';
  let reviewFilters = { date: '', merchant: '', account: '', source: '', amount: '' };
  let reviewSort = { key: 'date', direction: 'desc' };
  let reviewUploading = false;
  let reviewAuditing = false;
  let reviewAuditNotice = '';
  let reviewLaterId = '';
  let reviewLaterNote = '';
  let reviewLaterBusy = false;
  let reviewLaterTransaction = null;
  let summaryDetail = null;
  let summaryDetailFilters = null;
  let summaryUpdatedAt = null;
  let recentUpdatedAt = null;
  let detailAccount = '';
  let detailCategory = '';
  let editingInstructionId = '';
  let hoveredMonth = null;
  let editingId = null;
  let edit = null;
  let editError = '';
  let editSource = '';
  let savingEdit = false;
  let editNotice = null;
  let noticeTimer = null;
  let routeTransactionId = '';
  let routeAccountId = '';
  let highlightedTransactionId = '';
  let searchTimer = null;
  let transactionDetail = null;
  let transactionDetailError = '';
  let accountDetail = null;
  let accountDetailError = '';
  let tableFilters = { date: '', merchant: '', account: '', category: '', amount: '' };
  let tableSort = { key: 'date', direction: 'desc' };
  let splittingId = null;
  let splitPerson = '';
  let splitMode = 'equal';
  let splitShares = [{ person: '', value: '' }];
  let splitItems = [];
  let detailLoadVersion = 0;
  const summaryCache = createSummaryCache();
  async function loadHomeReviews(offset = 0, { append = false, limit = HOME_REVIEW_PAGE_SIZE } = {}) {
    homeReviewsLoading = true; homeReviewError = '';
    try {
      const page = await homeReviewPageStability.loadPage(
        (pageOffset) => request(`/api/reviews?status=open&offset=${pageOffset}&limit=${limit}&paged=true`, { csrf }),
        () => append ? homeReviews.length : offset
      );
      if (!Array.isArray(page?.rows) || !Number.isSafeInteger(page.total) || page.total < 0) throw new Error('The review queue returned an invalid page.');
      const rows = page.rows.map(normalizeHomeReview);
      homeReviews = append ? [...homeReviews, ...rows.filter((row) => !homeReviews.some((current) => current.id === row.id))] : rows;
      homeReviewTotal = page.total;
      homeAttentionTransactionIds = Array.isArray(page.attentionTransactionIds) ? page.attentionTransactionIds : homeAttentionTransactionIds;
    } catch (error) { homeReviewError = error.message; }
    finally {
      homeReviewsLoading = false;
      if (homeReviewRefillsPending) {
        if (homeReviews.length < homeReviewTotal) {
          homeReviewRefillsPending -= 1;
          await replenishHomeReviews();
        } else {
          homeReviewRefillsPending = 0;
        }
      }
    }
  }
  async function loadMoreHomeReviews() {
    if (homeReviewsLoading || homeReviews.length >= homeReviewTotal) return;
    await loadHomeReviews(homeReviews.length, { append: true, limit: HOME_REVIEW_PAGE_SIZE });
  }
  async function replenishHomeReviews() {
    if (homeReviewsLoading) { homeReviewRefillsPending += 1; return; }
    if (homeReviews.length >= homeReviewTotal) return;
    await loadHomeReviews(homeReviews.length, { append: true, limit: HOME_REVIEW_REFILL_SIZE });
  }
  async function homeReviewCompleted() {
    homeReviewCompletionCount += 1;
    homeReviewTotal = Math.max(0, homeReviewTotal - 1);
    if (homeReviewCompletionCount === HOME_REVIEW_REFILL_SIZE) {
      homeReviewCompletionCount = 0;
      await replenishHomeReviews();
    }
  }

  onMount(() => {
    hideAmounts = localStorage.getItem('borton-hide-amounts') === '1';
    const applyBrowserRoute = () => {
      const route = routeFromPath(window.location.pathname);
      routeTransactionId = route.transactionId;
      routeAccountId = route.accountId || '';
      void applyView(route.view, route.transactionId, route.accountId || '');
    };
    const initialRoute = routeFromPath(window.location.pathname);
    view = initialRoute.view;
    routeTransactionId = initialRoute.transactionId;
    routeAccountId = initialRoute.accountId || '';
    window.addEventListener('popstate', applyBrowserRoute);
    void (async () => {
      try {
        const session = await fetch('/api/session');
        if (session.ok) { csrf = (await session.json()).csrf; await loadBoot(); await loadAssistantJobs(); }
      } catch (error) { loginError = `Could not restore your session: ${error.message || 'network error'}`; }
    })();
    const viewport = window.visualViewport;
    const updateViewport = () => {
      document.documentElement.style.setProperty('--borton-viewport-height', `${viewport?.height || window.innerHeight}px`);
      document.documentElement.style.setProperty('--borton-viewport-top', `${viewport?.offsetTop || 0}px`);
    };
    updateViewport();
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    chatPoll = setInterval(() => { if (signedIn && chatOpen) void loadAssistantJobs(); }, 1500);
    return () => {
      clearInterval(chatPoll);
      window.removeEventListener('popstate', applyBrowserRoute);
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      document.documentElement.style.removeProperty('--borton-viewport-height');
      document.documentElement.style.removeProperty('--borton-viewport-top');
      document.body.classList.remove('chat-open');
      if (receiptRetryTimer) clearTimeout(receiptRetryTimer);
      clearTimeout(searchTimer);
      if (pendingReceiptPreview.startsWith('blob:')) URL.revokeObjectURL(pendingReceiptPreview);
    };
  });
  $: if (typeof document !== 'undefined') document.body.classList.toggle('chat-open', chatOpen);
  $: { reviewsData; reviewFilters; reviewSort; displayedReviews = filteredReviews(); }
  $: if (typeof document !== 'undefined') document.body.classList.toggle('reviews-empty', view === 'reviews' && signedIn && displayedReviews.length === 0);
  $: accounts = boot?.accounts || [];
  $: categories = boot?.categories || [];
  const chartColors = ['#176b4d', '#3d8f70', '#76b795', '#d2a74c', '#c66a4a', '#7e89bb'];
  $: money = (cents) => hideAmounts ? '••••' : new Intl.NumberFormat('en-CA', { style: 'currency', currency: boot?.currency || 'CAD' }).format((cents || 0) / 100);
  $: categoryChart = makeCategoryChart(summaryData?.byCategory || []);
  $: monthChart = [...(summaryData?.monthCategories || [])].sort((left, right) => left.name.localeCompare(right.name));
  $: monthMaximum = Math.max(...monthChart.map((row) => row.amountCents), 1);
  $: categoryColorMap = new Map((summaryData?.byCategory || []).map((row, index) => [row.id, chartColors[index % chartColors.length]]));

  function makeCategoryChart(rows) {
    const top = rows.slice(0, 5); const remainder = rows.slice(5).reduce((total, row) => total + row.amountCents, 0);
    return remainder ? [...top, { name: 'Other', amountCents: remainder, count: 0, filters: null }] : top;
  }

  function categoryGradient(rows) {
    const total = rows.reduce((sum, row) => sum + row.amountCents, 0) || 1; let start = 0;
    return `conic-gradient(${rows.map((row, index) => { const end = start + (row.amountCents / total) * 100; const slice = `${chartColors[index % chartColors.length]} ${start}% ${end}%`; start = end; return slice; }).join(', ')})`;
  }

  function monthHeight(amount) { return Math.max(8, Math.round((amount / monthMaximum) * 100)); }
  function monthLabel(month) { return new Intl.DateTimeFormat('en-CA', { month: 'short' }).format(new Date(`${month}-15T12:00:00Z`)); }
  function monthLongLabel(month) { return new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00Z`)); }
  function periodLabel(period) { return period === 'all' ? 'All time' : period === '365' ? 'Last 12 months' : `Last ${period} days`; }
  function categoryColor(row) { return categoryColorMap.get(row.id) || '#7e89bb'; }
  function categoryPlanPercent(row) { return row.budgetedCents > 0 ? Math.min(100, Math.round((row.spentCents / row.budgetedCents) * 100)) : 0; }
  function splitSharePercent(share, totalCents) { return totalCents > 0 ? Math.round((Math.abs(share.amountCents) / totalCents) * 100) : 0; }

  function today() {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${date.year}-${date.month}-${date.day}`;
  }

  async function loadBoot({ refreshView = true } = {}) {
    const data = await request('/api/bootstrap', { csrf });
    boot = data;
    transactions = data.transactions; recentUpdatedAt = new Date();
    signedIn = true;
    if (refreshView) await applyView(view, routeTransactionId);
  }

  async function signIn() {
    loginError = '';
    try {
      const response = await fetch('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: loginPassword }) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      csrf = data.csrf; await loadBoot(); await loadAssistantJobs();
    } catch (error) { loginError = error.message; }
  }

  async function logout() {
    try { await request('/logout', { csrf, method: 'POST', body: {} }); } catch { /* Clear the local session state even if the browser already lost the cookie. */ }
    signedIn = false;
    csrf = '';
    boot = null;
    loginPassword = '';
    loginError = '';
    chatOpen = false;
    assistantJobs = [];
  }

  function show(next, { transactionId = '', accountId = '', replace = false } = {}) {
    routeTransactionId = transactionId;
    routeAccountId = accountId;
    const path = pathForRoute(next, transactionId, accountId);
    window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
    return applyView(next, transactionId, accountId);
  }

  function navigate(event, next) {
    if (!isUnmodifiedPrimaryClick(event)) return;
    event.preventDefault();
    void show(next);
  }

  async function applyView(next, transactionId = '', accountId = '') {
    view = next;
    routeTransactionId = transactionId;
    routeAccountId = accountId;
    summaryDetail = null;
    highlightedTransactionId = '';
    if (!signedIn) return;
    if (next === 'home') { if (transactionId) await openTransaction(transactionId); await loadHomeReviews(); }
    if (next === 'transaction') await loadTransactionDetail(transactionId);
    if (next === 'summary') await loadSummary();
    if (next === 'categories') await loadCategoryPlan();
    if (next === 'shared') await loadShared();
    if (next === 'accounts') { if (accountId) await loadAccountDetail(accountId); else await loadAccounts(); }
    if (next === 'connections') await loadPlaid();
    if (next === 'reviews') await loadReviews();
  }

  async function openTransaction(transactionId) {
    const rows = await request(`/api/transactions?transactionId=${encodeURIComponent(transactionId)}`, { csrf });
    transactions = rows;
    highlightedTransactionId = transactionId;
    await tick();
    document.getElementById(`transaction-${transactionId}`)?.scrollIntoView({ block: 'center' });
  }

  async function loadTransactionDetail(transactionId) {
    transactionDetail = null;
    transactionDetailError = '';
    try {
      transactionDetail = (await request(`/api/transactions?transactionId=${encodeURIComponent(transactionId)}`, { csrf }))[0] || null;
      if (!transactionDetail) transactionDetailError = 'This transaction is no longer available.';
    } catch (error) {
      transactionDetailError = error.message || 'Could not load this transaction.';
    }
  }

  async function loadShared() {
    sharedData = await request('/api/shared', { csrf });
  }

  async function loadAccounts() {
    accountsError = '';
    try { accountsData = await request('/api/accounts', { csrf }); }
    catch (error) { accountsError = error.message || 'Could not load accounts.'; }
  }

  async function loadCategoryPlan() {
    categoryPlanError = '';
    categoryPlanData = null;
    try { categoryPlanData = await request(`/api/category-plan?month=${encodeURIComponent(categoryPlanMonth)}`, { csrf }); }
    catch (error) { categoryPlanError = error.message || 'Could not load the category plan.'; }
  }

  async function loadAccountDetail(accountId) {
    accountDetail = null;
    accountDetailError = '';
    try {
      const [data, rows] = await Promise.all([
        request('/api/accounts', { csrf }),
        request(`/api/transactions?accountId=${encodeURIComponent(accountId)}&limit=50`, { csrf }),
      ]);
      const account = data.accounts.find((candidate) => candidate.id === accountId);
      if (!account) { accountDetailError = 'This account is no longer available.'; return; }
      accountDetail = { ...account, transactions: rows };
    } catch (error) { accountDetailError = error.message || 'Could not load this account.'; }
  }

  async function loadPlaid() { plaidError = ''; try { plaidData = await request('/api/plaid/connections', { csrf }); } catch (error) { plaidError = error.message; } }
  function reviewActionValue(decision) { return decision?.action === 'merge' || decision?.action === 'attach' ? `${decision.action}:${decision.transactionId || ''}` : decision?.action || ''; }
  function normalizeHomeReview(row) {
    const decision = row.operation?.status === 'pending' ? row.operation.decision : row.proposal;
    const split = decision?.split || { mode: 'none', shares: [] };
    return { ...row, instructionDraft: row.proposal?.instruction || '', reviewDecision: decision ? { ...decision, note: decision.note || '', split: { ...split, shares: Array.isArray(split.shares) ? split.shares.map((share) => ({ ...share })) : [] } } : null, reviewAction: reviewActionValue(decision) || (row.source === 'plaid' && !actualReviewCandidates(row).length ? 'import' : ''), reviewAccountId: decision?.accountId || row.accountId || '', reviewFormOpen: Boolean(row.proposal) };
  }
  function reviewPending(row) { return row.operation?.status === 'pending'; }
  function existingTransactionReview(row) { return row.source === 'legacy_import' || (row.source === 'plaid' && row.status === 'needs_categorization'); }
  function reviewCandidateLabel(candidate) { const details = [candidate.merchant || 'Transaction', candidate.date, candidate.amountCents != null ? money(Math.abs(candidate.amountCents)) : '']; if (candidate.id) details.push(`ID ${String(candidate.id).slice(-8)}`); return details.filter(Boolean).join(' · '); }
  function actualReviewCandidates(row) { return (row.candidates || []).filter((candidate) => !String(candidate.id || '').startsWith('plaid:')); }
  function reviewConfirmLabel(row) { return existingTransactionReview(row) ? 'Apply Changes' : row.source === 'receipt' ? row.reviewAction.startsWith('attach:') ? 'Attach Receipt' : 'Create Expense' : row.reviewAction.startsWith('merge:') ? 'Use Existing Transaction' : 'Import Transaction'; }
  function reviewShortcut(event, action, shift = false) { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && event.shiftKey === shift) { event.preventDefault(); action(); } }
  function startHomeReview(row) { editingInstructionId = row.id; }
  function addHomeReviewShare(row) {
    const split = row.reviewDecision.split;
    row.reviewDecision = { ...row.reviewDecision, split: { ...split, shares: [...split.shares, { person: '', value: split.mode === 'equal' ? undefined : '' }] } };
    homeReviews = [...homeReviews];
  }
  function removeHomeReviewShare(row, index) {
    const split = row.reviewDecision.split;
    row.reviewDecision = { ...row.reviewDecision, split: { ...split, shares: split.shares.filter((_, shareIndex) => shareIndex !== index) } };
    homeReviews = [...homeReviews];
  }
  async function proposeHomeReview(row) {
    const instruction = String(row.instructionDraft || '').trim();
    if (homeReviewBusyId) return;
    if (!instruction) { homeReviewError = 'Describe what should change before requesting a suggestion.'; return; }
    homeReviewBusyId = row.id; homeReviewError = '';
    try {
      const proposed = await request(`/api/reviews/${encodeURIComponent(row.id)}/propose`, { csrf, method: 'POST', body: { instruction } });
      homeReviews = homeReviews.map((current) => current.id === row.id ? normalizeHomeReview(proposed) : current);
    } catch (error) { homeReviewError = error.message; }
    finally { homeReviewBusyId = ''; }
  }
  async function confirmHomeReview(row) {
    if (!row.proposal || !row.reviewDecision || homeReviewBusyId) return;
    let action = '', transactionId = '';
    if (existingTransactionReview(row)) action = 'apply';
    else if (row.source === 'plaid') {
      if (row.reviewAction === 'import') action = 'import';
      else if (row.reviewAction.startsWith('merge:')) { action = 'merge'; transactionId = row.reviewAction.slice(6); }
    } else if (row.source === 'receipt') {
      if (row.reviewAction === 'create') action = 'create';
      else if (row.reviewAction.startsWith('attach:')) { action = 'attach'; transactionId = row.reviewAction.slice(7); }
    }
    if (!action) { homeReviewError = 'Choose what to do with this transaction before confirming.'; return; }
    if (!row.reviewDecision.categoryId) { homeReviewError = 'Choose a category before confirming.'; return; }
    const resolution = { action, categoryId: row.reviewDecision.categoryId, ...(row.reviewDecision.note ? { note: row.reviewDecision.note } : {}), ...(row.reviewDecision.split?.mode && row.reviewDecision.split.mode !== 'none' ? { split: row.reviewDecision.split } : {}), ...(transactionId ? { transactionId } : {}), ...(row.source === 'receipt' && action === 'create' ? { accountId: row.reviewAccountId } : {}) };
    homeReviewBusyId = row.id; homeReviewError = '';
    try {
      await homeReviewPageStability.trackCompletion(async () => {
        await request(`/api/reviews/${encodeURIComponent(row.id)}/confirm`, { csrf, method: 'POST', body: { proposalId: row.proposal.id, resolution } });
        homeReviews = homeReviews.filter((current) => current.id !== row.id);
      });
    } catch (error) {
      homeReviewError = error.message;
      homeReviewBusyId = '';
      return;
    }
    await homeReviewCompleted();
    try { await loadBoot({ refreshView: false }); } catch (error) { homeReviewError = error.message; }
    homeReviewBusyId = '';
  }
  async function loadReviews() { reviewsError = ''; try { reviewsData = await request(`/api/reviews?status=${encodeURIComponent(reviewsStatus)}&query=${encodeURIComponent(reviewQuery)}`, { csrf }); if (reviewsStatus === 'open' && !reviewQuery && reviewsData.length === 0) { const completed = await request('/api/reviews?status=completed', { csrf }); if (completed.some((row) => row.historical)) { reviewsStatus = 'completed'; reviewsData = completed; } } } catch (error) { reviewsError = error.message; } }
  function isImportedReview(row) { return ['plaid', 'legacy_import'].includes(row?.source); }
  function needsAttention(transactionId) { return homeAttentionTransactionIds.includes(transactionId); }
  function matchedReviewTransactionId(row) { return isImportedReview(row) && !['completed', 'needs_categorization'].includes(row.status) ? '' : row?.transactionId || row?.resolution?.transactionId || row?.candidates?.[0]?.id || ''; }
  function handleReviewRowClick(event, row) { if (event.target instanceof Element && event.target.closest('button, input, textarea, .picker')) return; void openReviewDetail(row); }
  async function openReviewDetail(row) {
    const transactionId = matchedReviewTransactionId(row);
    if (reviewDetailId === row.id) { reviewDetailId = ''; reviewDetail = null; reviewDetailError = ''; reviewDraft = { id: '', category: '', note: '' }; return; }
    const suggested = categories.find((category) => category.id === row.suggestion?.categoryId);
    reviewDetailId = row.id; reviewDetail = null; reviewDetailError = ''; reviewDraft = { id: row.id, category: suggested?.name || '', note: row.note || '' };
    if (!transactionId) return;
    reviewDetailLoading = true;
    try { reviewDetail = (await request(`/api/transactions?transactionId=${encodeURIComponent(transactionId)}`, { csrf }))[0] || null; if (!reviewDetail) reviewDetailError = 'The matched transaction is no longer available.'; }
    catch (error) { reviewDetailError = error.message; }
    finally { reviewDetailLoading = false; }
  }
  async function editMatchedReviewTransaction() {
    if (!reviewDetail?.id) return;
    await show('home', { transactionId: reviewDetail.id });
    const row = transactions.find((candidate) => candidate.id === reviewDetail.id);
    if (row) await editTransaction(row);
  }
  function handleReviewDetailEdit(event) {
    if (!(event.target instanceof Element) || !event.target.closest('.review-open-edit')) return;
    event.preventDefault(); event.stopPropagation(); void editMatchedReviewTransaction();
  }
  function openReviewLater(row) { reviewLaterTransaction = row; reviewLaterId = row?.id || ''; reviewLaterNote = ''; }
  function closeReviewLater() { reviewLaterTransaction = null; reviewLaterId = ''; reviewLaterNote = ''; }
  function startReviewLater() { if (reviewDetail) openReviewLater(reviewDetail); }
  async function saveReviewLater() {
    if (!reviewLaterId || reviewLaterBusy) return;
    reviewLaterBusy = true; reviewsError = '';
    try { const transactionId = reviewLaterId; const result = await request('/api/reviews/later', { csrf, method: 'POST', body: { transactionId, note: reviewLaterNote } }); closeReviewLater(); showNotice({ text: result.existing ? 'Already saved for review later.' : 'Saved for review later.', transactionId }); if (view === 'reviews') { reviewsStatus = 'open'; await loadReviews(); } }
    catch (error) { reviewsError = error.message; }
    finally { reviewLaterBusy = false; }
  }
  async function auditHistoricalReviews() { if (reviewAuditing) return; reviewAuditing = true; reviewsError = ''; reviewAuditNotice = ''; try { const result = await request('/api/reviews/audit-history', { csrf, method: 'POST', body: {} }); reviewsStatus = 'completed'; reviewAuditNotice = result.staged ? `${result.staged} verified historical imports added.` : result.existing ? 'Historical imports are already shown.' : 'No verified historical imports found.'; await loadReviews(); } catch (error) { reviewsError = error.message; } finally { reviewAuditing = false; } }
  async function resolveReview(row, action, transactionId = '', fields = {}) {
    const completingHomeRow = view === 'home' && action === 'complete';
    const resolve = async () => {
      await request(`/api/reviews/${encodeURIComponent(row.id)}/resolve`, { csrf, method: 'POST', body: { resolution: { action, ...(transactionId ? { transactionId } : {}), ...fields } } });
      if (completingHomeRow) homeReviews = homeReviews.filter((current) => current.id !== row.id);
    };
    try {
      if (completingHomeRow) await homeReviewPageStability.trackCompletion(resolve);
      else await resolve();
      reviewDetailId = ''; reviewDetail = null;
      if (view === 'reviews') await loadReviews();
      if (completingHomeRow) await homeReviewCompleted();
      await loadBoot({ refreshView: !completingHomeRow });
    } catch (error) { if (completingHomeRow) homeReviewError = error.message; else reviewsError = error.message; }
  }
  async function importReviewedTransaction(row) {
    const category = matchItem(categories, reviewDraft.category);
    if (!category) { reviewsError = 'Choose a category before importing.'; return; }
    await resolveReview(row, 'import', '', { categoryId: category.id, note: reviewDraft.note });
  }
  function toggleReviewSort(key) { reviewSort = { key, direction: reviewSort.key === key && reviewSort.direction === 'asc' ? 'desc' : 'asc' }; }
  function reviewSortIndicator(key) { return reviewSort.key === key ? reviewSort.direction === 'asc' ? '↑' : '↓' : ''; }
  function filteredReviews() { const matches = (value, filter) => String(value || '').toLowerCase().includes(filter.trim().toLowerCase()); const amount = (row) => String(Math.abs(row.amountCents || 0) / 100).includes(reviewFilters.amount.replace(/[^0-9.]/g, '')); return [...reviewsData.filter((row) => matches(row.date, reviewFilters.date) && matches(row.merchant, reviewFilters.merchant) && matches(row.account, reviewFilters.account) && matches(row.institution || row.source, reviewFilters.source) && amount(row))].sort((left, right) => { const a = reviewSort.key === 'amount' ? left.amountCents || 0 : String(left[reviewSort.key] || (reviewSort.key === 'source' ? left.institution || left.source : '')).toLowerCase(); const b = reviewSort.key === 'amount' ? right.amountCents || 0 : String(right[reviewSort.key] || (reviewSort.key === 'source' ? right.institution || right.source : '')).toLowerCase(); const order = a < b ? -1 : a > b ? 1 : 0; return reviewSort.direction === 'asc' ? order : -order; }); }
  async function uploadReviewReceipts(event) { const files = [...(event.currentTarget.files || [])]; if (!files.length || reviewUploading) return; reviewUploading = true; reviewsError = ''; try { for (const file of files) { const body = new FormData(); body.set('receipt', file); const response = await fetch('/api/reviews/receipts', { method: 'POST', headers: { 'x-csrf-token': csrf }, body }); const data = await response.json(); if (!response.ok) throw Error(data.error || 'Receipt upload failed.'); } await loadReviews(); await loadHomeReviews(); } catch (error) { reviewsError = error.message; } finally { reviewUploading = false; event.currentTarget.value = ''; } }
  function isPlaidSyncing(connectionId) { return plaidSyncing.has(connectionId); }
  async function plaidLink(connectionId = '') {
    plaidBusy = true; plaidError = '';
    try {
      const { linkToken } = await request(connectionId ? `/api/plaid/connections/${encodeURIComponent(connectionId)}/reconnect-token` : '/api/plaid/link-token', { csrf, method: 'POST', body: {} });
      if (!window.Plaid) await new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'; script.onload = resolve; script.onerror = () => reject(Error('Could not load Plaid Link.')); document.head.append(script); });
      window.Plaid.create({ token: linkToken, onSuccess: async (publicToken, metadata) => { try { await request('/api/plaid/link-complete', { csrf, method: 'POST', body: { publicToken, metadata, connectionId } }); await loadPlaid(); } catch (error) { plaidError = error.message; } finally { plaidBusy = false; } }, onExit: (error, metadata) => { if (error) plaidError = `${error.error_code || 'PLAID_LINK_ERROR'}: ${error.display_message || error.error_message || 'Plaid could not connect to this institution.'}`; plaidBusy = false; void loadPlaid(); } }).open();
    } catch (error) { plaidError = error.message; plaidBusy = false; }
  }
  async function savePlaidMapping(connection) { try { await request(`/api/plaid/connections/${encodeURIComponent(connection.id)}/mapping`, { csrf, method: 'POST', body: { mappings: connection.accounts.map((account) => ({ plaidAccountId: account.id, actualAccountId: account.actualAccountId })) } }); await loadPlaid(); } catch (error) { plaidError = error.message; } }
  async function syncPlaid(connection) { if (isPlaidSyncing(connection.id)) return; try { plaidSyncing = new Set(plaidSyncing).add(connection.id); await request(`/api/plaid/connections/${encodeURIComponent(connection.id)}/sync`, { csrf, method: 'POST', body: {} }); await loadPlaid(); await loadBoot(); } catch (error) { plaidError = error.message; } finally { const next = new Set(plaidSyncing); next.delete(connection.id); plaidSyncing = next; } }
  async function disconnectPlaid(connection) { if (!confirm(`Disconnect ${connection.institution}?`)) return; try { await request(`/api/plaid/connections/${encodeURIComponent(connection.id)}/disconnect`, { csrf, method: 'POST', body: {} }); await loadPlaid(); } catch (error) { plaidError = error.message; } }

  function balanceLabel(person) { return person.balanceCents >= 0 ? `${person.name} owes you` : `You owe ${person.name}`; }
  function entryLabel(entry) { return entry.direction === 'they_owe_you' ? 'They owe you' : 'You owe them'; }
  function sharedBalancePercent(balanceCents) {
    const highest = Math.max(...(sharedData?.people || []).map((person) => Math.abs(person.balanceCents)), 1);
    return Math.max(4, Math.round((Math.abs(balanceCents) / highest) * 100));
  }
  function splitSummary(row) {
    if (row.sharedDebt) return row.sharedDebt;
    if (row.debt) return row.debt;
    const details = row.splitDetails || [];
    if (!details.length) return null;
    const people = [...new Set(details.map((detail) => detail.person))];
    const accounts = [...new Set(details.map((detail) => detail.account))];
    return { person: people.join(', '), account: accounts.join(', '), amountCents: details.reduce((total, detail) => total + detail.amountCents, 0), direction: 'they_owe_you' };
  }

  function toggleAmounts() {
    hideAmounts = !hideAmounts;
    localStorage.setItem('borton-hide-amounts', hideAmounts ? '1' : '0');
  }

  function queueSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { void searchTransactions(); }, 220);
  }
  async function searchTransactions() {
    const query = search.trim();
    if (!query) { const data = await request('/api/bootstrap', { csrf }); boot = data; transactions = data.transactions; return; }
    transactions = await request(`/api/transactions?query=${encodeURIComponent(query)}&limit=500`, { csrf });
  }
  function canGroupPurchase(row) {
    return row.isExpense && !row.debt && !row.sharedDebt && !row.splitTransactionIds?.length && !row.purchaseGroup;
  }

  function togglePurchaseGroupSelection(row, selected) {
    const hasRow = purchaseGroupSelection.some((member) => member.id === row.id);
    if (selected && !hasRow) {
      if (purchaseGroupSelection.length >= 50) { purchaseGroupError = 'A purchase group can include up to 50 expenses.'; return; }
      purchaseGroupSelection = [...purchaseGroupSelection, row];
    } else if (!selected && hasRow) {
      purchaseGroupSelection = purchaseGroupSelection.filter((member) => member.id !== row.id);
    }
    purchaseGroupError = '';
  }

  function clearPurchaseGroupSelection() {
    purchaseGroupSelection = [];
    purchaseGroupCategoryId = '';
    purchaseGroupComment = '';
    purchaseGroupError = '';
  }

  async function refreshPurchaseGroupTransactions() {
    if (search) { await searchTransactions(); return; }
    const data = await request('/api/bootstrap', { csrf });
    boot = data; transactions = data.transactions; recentUpdatedAt = new Date();
  }

  async function groupSelectedPurchases() {
    const comment = purchaseGroupComment.trim();
    if (purchaseGroupSelection.length < 2 || !purchaseGroupCategoryId || !comment || comment.length > 1000) {
      purchaseGroupError = 'Choose a category and enter a comment for at least two expenses.';
      return;
    }
    purchaseGroupBusy = true; purchaseGroupError = '';
    try {
      await request('/api/purchase-groups', {
        csrf, method: 'POST',
        body: {
          members: purchaseGroupSelection.map(({ id, accountId, date }) => ({ id, accountId, date })),
          categoryId: purchaseGroupCategoryId,
          comment,
        },
      });
      clearPurchaseGroupSelection();
      summaryCache.clear();
      try { await refreshPurchaseGroupTransactions(); }
      catch (error) { purchaseGroupError = `Group created, but the transaction list could not refresh. Refresh the page. ${error.message}`; }
    } catch (error) { purchaseGroupError = error.message; }
    finally { purchaseGroupBusy = false; }
  }

  async function ungroupPurchaseGroup(row) {
    const group = row?.purchaseGroup;
    if (!group || purchaseGroupActionId || !window.confirm('Remove this group and its shared comment? Actual transactions, categories, and Notes will stay unchanged.')) return;
    purchaseGroupActionId = group.id; purchaseGroupError = '';
    try {
      await request('/api/purchase-groups/remove', { csrf, method: 'POST', body: { id: group.id } });
      summaryCache.clear();
      try { await refreshPurchaseGroupTransactions(); }
      catch (error) { purchaseGroupError = `Group removed, but the transaction list could not refresh. Refresh the page. ${error.message}`; }
    } catch (error) { purchaseGroupError = error.message; }
    finally { purchaseGroupActionId = ''; }
  }


  function toggleSort(key) {
    tableSort = { key, direction: tableSort.key === key && tableSort.direction === 'asc' ? 'desc' : 'asc' };
  }

  function sortIndicator(key) { return tableSort.key === key ? tableSort.direction === 'asc' ? '↑' : '↓' : ''; }

  function filteredRows(rows) {
    return [...rows].sort((left, right) => {
      const values = tableSort.key === 'amount' ? [left.amountCents || 0, right.amountCents || 0] : [String(left[tableSort.key] || '').toLowerCase(), String(right[tableSort.key] || '').toLowerCase()];
      const order = values[0] < values[1] ? -1 : values[0] > values[1] ? 1 : 0;
      return tableSort.direction === 'asc' ? order : -order;
    });
  }

  async function editTransaction(row, field = 'merchant', source = 'home') {
    editingId = row.id;
    editSource = source;
    editError = '';
    edit = { id: row.id, date: row.date, merchant: row.merchant, amount: (row.amountCents / 100).toFixed(2), account: itemName(accounts, row.accountId), category: itemName(categories, row.categoryId), note: row.note || '', splitTransactionIds: row.splitTransactionIds || [], hasSharedDebt: Boolean(row.debt || row.sharedDebt || row.splitDetails?.length) };
    await tick();
    document.getElementById(`edit-${row.id}-${field}`)?.focus();
  }

  function splitOwner() {
    return matchItem(accounts, edit?.account)?.owner || '';
  }

  function startSplit() {
    const owner = splitOwner();
    splittingId = edit.id;
    splitMode = 'equal';
    splitPerson = owner;
    splitShares = [{ person: owner, value: '' }];
    splitItems = [];
    editError = '';
  }

  function cancelSplit() {
    splittingId = null;
    splitPerson = '';
    splitMode = 'equal';
    splitShares = [{ person: '', value: '' }];
    splitItems = [];
  }

  function addSplitPerson() {
    splitShares = [...splitShares, { person: '', value: '' }];
  }

  function removeSplitPerson(index) {
    splitShares = splitShares.filter((_, current) => current !== index);
  }

  function addSplitItem() { splitItems = [...splitItems, { label: '', amount: '', shares: [{ person: '', amount: '' }] }]; }
  function removeSplitItem(index) { splitItems = splitItems.filter((_, current) => current !== index); }
  function addSplitItemShare(index) { splitItems[index].shares = [...splitItems[index].shares, { person: '', amount: '' }]; splitItems = [...splitItems]; }
  function removeSplitItemShare(itemIndex, shareIndex) { splitItems[itemIndex].shares = splitItems[itemIndex].shares.filter((_, current) => current !== shareIndex); splitItems = [...splitItems]; }
  function itemSplitPayload() {
    return splitItems.map((item) => ({
      label: item.label.trim(), amountCents: Math.round(Number(item.amount) * 100),
      shares: item.shares.map((share) => ({ person: share.person.trim(), amountCents: Math.round(Number(share.amount) * 100) })),
    }));
  }

  function splitPreview() {
    const totalCents = Math.round(Number(edit?.amount) * 100);
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return null;
    const owner = splitOwner();
    const people = splitShares.filter((share) => share.person.trim());
    if (splitMode === 'equal') {
      if (owner) return { sharedCents: Math.round(totalCents / 2), ownCents: totalCents - Math.round(totalCents / 2), yourCents: Math.round(totalCents / 2) };
      if (!people.length) return null;
      const each = Math.round(totalCents / (people.length + 1));
      return { sharedCents: each * people.length, ownCents: totalCents - each * people.length, yourCents: totalCents - each * people.length };
    }
    const sharedCents = people.reduce((total, share) => {
      const value = Number(share.value);
      return total + (Number.isFinite(value) && value > 0 ? splitMode === 'amount' ? Math.round(value * 100) : Math.round(totalCents * value / 100) : 0);
    }, 0);
    return { sharedCents, ownCents: totalCents - sharedCents, yourCents: owner ? sharedCents : totalCents - sharedCents };
  }

  function splitDirection() {
    const owner = splitOwner();
    if (owner) return `You owe ${owner}`;
    const people = splitShares.map((share) => share.person.trim()).filter(Boolean);
    return people.length ? `${people.join(', ')} ${people.length === 1 ? 'owes' : 'owe'} you` : 'They owe you';
  }

  function cancelEdit({ keepSplit = false } = {}) {
    editingId = null;
    edit = null;
    editError = '';
    editSource = '';
    if (!keepSplit) cancelSplit();
  }

  async function refreshSummaryAfterEdit() {
    const data = await request(`/api/summary?period=${summaryPeriod}&force=true`, { csrf });
    summaryData = data;
    summaryCache.set(summaryPeriod, data);
    summaryUpdatedAt = new Date();
    await updateSummaryDetail(true);
  }

  function handleEditShortcut(event) {
    if (!editingId || !edit || savingEdit) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
      return;
    }
    if (event.key !== 'Enter' || event.isComposing || event.target?.closest?.('button')) return;
    event.preventDefault();
    void confirmEdit();
  }

  async function refreshTransactionsAfterEdit(source) {
    if (source === 'summary') await refreshSummaryAfterEdit();
    else if (search) await searchTransactions();
    else {
      const data = await request('/api/bootstrap', { csrf });
      boot = data; transactions = data.transactions; recentUpdatedAt = new Date();
    }
  }

  function showNotice(notice, duration = 5000) {
    editNotice = notice;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { editNotice = null; }, duration);
  }

  function showSavedNotice(saved) {
    const date = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${saved.date}T12:00:00`));
    showNotice({ text: `Saved ${saved.merchant} · ${money(saved.amountCents)} · ${saved.category} · ${date}`, transactionId: saved.id });
  }

  function viewSavedTransaction() {
    if (!editNotice?.transactionId) return;
    show('transaction', { transactionId: editNotice.transactionId });
    editNotice = null;
  }

  async function saveEdit({ refresh = true, notice = true, keepSplit = false } = {}) {
    if (!edit || savingEdit) return null;
    const accountId = matchItem(accounts, edit.account)?.id;
    const categoryId = matchItem(categories, edit.category)?.id;
    const amountCents = Math.round(Number(edit.amount) * 100);
    if (!accountId || !categoryId || !edit.merchant.trim() || !Number.isSafeInteger(amountCents) || amountCents <= 0) { editError = 'Complete the highlighted fields with an account and category from the suggestions.'; return null; }
    savingEdit = true;
    try {
      const savedMerchant = edit.merchant.trim();
      await request('/api/transactions/edit', { csrf, method: 'POST', body: { id: edit.id, merchant: savedMerchant, amountCents, date: edit.date, accountId, categoryId, note: edit.note, splitTransactionIds: edit.splitTransactionIds } });
      await request('/api/reviews/categorization/resolve', { csrf, method: 'POST', body: { transactionId: edit.id } });
      const saved = { id: edit.id, date: edit.date, accountId, source: editSource, merchant: savedMerchant, category: edit.category, amountCents };
      summaryCache.clear();
      if (!keepSplit) cancelEdit();
      if (refresh) await refreshTransactionsAfterEdit(saved.source);
      if (notice) showSavedNotice(saved);
      return saved;
    } catch (error) { editError = error.message; }
    finally { savingEdit = false; }
  }

  async function confirmEdit() {
    if (splittingId === edit?.id) return saveSplit();
    return saveEdit();
  }

  async function saveSplit() {
    const owner = splitOwner();
    const items = splitItems.length ? itemSplitPayload() : null;
    if (items && owner) { editError = 'Itemized splits are available for expenses paid from your own account.'; return; }
    if (items && items.some((item) => !item.label || !Number.isSafeInteger(item.amountCents) || item.amountCents <= 0 || item.shares.some((share) => !share.person || !Number.isSafeInteger(share.amountCents) || share.amountCents <= 0))) { editError = 'Enter a name, amount, and person share for every item.'; return; }
    const shares = owner ? [{ person: owner, value: splitShares[0]?.value || '' }] : splitShares.map((share) => ({ person: share.person.trim(), value: share.value }));
    if (!items && !owner && shares.some((share) => !share.person)) { editError = 'Enter a person for every share.'; return; }
    const preview = splitPreview();
    if (!items && (!preview || preview.yourCents <= 0 || (!owner && preview.ownCents <= 0))) { editError = owner ? 'Enter your share.' : 'Leave an amount for your share.'; return; }
    const saved = await saveEdit({ refresh: false, notice: false, keepSplit: true });
    if (!saved) return;
    try {
      const result = await request('/api/transactions/split', { csrf, method: 'POST', body: { id: saved.id, date: saved.date, accountId: saved.accountId, ...(items ? { items } : { mode: splitMode, shares }) } });
      summaryCache.clear();
      await refreshTransactionsAfterEdit(saved.source);
      const names = (result.shares || [{ person: result.person }]).map((share) => share.person).filter(Boolean).join(', ') || 'your contact';
      cancelEdit();
      showNotice({ text: result.direction === 'you_owe_them' ? `Split saved · ${saved.merchant} · You owe ${names}.` : `Split saved · ${saved.merchant} · ${names} owe you.`, transactionId: result.transactionId || null }, 5000);
    } catch (error) {
      editError = error.message;
    }
  }

  function hydrate(rows) {
    return rows.map((row) => ({ ...row, amount: (row.amountCents / 100).toFixed(2), account: itemName(accounts, row.accountId), category: itemName(categories, row.categoryId) }));
  }

  function rowsForSave(rows) {
    return rows.map((row) => ({ ...row, amountCents: Math.round(Number(row.amount) * 100), accountId: matchItem(accounts, row.account)?.id || '', categoryId: matchItem(categories, row.category)?.id || '' }));
  }

  async function submitRows(rows) {
    const checked = await request('/api/batches/validate', { csrf, method: 'POST', body: { rows: rowsForSave(rows) } });
    if (checked.rows.some((row) => row.status !== 'ready')) { batch = hydrate(checked.rows); show('add'); return false; }
    const result = await request('/api/batches/submit', { csrf, method: 'POST', body: { requestId: crypto.randomUUID(), rows: checked.rows } });
    if (result.status !== 'complete') throw Error(result.error || result.status);
    const receiptRow = rows.length === 1 ? rows[0] : null;
    summaryCache.clear(); batch = []; quick = { merchant: '', amount: '', date: today(), account: '', category: '', note: '' };
    await loadBoot({ refreshView: false });
    if (receiptRow?.receiptItems?.length) await startReceiptItemSplit(receiptRow, result);
    else await show('home');
    return true;
  }

  async function startReceiptItemSplit(row, result) {
    const saved = result.rows?.find((candidate) => candidate.clientId === row.clientId);
    const transaction = saved?.transactionId && boot?.transactions?.find((candidate) => candidate.id === saved.transactionId);
    if (!transaction) { await show('home'); return; }
    await show('home');
    await editTransaction(transaction);
    startSplit();
    splitItems = row.receiptItems.map((item) => ({
      label: item.label,
      amount: (item.amountCents / 100).toFixed(2),
      shares: [{ person: '', amount: '' }],
    }));
  }

  async function addQuickExpense() {
    quickError = '';
    if (!matchItem(accounts, quick.account) || !matchItem(categories, quick.category)) { quickError = 'Choose an account and category from the suggestions.'; return; }
    try { await submitRows([{ ...quick, clientId: crypto.randomUUID(), duplicateAcknowledged: false }]); } catch (error) { quickError = error.message; }
  }

  async function saveBatch() {
    try { await submitRows(batch); } catch (error) { quickError = error.message; }
  }

  async function watchReceipt(jobId) {
    for (;;) {
      const job = await request(`/api/ai/jobs/${jobId}`);
      if (job.status === 'complete') {
        batch = hydrate(job.result.rows);
        showNotice({ text: 'Receipt is ready to review.' }, 5000);
        await show('add');
        return;
      }
      if (job.status === 'failed') {
        showNotice({ text: 'Receipt scan could not finish. Upload it again to retry.' }, 7000);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }

  async function processReceipt(image) {
    if (!image || receiptLoading) return;
    receiptLoading = true;
    quickError = '';
    try {
      const form = new FormData(); form.append('image', image);
      const queued = await request('/api/extract', { csrf, method: 'POST', form });
      if (image === pendingReceipt) clearPendingReceipt();
      chatOpen = false;
      showNotice({ text: 'Receipt queued for scanning.' }, 5000);
      void watchReceipt(queued.id);
    } catch (error) { quickError = error.message; }
    finally { receiptLoading = false; }
  }

  async function extractReceipt(event) { await processReceipt(event.currentTarget.elements.image.files[0]); }

  function clearPendingReceipt() {
    if (receiptRetryTimer) clearTimeout(receiptRetryTimer);
    if (pendingReceiptPreview.startsWith('blob:')) URL.revokeObjectURL(pendingReceiptPreview);
    receiptRetryTimer = null;
    receiptRetryAt = null;
    receiptRetries = 0;
    receiptPreviewOpen = false;
    pendingReceipt = null;
    pendingReceiptPreview = '';
  }

  function stageReceipt(image) {
    if (!image) return;
    clearPendingReceipt();
    quickError = '';
    pendingReceipt = image;
    const reader = new FileReader();
    reader.onload = () => { if (pendingReceipt === image) pendingReceiptPreview = String(reader.result || ''); };
    reader.readAsDataURL(image);
  }

  async function extractChatReceipt(event) {
    stageReceipt(event.currentTarget.files?.[0]);
    event.currentTarget.value = '';
  }

  async function clipboardImage(clipboardData) {
    const isImage = (file) => file && (!file.type || file.type.startsWith('image/'));
    const pastedFile = [...(clipboardData?.files || [])].find(isImage)
      || [...(clipboardData?.items || [])].filter((item) => item.kind === 'file').map((item) => item.getAsFile()).find(isImage);
    if (pastedFile) return pastedFile;
    try {
      for (const item of await navigator.clipboard?.read?.() || []) {
        const type = item.types.find((entry) => entry.startsWith('image/'));
        if (type) return new File([await item.getType(type)], 'pasted-receipt', { type });
      }
    } catch { /* Clipboard permissions vary by browser; the paste event remains the primary path. */ }
    return null;
  }

  async function pasteChatReceipt(event) {
    if (!chatOpen) return;
    const image = await clipboardImage(event.clipboardData);
    if (!image) return;
    event.preventDefault();
    event.stopPropagation();
    stageReceipt(image);
  }

  async function loadSummary(force = false) {
    summaryDetail = null;
    summaryDetailFilters = null;
    hoveredMonth = null;
    let data = summaryCache.get(summaryPeriod);
    if (!data || force) { data = await request(`/api/summary?period=${summaryPeriod}${force ? '&force=true' : ''}`, { csrf }); summaryCache.set(summaryPeriod, data); }
    summaryData = data; summaryUpdatedAt = new Date();
  }

  async function openDetail(filters) {
    summaryDetailFilters = { ...filters };
    detailAccount = itemName(accounts, filters.accountId); detailCategory = itemName(categories, filters.categoryId);
    const data = await request(`/api/transactions?paged=true&limit=100&${new URLSearchParams(summaryDetailFilters)}`, { csrf });
    summaryDetail = data.rows;
  }

  async function updateSummaryDetail(force = false) {
    if (!summaryDetailFilters) return;
    const version = ++detailLoadVersion;
    const query = new URLSearchParams({ ...summaryDetailFilters, ...(force ? { force: 'true' } : {}) });
    const data = await request(`/api/transactions?paged=true&limit=100&${query}`, { csrf });
    if (version === detailLoadVersion) summaryDetail = data.rows;
  }

  function chatContext() {
    const rows = view === 'home' ? transactions : view === 'summary' && summaryDetail ? summaryDetail : [];
    const dates = rows.map((row) => row.date).filter(Boolean).sort();
    return {
      page: view === 'summary' && summaryDetail ? 'Summary transaction detail' : view === 'home' ? 'Home recent expenses' : view,
      filters: view === 'summary' && summaryDetail ? summaryDetailFilters : view === 'home' && search ? { search } : {},
      visibleTransactionIds: rows.map((row) => row.id),
      ...(dates.length ? { transactionRange: { start: dates[0], end: dates.at(-1) } } : {}),
    };
  }

  async function loadAssistantJobs() {
    if (!csrf) return;
    assistantJobs = await request('/api/assistant/messages', { csrf });
  }

  async function openChat(tab = 'chat') {
    chatTab = tab;
    chatOpen = true;
    try { await loadAssistantJobs(); } catch { /* The drawer can still accept a message after a transient status read failure. */ }
  }

  async function addExpenseInChat() {
    await openChat('chat');
    await tick();
    document.getElementById('chat-message')?.focus();
  }

  function queueLabel(job) {
    if (job.status === 'processing') return 'Borton is working…';
    if (job.status === 'queued') return 'Queued';
    if (job.status === 'retry') return `Retrying ${new Date(job.nextAt).toLocaleTimeString()}`;
    if (job.status === 'failed') return job.lastError || 'Could not deliver';
    return '';
  }

  async function submitChat() {
    if (pendingReceipt) { await processReceipt(pendingReceipt); return; }
    await sendChat();
  }

  async function sendChat() {
    const text = chatText.trim(); if (!text) return;
    try {
      await request('/api/assistant/message', { csrf, method: 'POST', body: { text, context: chatContext() } });
      chatText = '';
      await loadAssistantJobs();
    } catch (error) { quickError = error.message; }
  }
</script>

<svelte:window on:keydown|capture={handleEditShortcut} on:paste={pasteChatReceipt} on:click|capture={handleReviewDetailEdit} />

{#if !signedIn}
  <main class="login-shell">
    <section class="card login"><h1>Borton</h1><form on:submit|preventDefault={signIn}><input bind:value={loginPassword} type="password" placeholder="Password" required><button>Sign in</button>{#if loginError}<output class="error">{loginError}</output>{/if}</form></section>
  </main>
{:else}
  <main class="app-shell">
    <aside class="workspace-nav"><h1>Borton</h1><small>Synced {new Date(boot.syncedAt).toLocaleTimeString()}</small><nav aria-label="Main navigation"><span class="nav-heading">View</span><a href={pathForRoute('home')} class:active={view === 'home'} aria-current={view === 'home' ? 'page' : undefined} on:click={(event) => navigate(event, 'home')}>Home</a><a href={pathForRoute('summary')} class:active={view === 'summary'} aria-current={view === 'summary' ? 'page' : undefined} on:click={(event) => navigate(event, 'summary')}>Summary</a><a href={pathForRoute('accounts')} class:active={view === 'accounts'} aria-current={view === 'accounts' ? 'page' : undefined} on:click={(event) => navigate(event, 'accounts')}>Accounts</a><a href={pathForRoute('shared')} class:active={view === 'shared'} aria-current={view === 'shared' ? 'page' : undefined} on:click={(event) => navigate(event, 'shared')}>Shared</a><a href={pathForRoute('reviews')} class:active={view === 'reviews'} aria-current={view === 'reviews' ? 'page' : undefined} on:click={(event) => navigate(event, 'reviews')}>Reviews</a><a href={pathForRoute('connections')} class:active={view === 'connections'} aria-current={view === 'connections' ? 'page' : undefined} on:click={(event) => navigate(event, 'connections')}>Connections</a><span class="nav-heading">Actions</span><button class="nav-action" class:active={view === 'add'} on:click={addExpenseInChat}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Add expense</span></button><button class="nav-action" class:active={view === 'check'} on:click={() => show('check')}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg><span>Check an expense</span></button></nav><footer class="sidebar-account"><span class="sidebar-avatar" aria-hidden="true">R</span><div><strong>Richard</strong><small>Signed In · v{appVersion}</small></div><button class="sidebar-logout" on:click={logout}>Log Out</button></footer></aside>
    <section class="main"><header><nav class="mobile-nav" aria-label="Main navigation"><a href={pathForRoute('home')} class:active={view === 'home'} aria-current={view === 'home' ? 'page' : undefined} on:click={(event) => navigate(event, 'home')}>Home</a><a href={pathForRoute('summary')} class:active={view === 'summary'} aria-current={view === 'summary' ? 'page' : undefined} on:click={(event) => navigate(event, 'summary')}>Summary</a><a href={pathForRoute('accounts')} class:active={view === 'accounts'} aria-current={view === 'accounts' ? 'page' : undefined} on:click={(event) => navigate(event, 'accounts')}>Accounts</a><a href={pathForRoute('shared')} class:active={view === 'shared'} aria-current={view === 'shared' ? 'page' : undefined} on:click={(event) => navigate(event, 'shared')}>Shared</a><a href={pathForRoute('reviews')} class:active={view === 'reviews'} aria-current={view === 'reviews' ? 'page' : undefined} on:click={(event) => navigate(event, 'reviews')}>Reviews</a><a href={pathForRoute('connections')} class:active={view === 'connections'} aria-current={view === 'connections' ? 'page' : undefined} on:click={(event) => navigate(event, 'connections')}>Connections</a></nav><div class="header-actions"><button class="logout-button" on:click={logout}>Log out</button><button class="queue-trigger" on:click={() => openChat('queue')} aria-label="Open message activity" title="Message activity"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h9"/></svg></button><button class="chat-trigger" on:click={() => openChat('chat')} aria-label="Open chat" title="Chat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.2-.6L4 20l1.5-4.1A7.2 7.2 0 0 1 4 11.5 7.5 7.5 0 0 1 12 4a7.5 7.5 0 0 1 8 7.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg></button></div></header>

      <div class="category-plan-link"><a href={pathForRoute('categories')} class:active={view === 'categories'} aria-current={view === 'categories' ? 'page' : undefined} on:click={(event) => navigate(event, 'categories')}>Category plan</a></div>
      {#if view === 'home'}
        {#if homeReviewError}<output class="error">{homeReviewError}</output>{/if}
        {#if homeReviewTotal}
          <section class="card attention-list" aria-labelledby="needs-attention-title">
            <header><div><h2 id="needs-attention-title">Needs attention</h2></div><nav class="attention-pagination" aria-label="Review queue"><span aria-live="polite">{#if homeReviewsLoading}Loading…{:else}{homeReviews.length} of {homeReviewTotal}{/if}</span></nav></header>
            {#each homeReviews as row (row.id)}
              <article class="attention-row">
                <div class="attention-review-summary"><strong>{row.merchant || (row.source === 'receipt' ? 'Receipt uploaded' : 'Transaction')}</strong>{#if existingTransactionReview(row)}<small>Categorize this imported transaction</small>{/if}</div>
                <span class="attention-account">{itemName(accounts, row.accountId) || row.account || 'Account pending'}</span>
                {#if row.amountCents != null}<span class="attention-amount">{money(Math.abs(row.amountCents))}</span>{/if}
                {#if row.source === 'manual'}
                  <div class="attention-actions"><button class="secondary" on:click={() => resolveReview(row, 'complete')}>Mark Done</button></div>
                {:else}
                  <div class="attention-row-action" class:attention-review-entry={row.proposal || editingInstructionId === row.id}>
                    {#if row.proposal}
                      <section class="attention-instruction-update">
                        <form class="attention-instruction-form" on:submit|preventDefault={() => proposeHomeReview(row)}>
                          <label>Instructions<textarea bind:value={row.instructionDraft} on:keydown={(event) => reviewShortcut(event, () => proposeHomeReview(row), true)} rows="3" maxlength="1000" placeholder="Describe the category, note, or split you want" required disabled={reviewPending(row) || homeReviewBusyId === row.id}></textarea></label>
                          <button class="secondary" type="submit" disabled={reviewPending(row) || homeReviewBusyId === row.id}>{homeReviewBusyId === row.id ? 'Suggesting…' : 'Refresh Suggestion'}</button>
                        </form>
                      </section>
                    {:else if editingInstructionId === row.id}
                      <form class="attention-instruction-form" on:submit|preventDefault={() => proposeHomeReview(row)}>
                        <label>Instructions<textarea bind:value={row.instructionDraft} on:keydown={(event) => reviewShortcut(event, () => proposeHomeReview(row))} rows="3" maxlength="1000" placeholder="Describe the category, note, or split you want" required disabled={reviewPending(row) || homeReviewBusyId === row.id}></textarea></label>
                        <div><button class="secondary" type="button" on:click={() => editingInstructionId = ''}>Cancel</button><button type="submit" disabled={reviewPending(row) || homeReviewBusyId === row.id}>{homeReviewBusyId === row.id ? 'Suggesting…' : 'Suggest Changes'}</button></div>
                      </form>
                    {:else}
                      <button class="secondary attention-start-review" type="button" on:click={() => startHomeReview(row)}>Review</button>
                    {/if}
                    {#if row.proposal}
                      <section class="attention-review">
                        <h3>Suggested Details</h3>
                        <form class="attention-review-form" on:submit|preventDefault={() => confirmHomeReview(row)}>
                          <div class="attention-review-fields">
                            <label><span class="review-field-label">Category{#if row.proposal?.categoryId === row.reviewDecision.categoryId}<span class="ai-suggestion">Suggested</span>{/if}</span><select class:ai-suggested={row.proposal?.categoryId === row.reviewDecision.categoryId} bind:value={row.reviewDecision.categoryId} required disabled={reviewPending(row) || homeReviewBusyId === row.id}><option value="">Choose a category</option>{#each categories as category (category.id)}<option value={category.id}>{category.name}</option>{/each}</select></label>
                            <label>Split<select bind:value={row.reviewDecision.split.mode} disabled={reviewPending(row) || homeReviewBusyId === row.id}><option value="none">No Split</option><option value="equal">Equal</option><option value="amount">By Amount</option><option value="percent">By Percent</option></select></label>
                          </div>
                          <label>Note<textarea bind:value={row.reviewDecision.note} on:keydown={(event) => reviewShortcut(event, () => confirmHomeReview(row))} rows="2" maxlength="1000" placeholder="Optional note for the transaction" disabled={reviewPending(row) || homeReviewBusyId === row.id}></textarea></label>
                          {#if (row.source === 'plaid' && actualReviewCandidates(row).length) || row.source === 'receipt'}
                            <label>Transaction<select bind:value={row.reviewAction} required disabled={reviewPending(row) || homeReviewBusyId === row.id}><option value="">Choose an action</option>{#if row.source === 'plaid'}<option value="import">Import Separately</option>{#each actualReviewCandidates(row) as candidate (candidate.id)}<option value={`merge:${candidate.id}`}>Use Existing: {reviewCandidateLabel(candidate)}</option>{/each}{:else}<option value="create">Create a New Expense</option>{#each actualReviewCandidates(row) as candidate (candidate.id)}<option value={`attach:${candidate.id}`}>Attach Receipt: {reviewCandidateLabel(candidate)}</option>{/each}{/if}</select></label>
                          {/if}
                          {#if row.source === 'receipt'}
                            <label>Paid From<select bind:value={row.reviewAccountId} required={row.reviewAction === 'create'} disabled={reviewPending(row) || homeReviewBusyId === row.id}><option value="">Choose an account</option>{#each accounts as account (account.id)}<option value={account.id}>{account.name}</option>{/each}</select></label>
                          {/if}
                          {#if row.reviewDecision.split.mode !== 'none'}
                            <div class="attention-review-shares">
                              {#each row.reviewDecision.split.shares as share, index (index)}
                                <div class="attention-review-share">
                                  <label>Person {index + 1}<input bind:value={share.person} required maxlength="80" disabled={reviewPending(row) || homeReviewBusyId === row.id}></label>
                                  {#if row.reviewDecision.split.mode !== 'equal'}<label>{row.reviewDecision.split.mode === 'percent' ? 'Share Percent' : 'Share Amount'}<input type="number" bind:value={share.value} min="0.01" step="0.01" required disabled={reviewPending(row) || homeReviewBusyId === row.id}></label>{/if}
                                  <button class="secondary" type="button" on:click={() => removeHomeReviewShare(row, index)} aria-label={`Remove ${share.person || 'person'} split`} disabled={row.reviewDecision.split.shares.length <= 1 || reviewPending(row) || homeReviewBusyId === row.id}>Remove</button>
                                </div>
                              {/each}
                              <button class="secondary" type="button" on:click={() => addHomeReviewShare(row)} disabled={reviewPending(row) || homeReviewBusyId === row.id}>Add Person</button>
                            </div>
                          {/if}
                          {#if row.operation?.lastError}<output class="error">Retry will use the saved decision. Last error: {row.operation.lastError}</output>{/if}
                          <div class="attention-review-actions">
                            <button class="review-confirm" type="submit" disabled={homeReviewBusyId === row.id}>{homeReviewBusyId === row.id ? 'Saving…' : reviewPending(row) ? 'Retry Confirmation' : reviewConfirmLabel(row)}</button>
                          </div>
                        </form>
                      </section>
                    {/if}
                  </div>
                {/if}
              </article>
            {/each}
            {#if homeReviews.length < homeReviewTotal}
              <footer class="attention-feed-footer"><button class="secondary" disabled={homeReviewsLoading} on:click={loadMoreHomeReviews}>{homeReviewsLoading ? 'Loading…' : 'Load more'}</button></footer>
            {/if}
          </section>
        {/if}
        <section class="card"><div class="toolbar page-toolbar"><h2>Recent expenses</h2><div class="toolbar-actions"><button class="icon-button" class:pressed={hideAmounts} on:click={toggleAmounts} aria-label={hideAmounts ? 'Show amounts' : 'Hide amounts'} title={hideAmounts ? 'Show amounts' : 'Hide amounts'}>{@html hideAmounts ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.8 10.8 0 0 1 12 4c5.2 0 8.8 5.1 9.8 8-0.4 1.1-1.2 2.6-2.5 4M6.2 6.2C4.2 7.8 2.8 10.2 2.2 12c1 2.9 4.6 8 9.8 8 1.3 0 2.5-.3 3.6-.8"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.2 12C3.2 9.1 6.8 4 12 4s8.8 5.1 9.8 8c-1 2.9-4.6 8-9.8 8S3.2 14.9 2.2 12Z"/><circle cx="12" cy="12" r="3"/></svg>' }</button><button class="icon-button" on:click={loadBoot} aria-label="Refresh recent expenses" title={`Updated ${new Date(boot.syncedAt).toLocaleString()}`}>↻</button>{#if recentUpdatedAt}<small class="updated">Updated {recentUpdatedAt.toLocaleString()}</small>{/if}</div></div>
          <section class="quick-add"><form on:submit|preventDefault={addQuickExpense}><div class="quick-add-heading"><h3>Quick add</h3><button>Add expense</button></div><div class="quick-fields"><label>Merchant<input bind:value={quick.merchant} placeholder="Merchant" required></label><label>Amount<input bind:value={quick.amount} placeholder="Amount" inputmode="decimal" required></label><label>Date<input bind:value={quick.date} type="date" required></label><Picker label="Paid from" items={accounts} bind:value={quick.account} placeholder="Search accounts" required /><Picker label="Category" items={categories} bind:value={quick.category} placeholder="Search categories" required /></div><label class="quick-note notes-field">Notes<textarea bind:value={quick.note} rows="2" placeholder="What was this for?"></textarea><DictationButton bind:value={quick.note} {csrf} /></label>{#if quickError}<output class="error">{quickError}</output>{/if}</form></section>
          <div class="toolbar search-bar"><input bind:value={search} on:input={queueSearch} placeholder="Search transactions or use account:, category:, after:, before:, amount:" aria-label="Search transactions">{#if search}<button class="secondary" on:click={() => { search = ''; void searchTransactions(); }}>Clear</button>{/if}<output class="muted">{transactions.length} results</output></div>
          {#if purchaseGroupSelection.length}
            <form class="purchase-group-form" aria-labelledby="purchase-group-title" on:submit|preventDefault={groupSelectedPurchases}>
              <h3 id="purchase-group-title">Group Selected Expenses ({purchaseGroupSelection.length})</h3>
              <ul class="purchase-group-members">
                {#each purchaseGroupSelection as member (member.id)}
                  <li>
                    <span>{member.merchant} · {member.date} · {money(member.amountCents)}</span>
                    <small>Current category: {itemName(categories, member.categoryId) || 'Uncategorized'}</small>
                  </li>
                {/each}
              </ul>
              <div class="purchase-group-fields">
                <label>New Shared Category
                  <select bind:value={purchaseGroupCategoryId} required>
                    <option value="">Choose a category</option>
                    {#each categories as category (category.id)}<option value={category.id}>{category.name}</option>{/each}
                  </select>
                </label>
                <label>Shared Comment
                  <textarea bind:value={purchaseGroupComment} rows="2" maxlength="1000" required></textarea>
                </label>
              </div>
              <p class="muted">{purchaseGroupSelection.length < 2 ? 'Select at least one more expense.' : 'Each selected transaction’s category will change to the shared category.'}</p>
              <div class="purchase-group-actions">
                <button type="submit" disabled={purchaseGroupBusy || purchaseGroupSelection.length < 2}>{purchaseGroupBusy ? 'Grouping…' : 'Group & Apply Category'}</button>
                <button type="button" class="secondary" on:click={clearPurchaseGroupSelection} disabled={purchaseGroupBusy}>Cancel</button>
              </div>
            </form>
          {/if}
          {#if purchaseGroupError}<output class="error purchase-group-error" role="alert">{purchaseGroupError}</output>{/if}
          <table class="transactions">
            <thead>
              <tr>
                <th><button class="column-sort" on:click={() => toggleSort('date')}>Date {sortIndicator('date')}</button></th>
                <th><button class="column-sort" on:click={() => toggleSort('merchant')}>Merchant {sortIndicator('merchant')}</button></th>
                <th><button class="column-sort" on:click={() => toggleSort('account')}>Account {sortIndicator('account')}</button></th>
                <th><button class="column-sort" on:click={() => toggleSort('category')}>Category {sortIndicator('category')}</button></th>
                <th>Notes</th>
                <th class="amount"><button class="column-sort" on:click={() => toggleSort('amount')}>Amount {sortIndicator('amount')}</button></th>
                <th class="row-actions"><span class="sr-only">Save or cancel</span></th>
              </tr>
            </thead>
            <tbody>
              {#each filteredRows(transactions) as row}
                <tr id={`transaction-${row.id}`} class:editing={editingId === row.id} class:highlighted={highlightedTransactionId === row.id}>
                  {#if editingId === row.id}
                    <td><input id={`edit-${row.id}-date`} bind:value={edit.date} type="date" aria-label="Date"></td>
                    <td><input id={`edit-${row.id}-merchant`} bind:value={edit.merchant} aria-label="Merchant"></td>
                    <td><Picker label="" inputId={`edit-${row.id}-account`} items={accounts} bind:value={edit.account} placeholder="Account" /></td>
                    <td><Picker label="" inputId={`edit-${row.id}-category`} items={categories} bind:value={edit.category} placeholder="Category" /></td>
                    <td><textarea id={`edit-${row.id}-note`} bind:value={edit.note} rows="2" aria-label="Notes"></textarea></td>
                    <td class="amount"><input id={`edit-${row.id}-amount`} bind:value={edit.amount} inputmode="decimal" aria-label="Amount"></td>
                    <td class="edit-actions">
                      {#if edit.hasSharedDebt}
                        <button class="table-icon secondary" disabled title="Already a shared expense" aria-label="Already a shared expense">÷</button>
                      {:else}
                        <button class="table-icon secondary" on:click={startSplit} disabled={savingEdit} title="Convert to shared expense" aria-label="Convert to shared expense">÷</button>
                      {/if}
                      <button class="table-icon" on:click={confirmEdit} disabled={savingEdit} title="Save changes" aria-label="Save changes">✓</button>
                      <button class="table-icon secondary" on:click={cancelEdit} title="Cancel editing" aria-label="Cancel editing">×</button>
                    </td>
                  {:else}
                    <td><button class="cell-edit" on:click={() => editTransaction(row, 'date')}>{row.date}</button></td>
                    <td class="purchase-group-merchant">
                      {#if canGroupPurchase(row)}
                        <label class="purchase-group-select">
                          <input
                            type="checkbox"
                            checked={purchaseGroupSelection.some((member) => member.id === row.id)}
                            on:change={(event) => togglePurchaseGroupSelection(row, event.currentTarget.checked)}
                            disabled={purchaseGroupBusy || (purchaseGroupSelection.length >= 50 && !purchaseGroupSelection.some((member) => member.id === row.id))}
                          >
                          <span class="sr-only">Select {row.merchant} for a purchase group</span>
                        </label>
                      {/if}
                      <button class="cell-edit" on:click={() => editTransaction(row, 'merchant')}>{row.merchant}</button>
                      {#if needsAttention(row.id)}<span class="transaction-attention">Needs attention</span>{/if}
                      {#if row.purchaseGroup}
                        <small class="purchase-group-comment"><strong>Group comment:</strong> {row.purchaseGroup.comment}</small>
                        <button type="button" class="secondary purchase-group-ungroup" on:click={() => ungroupPurchaseGroup(row)} disabled={purchaseGroupActionId === row.purchaseGroup.id}>{purchaseGroupActionId === row.purchaseGroup.id ? 'Removing…' : 'Ungroup'}</button>
                      {/if}
                    </td>
                    <td><button class="cell-edit" on:click={() => editTransaction(row, 'account')}>{row.account}</button></td>
                    <td><button class="cell-edit" on:click={() => editTransaction(row, 'category')} aria-label={`Edit category${row.category ? `: ${row.category}` : ' (empty)'}`}>{row.category || ''}</button></td>
                    <td><button class="cell-edit" on:click={() => editTransaction(row, 'note')}>{row.note || '—'}</button></td>
                    <td class="amount"><button class="cell-edit" on:click={() => editTransaction(row, 'amount')}>{#if row.splitDetails?.length || row.sharedDebt}<small class="split-total">Total</small>{/if}{money(row.amountCents)}</button></td>
                    <td class="row-actions">
                      <button class="row-action" on:click={() => editTransaction(row)} aria-label="Edit expense" title="Edit expense"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg></button>
                      <button class="row-action secondary" on:click={() => openReviewLater(row)} aria-label="Review later" title="Review later">◷</button>
                    </td>
                  {/if}
                </tr>
                {#if editingId === row.id && editError}<tr class="edit-error"><td colspan="7"><output class="error">{editError}</output></td></tr>{/if}
                {#if splittingId === row.id}
                  {@const preview = splitPreview()}
                  <tr class="split-editor">
                    <td colspan="7">
                      <div>
                        <strong>{splitDirection()}</strong>
                        {#if !splitItems.length}<div class="split-mode" role="group" aria-label="Split method">
                          <button class:pressed={splitMode === 'equal'} class="secondary" on:click={() => splitMode = 'equal'}>Equal</button>
                          <button class:pressed={splitMode === 'amount'} class="secondary" on:click={() => splitMode = 'amount'}>$</button>
                          <button class:pressed={splitMode === 'percent'} class="secondary" on:click={() => splitMode = 'percent'}>%</button>
                        </div>
                        {#if splitOwner()}
                          <label class="split-value">{splitMode === 'equal' ? 'Your share' : splitMode === 'amount' ? 'Your amount' : 'Your %'}
                            {#if splitMode !== 'equal'}<input bind:value={splitShares[0].value} inputmode="decimal" placeholder={splitMode === 'amount' ? '0.00' : '0'} aria-label="Your share">{/if}
                          </label>
                        {:else}
                          <div class="split-people">
                            {#each splitShares as share, index}
                              <div>
                                <input bind:value={share.person} placeholder="Name" aria-label="Person sharing this expense">
                                {#if splitMode !== 'equal'}<input bind:value={share.value} inputmode="decimal" placeholder={splitMode === 'amount' ? '0.00' : '0'} aria-label="Share amount">{/if}
                                {#if splitShares.length > 1}<button class="secondary split-remove" on:click={() => removeSplitPerson(index)} aria-label="Remove {share.person || 'person'}">×</button>{/if}
                              </div>
                            {/each}
                            <button class="secondary split-add" on:click={addSplitPerson}>+ Person</button>
                          </div>
                        {/if}{/if}
                        {#if !splitOwner() && !splitItems.length}
                          <button class="secondary split-items-trigger" on:click={addSplitItem}>Split by items</button>
                        {:else if splitItems.length}
                          <button class="secondary split-items-trigger" on:click={() => splitItems = []}>Use person-level split</button>
                        {/if}
                        {#if preview && !splitItems.length}<small>You: {money(preview.yourCents)}</small>{/if}
                        <small>Use ✓ to save</small>
                        <button class="secondary" on:click={cancelSplit} aria-label="Cancel split">Cancel split</button>
                      </div>
                    </td>
                  </tr>
                {/if}
                {#if splittingId === row.id && splitItems.length}
                  <tr class="split-items"><td colspan="7"><section><header><div><strong>Item allocations</strong><small>Each item can be shared with more than one person. Your remainder stays yours.</small></div><button class="secondary" on:click={addSplitItem}>Add item</button></header>{#each splitItems as item, itemIndex}<article><div class="split-item-core"><input bind:value={item.label} placeholder="Item" aria-label="Item name"><input bind:value={item.amount} inputmode="decimal" placeholder="0.00" aria-label="Item amount"></div><div class="split-item-shares">{#each item.shares as share, shareIndex}<div><input bind:value={share.person} placeholder="Person" aria-label="Person sharing {item.label || 'item'}"><input bind:value={share.amount} inputmode="decimal" placeholder="0.00" aria-label="Their share of {item.label || 'item'}">{#if item.shares.length > 1}<button class="secondary" on:click={() => removeSplitItemShare(itemIndex, shareIndex)} aria-label="Remove item share">×</button>{/if}</div>{/each}<button class="secondary" on:click={() => addSplitItemShare(itemIndex)}>+ Person</button></div><button class="secondary split-item-remove" on:click={() => removeSplitItem(itemIndex)}>Remove item</button></article>{/each}</section></td></tr>
                {/if}
                {#if splitSummary(row) && editingId !== row.id}
                  {@const sharing = splitSummary(row)}
                  <tr class:negative={sharing.direction === 'you_owe_them'} class="split-line split-summary">
                    <td></td>
                    <td colspan="2"><span class="split-label">↳ {sharing.direction === 'they_owe_you' ? `${sharing.person} owes you` : `You owe ${sharing.person}`}</span></td>
                    <td><span>{sharing.account}</span></td>
                    <td></td>
                    <td class="amount">{money(sharing.amountCents)}</td>
                    <td></td>
                  </tr>
                {/if}
              {:else}
                <tr><td colspan="7" class="muted">No transactions found.</td></tr>
              {/each}
            </tbody>
          </table>
        </section>
      {:else if view === 'transaction'}
        <section class="transaction-detail">
          <button class="back-title" on:click={() => show('home')} aria-label="Back to transactions">← <span>Transactions</span></button>
          {#if transactionDetail}
            <div class="transaction-detail-heading">
              <div><span class="eyebrow">Expense · {transactionDetail.category || 'Uncategorized'}</span><h2>{transactionDetail.merchant}</h2><p class="muted">{transactionDetail.date} · {transactionDetail.account}</p></div>
              <strong>{money(Math.abs(transactionDetail.amountCents))}</strong>
            </div>
            <dl class="transaction-detail-facts">
              <div><dt>Paid from</dt><dd>{transactionDetail.account}</dd></div>
              <div><dt>Category</dt><dd>{transactionDetail.category || 'Uncategorized'}</dd></div>
              <div><dt>Note</dt><dd>{transactionDetail.note || 'No note'}</dd></div>
            </dl>
            {#if transactionDetail.splitDetails?.length}
              {@const sharedTotal = transactionDetail.splitDetails.reduce((total, share) => total + Math.abs(share.amountCents), 0)}
              <section class="transaction-detail-split">
                <div class="transaction-detail-split-heading"><div><h3>Shared split</h3><p class="muted">Recorded allocation for this expense.</p></div><div><span>Shared total</span><strong>{money(sharedTotal)}</strong></div></div>
                <ol>{#each transactionDetail.splitDetails as share}<li><div><strong>{share.person}</strong><small>Recorded allocation · {splitSharePercent(share, sharedTotal)}% of shared total</small></div><strong>{money(Math.abs(share.amountCents))}</strong></li>{/each}</ol>
              </section>
            {/if}
            {#if transactionDetail.itemSplit?.items?.length}
              <section class="transaction-item-split">
                <div><h3>Item breakdown</h3><p class="muted">The item allocation behind this shared expense.</p></div>
                <ol>{#each transactionDetail.itemSplit.items as item}{@const sharedCents = item.shares.reduce((total, share) => total + share.amountCents, 0)}<li><div><strong>{item.label}</strong><small>{#each item.shares as share, index}{index ? ' · ' : ''}{share.person} {money(share.amountCents)}{/each}{#if item.amountCents > sharedCents} · You {money(item.amountCents - sharedCents)}{/if}</small></div><strong>{money(item.amountCents)}</strong></li>{/each}</ol>
              </section>
            {/if}
            <button on:click={() => { editTransaction(transactionDetail); show('home', { transactionId: transactionDetail.id }); }}>Edit expense</button>
          {:else if transactionDetailError}
            <output class="error">{transactionDetailError}</output>
          {:else}
            <p class="muted">Loading transaction…</p>
          {/if}
        </section>
      {:else if view === 'categories'}
        <section class="category-plan-page">
          <div class="category-plan-heading">
            <div><span class="eyebrow">Category plan</span><h2>Plan and spending</h2><p class="muted">Budgeted in Actual, with this month’s Borton expenses beside it.</p></div>
            <label>Month<input bind:value={categoryPlanMonth} type="month" on:change={loadCategoryPlan}></label>
          </div>
          {#if categoryPlanError}
            <output class="error">{categoryPlanError}</output>
          {:else if categoryPlanData}
            <div class="category-plan-key"><span><i class="plan-budgeted"></i>Spent</span><span><i class="plan-remaining"></i>Remaining</span><small>Read-only — edit your plan in Actual.</small></div>
            <div class="category-plan-list">
              {#each categoryPlanData.categories as row (row.id)}
                {@const percent = categoryPlanPercent(row)}
                <article class:over-plan={row.remainingCents < 0}>
                  <div class="category-plan-name"><span>{row.group}</span><h3>{row.name}</h3></div>
                  <div class="category-plan-bar" aria-label={`${row.name}: ${money(row.spentCents)} spent of ${money(row.budgetedCents)}`}><i class="plan-budgeted" style={`width:${percent}%`}></i></div>
                  <div class="category-plan-amounts"><span><small>Budgeted</small><strong>{money(row.budgetedCents)}</strong></span><span><small>Spent</small><strong>{money(row.spentCents)}</strong></span><span><small>{row.remainingCents < 0 ? 'Over plan' : 'Remaining'}</small><strong class:negative={row.remainingCents < 0}>{money(Math.abs(row.remainingCents))}</strong></span></div>
                </article>
              {:else}
                <p class="muted">No active expense categories for this month.</p>
              {/each}
            </div>
          {:else}
            <p class="muted">Loading category plan…</p>
          {/if}
        </section>
      {:else if view === 'summary'}
        <section class="card"><div class="toolbar page-toolbar">{#if summaryDetail}<button class="back-title" on:click={() => { summaryDetail = null; summaryDetailFilters = null; }} aria-label="Back to summary">← <span>Summary</span></button>{:else}<h2>Summary</h2>{/if}<div class="toolbar-actions"><button class="icon-button" class:pressed={hideAmounts} on:click={toggleAmounts} aria-label={hideAmounts ? 'Show amounts' : 'Hide amounts'} title={hideAmounts ? 'Show amounts' : 'Hide amounts'}>{@html hideAmounts ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.8 10.8 0 0 1 12 4c5.2 0 8.8 5.1 9.8 8-0.4 1.1-1.2 2.6-2.5 4M6.2 6.2C4.2 7.8 2.8 10.2 2.2 12c1 2.9 4.6 8 9.8 8 1.3 0 2.5-.3 3.6-.8"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.2 12C3.2 9.1 6.8 4 12 4s8.8 5.1 9.8 8c-1 2.9-4.6 8-9.8 8S3.2 14.9 2.2 12Z"/><circle cx="12" cy="12" r="3"/></svg>' }</button><button class="icon-button" on:click={() => loadSummary(true)} aria-label="Refresh summary" title={summaryUpdatedAt ? `Updated ${summaryUpdatedAt.toLocaleString()}` : 'Refresh summary'}>↻</button>{#if summaryUpdatedAt}<small class="updated">Updated {summaryUpdatedAt.toLocaleString()}</small>{/if}</div></div>
          {#if summaryDetail}<div class="summary-detail-heading"><label>From<input bind:value={summaryDetailFilters.start} type="date" on:change={updateSummaryDetail}></label><label>To<input bind:value={summaryDetailFilters.end} type="date" on:change={updateSummaryDetail}></label><Picker label="Account" items={accounts} bind:value={detailAccount} placeholder="All accounts" on:change={() => { summaryDetailFilters.accountId = matchItem(accounts, detailAccount)?.id || ''; updateSummaryDetail(); }} /><Picker label="Category" items={categories} bind:value={detailCategory} placeholder="All categories" on:change={() => { summaryDetailFilters.categoryId = matchItem(categories, detailCategory)?.id || ''; updateSummaryDetail(); }} /><button class="secondary" on:click={updateSummaryDetail}>Apply</button></div><table class="transactions"><thead><tr><th><button class="column-sort" on:click={() => toggleSort('date')}>Date {sortIndicator('date')}</button></th><th><button class="column-sort" on:click={() => toggleSort('merchant')}>Merchant {sortIndicator('merchant')}</button></th><th><button class="column-sort" on:click={() => toggleSort('account')}>Account {sortIndicator('account')}</button></th><th><button class="column-sort" on:click={() => toggleSort('category')}>Category {sortIndicator('category')}</button></th><th>Notes</th><th class="amount"><button class="column-sort" on:click={() => toggleSort('amount')}>Amount {sortIndicator('amount')}</button></th><th class="row-actions"><span class="sr-only">Save or cancel</span></th></tr><tr class="column-filters"><th><input bind:value={tableFilters.date} aria-label="Filter date" placeholder="Filter"></th><th><input bind:value={tableFilters.merchant} aria-label="Filter merchant" placeholder="Filter"></th><th><input bind:value={tableFilters.account} aria-label="Filter account" placeholder="Filter"></th><th><input bind:value={tableFilters.category} aria-label="Filter category" placeholder="Filter"></th><th></th><th><input bind:value={tableFilters.amount} aria-label="Filter amount" placeholder="Filter"></th><th></th></tr></thead><tbody>{#each filteredRows(summaryDetail) as row}<tr id={`transaction-${row.id}`} class:editing={editingId === row.id} class:highlighted={highlightedTransactionId === row.id}>{#if editingId === row.id}<td><input id={`edit-${row.id}-date`} bind:value={edit.date} type="date" aria-label="Date"></td><td><input id={`edit-${row.id}-merchant`} bind:value={edit.merchant} aria-label="Merchant"></td><td><Picker label="" inputId={`edit-${row.id}-account`} items={accounts} bind:value={edit.account} placeholder="Account" /></td><td><Picker label="" inputId={`edit-${row.id}-category`} items={categories} bind:value={edit.category} placeholder="Category" /></td><td><textarea id={`edit-${row.id}-note`} bind:value={edit.note} rows="2" aria-label="Notes"></textarea></td><td class="amount"><input id={`edit-${row.id}-amount`} bind:value={edit.amount} inputmode="decimal" aria-label="Amount"></td><td class="edit-actions">{#if edit.hasSharedDebt}<button class="table-icon secondary" disabled title="Already a shared expense" aria-label="Already a shared expense">÷</button>{:else}<button class="table-icon secondary" on:click={startSplit} disabled={savingEdit} title="Convert to shared expense" aria-label="Convert to shared expense">÷</button>{/if}<button class="table-icon" on:click={confirmEdit} disabled={savingEdit} title="Save changes" aria-label="Save changes">✓</button><button class="table-icon secondary" on:click={cancelEdit} title="Cancel editing" aria-label="Cancel editing">×</button></td>{:else}<td><button class="cell-edit" on:click={() => editTransaction(row, 'date', 'summary')}>{row.date}</button></td><td><button class="cell-edit" on:click={() => editTransaction(row, 'merchant', 'summary')}>{row.merchant}</button></td><td><button class="cell-edit" on:click={() => editTransaction(row, 'account', 'summary')}>{row.account}</button></td><td><button class="cell-edit" on:click={() => editTransaction(row, 'category', 'summary')} aria-label={`Edit category${row.category ? `: ${row.category}` : ' (empty)'}`}>{row.category || ''}</button></td><td><button class="cell-edit" on:click={() => editTransaction(row, 'note', 'summary')}>{row.note || '—'}</button></td><td class="amount"><button class="cell-edit" on:click={() => editTransaction(row, 'amount', 'summary')}>{#if row.splitDetails?.length || row.sharedDebt}<small class="split-total">Total</small>{/if}{money(row.amountCents)}</button></td><td class="row-actions"><button class="row-action" on:click={() => editTransaction(row, 'merchant', 'summary')} aria-label="Edit expense" title="Edit expense">✎</button><button class="row-action secondary" on:click={() => openReviewLater(row)} aria-label="Review later" title="Review later">◷</button></td>{/if}</tr>{#if editingId === row.id && editError}<tr class="edit-error"><td colspan="7"><output class="error">{editError}</output></td></tr>{/if}{#if splittingId === row.id}{@const preview = splitPreview()}<tr class="split-editor"><td colspan="7"><div><strong>{splitDirection()}</strong><div class="split-mode" role="group" aria-label="Split method"><button class:pressed={splitMode === 'equal'} class="secondary" on:click={() => splitMode = 'equal'}>Equal</button><button class:pressed={splitMode === 'amount'} class="secondary" on:click={() => splitMode = 'amount'}>$</button><button class:pressed={splitMode === 'percent'} class="secondary" on:click={() => splitMode = 'percent'}>%</button></div>{#if splitOwner()}<label class="split-value">{splitMode === 'equal' ? 'Your share' : splitMode === 'amount' ? 'Your amount' : 'Your %'}{#if splitMode !== 'equal'}<input bind:value={splitShares[0].value} inputmode="decimal" placeholder={splitMode === 'amount' ? '0.00' : '0'} aria-label="Your share">{/if}</label>{:else}<div class="split-people">{#each splitShares as share, index}<div><input bind:value={share.person} placeholder="Name" aria-label="Person sharing this expense">{#if splitMode !== 'equal'}<input bind:value={share.value} inputmode="decimal" placeholder={splitMode === 'amount' ? '0.00' : '0'} aria-label="Share amount">{/if}{#if splitShares.length > 1}<button class="secondary split-remove" on:click={() => removeSplitPerson(index)} aria-label="Remove {share.person || 'person'}">×</button>{/if}</div>{/each}<button class="secondary split-add" on:click={addSplitPerson}>+ Person</button></div>{/if}{#if preview}<small>You: {money(preview.yourCents)}</small>{/if}<small>Use ✓ to save</small><button class="secondary" on:click={cancelSplit} aria-label="Cancel split">Cancel split</button></div></td></tr>{/if}{#if splitSummary(row) && editingId !== row.id}{@const sharing = splitSummary(row)}<tr class:negative={sharing.direction === 'you_owe_them'} class="split-line split-summary"><td></td><td colspan="2"><span class="split-label">↳ {sharing.direction === 'they_owe_you' ? `${sharing.person} owes you` : `You owe ${sharing.person}`}</span></td><td><span>{sharing.account}</span></td><td></td><td class="amount">{money(sharing.amountCents)}</td><td></td></tr>{/if}{:else}<tr><td colspan="7" class="muted">No transactions found.</td></tr>{/each}</tbody></table>{:else if summaryData}<div class="summary-period"><label>Period<select bind:value={summaryPeriod} on:change={() => loadSummary()}><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option><option value="all">All time</option></select></label></div><div class="summary-total"><span>{periodLabel(summaryData.period)} · {summaryData.start} to {summaryData.end}</span><strong>{money(summaryData.totalCents)}</strong><small>{summaryData.count} expenses</small></div><section class="summary-visuals"><article class="chart-card"><div><h3>Spending by category</h3><p class="muted">Tap a category to view its expenses.</p></div><div class="donut-wrap"><div class="donut" style={`background:${categoryGradient(categoryChart)}`}><strong>{money(summaryData.totalCents)}</strong><small>Total</small></div><ol class="chart-legend">{#each categoryChart as row, index}<li><button disabled={!row.filters} on:click={() => row.filters && openDetail(row.filters)}><i style={`background:${chartColors[index % chartColors.length]}`}></i><span>{row.name}</span><strong>{money(row.amountCents)}</strong></button></li>{/each}</ol></div></article><article class="chart-card month-chart"><div><h3>Monthly spending</h3><p class="muted">Hover a bar to see its categories, or tap it to view the month.</p></div><div class="bars">{#each monthChart as row}<div class="bar-hover"><button aria-label={`${monthLongLabel(row.name)}: ${money(row.amountCents)}`} on:mouseenter={() => hoveredMonth = row} on:mouseleave={() => hoveredMonth = null} on:focus={() => hoveredMonth = row} on:blur={() => hoveredMonth = null} on:click={() => openDetail(row.filters)}><span class="bar stack" style={`height:${monthHeight(row.amountCents)}%`}>{#each row.categories as category}<i aria-label={`${category.name}: ${money(category.amountCents)}`} style={`background:${categoryColor(category)};flex:${category.amountCents}`}></i>{/each}</span><small>{monthLabel(row.name)}</small></button>{#if hoveredMonth?.name === row.name}<section class="month-tooltip"><div><strong>{monthLongLabel(row.name)}</strong><span>{money(row.amountCents)}</span></div><ol>{#each row.categories as category}<li><i style={`background:${categoryColor(category)}`}></i><span>{category.name}</span><strong>{money(category.amountCents)}</strong></li>{/each}</ol></section>{/if}</div>{/each}</div></article></section><div class="breakdown-grid">{#each [['Category', summaryData.byCategory], ['Account', summaryData.byAccount], ['Month', summaryData.byMonth]] as [title, rows]}<article><h3>{title}</h3><ol>{#each rows as row}<li><button on:click={() => openDetail(row.filters)}><span>{row.name} <small>({row.count})</small></span><strong>{money(row.amountCents)}</strong></button></li>{/each}</ol></article>{/each}</div>{:else}<p class="muted">Loading…</p>{/if}
        </section>
          {:else if view === 'accounts'}
            <section class="accounts-page">
              {#if routeAccountId}
                <section class="account-detail">
                  <button class="back-title" on:click={() => show('accounts')} aria-label="Back to accounts">← <span>All accounts</span></button>
                  {#if accountDetail}
                    <div class="account-detail-heading"><div><span class="eyebrow">{accountDetail.onBudget ? 'On budget account' : 'Off budget account'}</span><h2>{accountDetail.name}</h2><p class="muted">{accountDetail.owner ? `${accountDetail.owner}'s account` : 'Current balance from Actual.'}</p></div><strong class:negative={accountDetail.balanceCents < 0}>{money(Math.abs(accountDetail.balanceCents))}</strong></div>
                    <section class="account-activity"><header><div><h3>Recent account activity</h3><p class="muted">The latest transactions affecting this balance.</p></div><button class="secondary" on:click={() => loadAccountDetail(routeAccountId)}>Refresh</button></header><ol>{#each accountDetail.transactions as row (row.id)}<li><button class="account-activity-row" on:click={() => show('transaction', { transactionId: row.id })}><div><strong>{row.merchant || 'Adjustment'}</strong><span>{row.date} · {row.category || 'Uncategorized'}</span>{#if row.note}<small>{row.note}</small>{/if}</div><strong class:negative={row.isExpense}>{row.isExpense ? '−' : '+'}{money(row.amountCents)}</strong></button></li>{:else}<li class="muted">No recent activity.</li>{/each}</ol></section>
                  {:else if accountDetailError}
                    <output class="error">{accountDetailError}</output>
                  {:else}
                    <p class="muted">Loading account…</p>
                  {/if}
                </section>
              {:else}
                <header class="accounts-heading"><div><span class="eyebrow">Accounts</span><h2>Where your money is</h2><p class="muted">Current balances from Actual.</p></div><button class="secondary" on:click={loadAccounts}>Refresh</button></header>
              {#if accountsError}
                <output class="error">{accountsError}</output>
              {:else if accountsData}
                <div class="accounts-total"><span>Across {accountsData.accounts.length} open accounts</span><strong>{money(accountsData.accounts.reduce((total, account) => total + account.balanceCents, 0))}</strong></div>
                <div class="accounts-ledger">{#each accountsData.accounts as account (account.id)}
                  <button class:off-budget={!account.onBudget} class="account-balance" on:click={() => show('accounts', { accountId: account.id })}><div><span class="eyebrow">{account.onBudget ? 'On budget' : 'Off budget'}</span><h3>{account.name}</h3>{#if account.owner}<p class="muted">{account.owner}'s account</p>{/if}</div><div><strong class:negative={account.balanceCents < 0}>{money(Math.abs(account.balanceCents))}</strong><small>{account.balanceCents < 0 ? 'Credit balance' : 'Current balance'}</small></div></button>
                {/each}</div>
              {:else}
                <p class="muted">Loading accounts…</p>
              {/if}
              {/if}
            </section>
          {:else if view === 'reviews'}
            <section class="card reviews-page">
              <div class="reviews-heading"><h2>Reviews</h2><p class="muted">Imported transactions and receipts wait here until you decide.</p></div>
              <div class="reviews-tools"><label class="receipt-upload">{reviewUploading ? 'Queueing…' : 'Upload receipts'}<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple disabled={reviewUploading} on:change={uploadReviewReceipts}></label><select bind:value={reviewsStatus} on:change={loadReviews} aria-label="Review status"><option value="open">Open</option><option value="completed">Completed</option><option value="all">All</option></select>{#if reviewsStatus === 'completed'}<button class="secondary" on:click={auditHistoricalReviews} disabled={reviewAuditing}>{reviewAuditing ? 'Checking…' : 'Review past imports'}</button>{/if}<button class="secondary" on:click={loadReviews}>Refresh</button></div>
              <form class="review-search" on:submit|preventDefault={loadReviews}><input bind:value={reviewQuery} placeholder="Search merchant, account, or institution"><button>Search</button></form>
              {#if reviewsError}<output class="error">{reviewsError}</output>{/if}{#if reviewAuditNotice}<output class="muted">{reviewAuditNotice}</output>{/if}
              <table class="transactions reviews-table">
                <thead><tr><th><button class="column-sort" on:click={() => toggleReviewSort('date')}>Date {reviewSortIndicator('date')}</button></th><th><button class="column-sort" on:click={() => toggleReviewSort('merchant')}>Merchant {reviewSortIndicator('merchant')}</button></th><th><button class="column-sort" on:click={() => toggleReviewSort('account')}>Account {reviewSortIndicator('account')}</button></th><th>Source</th><th>Suggestion</th><th class="amount"><button class="column-sort" on:click={() => toggleReviewSort('amount')}>Amount {reviewSortIndicator('amount')}</button></th><th></th></tr><tr class="column-filters"><th><input bind:value={reviewFilters.date} placeholder="Filter" aria-label="Filter review date"></th><th><input bind:value={reviewFilters.merchant} placeholder="Filter" aria-label="Filter review merchant"></th><th><input bind:value={reviewFilters.account} placeholder="Filter" aria-label="Filter review account"></th><th><input bind:value={reviewFilters.source} placeholder="Filter" aria-label="Filter review source"></th><th></th><th><input bind:value={reviewFilters.amount} placeholder="Filter" aria-label="Filter review amount"></th><th></th></tr></thead>
                <tbody>{#each displayedReviews as row}{@const transactionId = matchedReviewTransactionId(row)}
                  <tr class:review-expandable={true} class:review-selected={reviewDetailId === row.id} on:click={(event) => handleReviewRowClick(event, row)}><td>{row.date || '—'}</td><td>{row.merchant || 'Receipt image'}</td><td>{row.account || '—'}</td><td>{row.institution || (row.source === 'manual' ? 'Review later' : row.source)}</td><td>{#if row.suggestion?.status === 'ready'}<span class="review-match">{row.suggestion.category}</span>{:else if transactionId}<button class="review-match review-match-button" on:click|stopPropagation={() => openReviewDetail(row)}>{row.source === 'manual' ? 'Follow up' : row.historical ? 'Already imported' : 'Matched'} <span>↗</span></button>{:else}<span class="muted">{row.suggestion?.status === 'unavailable' ? 'Choose manually' : 'Thinking…'}</span>{/if}</td><td class="amount">{row.amountCents == null ? '—' : money(Math.abs(row.amountCents))}</td><td class="review-actions">{#if isImportedReview(row) && row.status !== 'completed'}{#if row.source === 'plaid' && row.candidates?.[0]}<button class="secondary" on:click|stopPropagation={() => resolveReview(row, 'merge', row.candidates[0].id)}>Merge</button>{/if}<button class="secondary" on:click|stopPropagation={() => openReviewDetail(row)}>Review</button><button class="secondary" on:click|stopPropagation={() => resolveReview(row, 'ignore')}>Ignore</button>{/if}</td></tr>
                  {#if reviewDetailId === row.id}<tr class="review-detail"><td colspan="7">{#if reviewDetailLoading}<span class="muted">Loading transaction…</span>{:else if reviewDetail}<section class="review-detail-card"><div><span class="eyebrow">{row.source === 'manual' ? 'Review later' : 'Matched Actual transaction'}</span><strong>{reviewDetail.merchant}</strong><dl class="review-detail-facts"><div><dt>Date</dt><dd>{reviewDetail.date}</dd></div><div><dt>Account</dt><dd>{reviewDetail.account}</dd></div><div><dt>Category</dt><dd>{reviewDetail.category || 'Uncategorized'}</dd></div></dl><div class="review-detail-note"><span>Transaction note</span><p class:muted={!reviewDetail.note}>{reviewDetail.note || 'No note'}</p></div></div><div class="review-detail-actions"><strong>{money(Math.abs(reviewDetail.amountCents))}</strong><button class="secondary review-open-edit" on:click={() => show('home', { transactionId: reviewDetail.id })}>Open & edit</button></div></section>{:else if isImportedReview(row) && row.status !== 'completed'}<section class="review-detail-card review-import-card"><div><span class="eyebrow">Imported transaction</span><strong>{row.merchant}</strong><dl class="review-detail-facts"><div><dt>Date</dt><dd>{row.date}</dd></div><div><dt>Account</dt><dd>{row.account}</dd></div><div><dt>Amount</dt><dd>{money(Math.abs(row.amountCents))}</dd></div></dl>{#if row.suggestion?.status === 'ready'}<p class="review-suggestion"><strong>Suggested category</strong> {row.suggestion.category}{#if row.suggestion.reason} — {row.suggestion.reason}{/if}</p>{:else if row.suggestion?.status === 'unavailable'}<p class="muted">No suggestion available. Choose one below.</p>{:else}<p class="muted">Finding a category suggestion…</p>{/if}</div><form class="review-import-form" on:submit|preventDefault={() => importReviewedTransaction(row)}><Picker label="Category" items={categories} bind:value={reviewDraft.category} placeholder="Choose a category" required /><label>Note<textarea bind:value={reviewDraft.note} rows="2" placeholder="Optional note"></textarea></label><div><button>Import with changes</button><button type="button" class="secondary" on:click={() => resolveReview(row, 'ignore')}>Ignore</button></div></form></section>{:else}<output class="error">{reviewDetailError || 'Could not load the matched transaction.'}</output>{/if}</td></tr>{/if}
                {:else}<tr><td colspan="7" class="muted">Nothing needs review.</td></tr>{/each}</tbody>
              </table>
            </section>
      {:else if view === 'connections'}
        <section class="card connections-page"><div class="toolbar page-toolbar"><div><h2>Connections</h2><p class="muted">Choose which bank accounts Borton imports.</p></div>{#if plaidData?.configured}<button on:click={() => plaidLink()} disabled={plaidBusy}>Connect account</button>{/if}</div>{#if plaidError}<output class="error">{plaidError}</output>{/if}{#if plaidData && !plaidData.configured}<p class="muted">Plaid is not configured on this server yet.</p>{:else if plaidData}{#each plaidData.connections as connection}<article class="connection-card"><header><div><h3>{connection.institution}</h3><small>{connection.status === 'reconnect_needed' ? 'Reconnect needed' : connection.lastSyncedAt ? `Last synced ${new Date(connection.lastSyncedAt).toLocaleString()}` : 'Choose accounts to import'}</small></div><div>{#if connection.status === 'reconnect_needed'}<button on:click={() => plaidLink(connection.id)} disabled={plaidBusy}>Reconnect</button>{:else}<button class="secondary" on:click={() => syncPlaid(connection)} disabled={isPlaidSyncing(connection.id) || !connection.accounts.some((account) => account.actualAccountId)}>{isPlaidSyncing(connection.id) ? 'Syncing…' : 'Sync now'}</button>{/if}<button class="secondary" on:click={() => disconnectPlaid(connection)}>Disconnect</button></div></header><div class="connection-map">{#each connection.accounts as account}<label>{account.name}{#if account.mask} · ••••{account.mask}{/if}<select bind:value={account.actualAccountId}><option value="">Don't import</option>{#each plaidData.actualAccounts as actualAccount}<option value={actualAccount.id}>{actualAccount.name}</option>{/each}</select></label>{/each}</div><button on:click={() => savePlaidMapping(connection)} disabled={isPlaidSyncing(connection.id)}>Save accounts</button>{#if connection.lastError}<output class="error">{connection.lastError}</output>{/if}</article>{:else}<p class="muted">No connected accounts yet.</p>{/each}{/if}</section>
      {:else if view === 'shared'}
        <section class="card shared-page">
          <div class="toolbar page-toolbar"><h2>Shared expenses</h2><div class="toolbar-actions"><button class="icon-button" class:pressed={hideAmounts} on:click={toggleAmounts} aria-label={hideAmounts ? 'Show amounts' : 'Hide amounts'} title={hideAmounts ? 'Show amounts' : 'Hide amounts'}>◉</button><button class="icon-button" on:click={loadShared} aria-label="Refresh shared expenses" title="Refresh shared expenses">↻</button></div></div>
          {#if sharedData?.people?.length}
            <div class="shared-grid">{#each sharedData.people as person}
              <article class="shared-person"><header><div><h3>{person.name}</h3><small>{balanceLabel(person)}</small></div><strong class:negative={person.balanceCents < 0}>{money(Math.abs(person.balanceCents))}</strong></header><div class="shared-balance-rail" aria-label={`${person.name}: ${money(Math.abs(person.balanceCents))}`}><i class:negative={person.balanceCents < 0} style={`width:${sharedBalancePercent(person.balanceCents)}%`}></i></div><ol>{#each person.entries as entry}<li><div><strong>{entry.merchant || 'Settlement'}</strong><small>{entry.date}{#if entry.note} · {entry.note}{/if}</small></div><div><span class:negative={entry.direction === 'you_owe_them'}>{entryLabel(entry)} · {money(entry.amountCents)}</span><small>Balance: {money(Math.abs(entry.runningBalanceCents))} {entry.runningBalanceCents >= 0 ? 'owed to you' : 'you owe'}</small></div></li>{/each}</ol></article>
            {/each}</div>
          {:else if sharedData}<p class="muted">No shared balances yet.</p>{:else}<p class="muted">Loading shared expenses…</p>{/if}
        </section>
      {:else if view === 'add'}
        <section class="card"><h2>Review expenses</h2>{#if batch.length}<section class="batch">{#each batch as row, index (row.clientId)}<article class="receipt"><label>Merchant<input bind:value={row.merchant}></label><label>Amount<input bind:value={row.amount} inputmode="decimal"></label><label>Date<input bind:value={row.date} type="date"></label><Picker label="Paid from" items={accounts} bind:value={row.account} placeholder="Search accounts" /><Picker label="Category" items={categories} bind:value={row.category} placeholder="Search categories" /><label class="receipt-note notes-field">Notes<textarea bind:value={row.note} rows="2"></textarea><DictationButton bind:value={row.note} {csrf} /></label>{#if row.duplicates?.length}<label class="duplicate-choice">Likely duplicate <input bind:checked={row.duplicateAcknowledged} type="checkbox"> intentionally new</label>{/if}</article>{/each}</section><button on:click={saveBatch}>Save expenses</button>{#if quickError}<output class="error">{quickError}</output>{/if}{:else}<p class="muted">Use Check an expense to upload a receipt, or add one from Home.</p>{/if}</section>
      {:else if view === 'check'}
        <section class="card"><h2>Check an expense</h2><p>Upload a receipt or ask Chat when you only remember part of it.</p><form on:submit|preventDefault={extractReceipt}><input name="image" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" required><button>Read receipt</button>{#if quickError}<output class="error">{quickError}</output>{/if}</form><details><summary>Enter known details</summary><button on:click={addExpenseInChat}>Add in Chat</button></details></section>
      {/if}
    </section>
    {#if editNotice}<aside class="edit-notice" role="status"><span>{editNotice.text}</span>{#if editNotice.transactionId}<button class="secondary" on:click={viewSavedTransaction}>View transaction</button>{/if}</aside>{/if}
    {#if reviewLaterTransaction}<button class="review-later-scrim" aria-label="Close review later" on:click={closeReviewLater}></button><dialog class="review-later-modal" open aria-modal="true" aria-labelledby="review-later-title"><button class="secondary review-later-close" type="button" on:click={closeReviewLater} aria-label="Close review later">×</button><span class="eyebrow">Review later</span><h2 id="review-later-title">{reviewLaterTransaction.merchant}</h2><p class="muted">{money(Math.abs(reviewLaterTransaction.amountCents))} · {reviewLaterTransaction.date}</p><form class="review-later-form" on:submit|preventDefault={saveReviewLater}><label for="review-later-note">Reminder<input id="review-later-note" bind:value={reviewLaterNote} placeholder="Waiting for repayment"></label><div><button disabled={reviewLaterBusy}>{reviewLaterBusy ? 'Saving…' : 'Save for later'}</button><button type="button" class="secondary" on:click={closeReviewLater}>Cancel</button></div></form></dialog>{/if}
    {#if receiptPreviewOpen && pendingReceiptPreview}<button class="receipt-preview-scrim" aria-label="Close receipt preview" on:click={() => receiptPreviewOpen = false}></button><dialog class="receipt-preview-modal" open aria-label="Receipt preview"><button class="secondary" on:click={() => receiptPreviewOpen = false} aria-label="Close receipt preview">×</button><img src={pendingReceiptPreview} alt="Receipt preview"></dialog>{/if}
    {#if chatOpen}<button class="chat-scrim" aria-label="Close chat" on:click={() => chatOpen = false}></button><section class="chat" aria-label="Borton chat"><header class="chat-header"><div><strong>Borton</strong><small>Private budget assistant</small></div><button class="chat-close" on:click={() => chatOpen = false} aria-label="Close chat">×</button></header><nav class="chat-tabs"><button class:active={chatTab === 'chat'} on:click={() => chatTab = 'chat'}>Chat</button><button class:active={chatTab === 'queue'} on:click={() => chatTab = 'queue'}>Activity{#if assistantJobs.filter((job) => ['queued', 'processing', 'retry'].includes(job.status)).length}<span>{assistantJobs.filter((job) => ['queued', 'processing', 'retry'].includes(job.status)).length}</span>{/if}</button></nav>{#if chatTab === 'chat'}<div class="messages">{#each [...assistantJobs].reverse() as job}<article class="chat-thread"><div class="message user">{job.text}</div>{#if job.status === 'complete'}<div class="message assistant">{job.response}</div>{:else}<small class:failed={job.status === 'failed'} class="message-status">{queueLabel(job)}</small>{/if}</article>{:else}<div class="chat-empty"><strong>Ask Borton anything</strong><span>It can check receipts, find duplicates, and stage bulk changes for confirmation.</span></div>{/each}</div>{#if quickError}<output class="error chat-error">{quickError}</output>{/if}{#if receiptLoading}<small class="chat-receipt-status">Reading receipt…</small>{/if}<form class="chat-composer" on:paste|capture={pasteChatReceipt} on:submit|preventDefault={submitChat}><input class="sr-only" bind:this={chatImageInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" on:change={extractChatReceipt}><div class:with-receipt={pendingReceipt} class="chat-input-wrap"><textarea id="chat-message" bind:value={chatText} rows="1" placeholder="Message Borton" on:keydown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submitChat(); } }}></textarea>{#if pendingReceipt}<div class="chat-attachment"><button class="receipt-thumb" type="button" on:click={() => receiptPreviewOpen = true} aria-label="Preview receipt"><img src={pendingReceiptPreview} alt="Receipt preview"></button><button class="secondary" type="button" on:click|stopPropagation={clearPendingReceipt} aria-label="Remove receipt" title="Remove receipt">×</button></div>{/if}</div><button type="button" class="chat-photo" on:click={() => chatImageInput?.click()} aria-label="Upload receipt photo" title="Upload receipt photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h4l1.5-2h5L16 7h4v12H4V7Z"/><circle cx="12" cy="13" r="3.5"/></svg></button><DictationButton bind:value={chatText} {csrf} /><button aria-label={pendingReceipt ? 'Read receipt' : 'Send message'} title={pendingReceipt ? 'Read receipt' : 'Send'} disabled={receiptLoading}>↑</button></form>{:else}<div class="message-activity">{#each assistantJobs as job}<article><div><strong>{job.status === 'complete' ? 'Delivered' : queueLabel(job)}</strong><small>{new Date(job.createdAt).toLocaleString()}</small></div><p>{job.text}</p>{#if job.response}<p class="activity-response">{job.response}</p>{/if}</article>{:else}<div class="chat-empty"><strong>No message activity yet</strong><span>Queued and completed web messages will appear here.</span></div>{/each}</div>{/if}</section>{/if}
        {#if view === 'reviews' && displayedReviews.length === 0}<section class="reviews-empty-state card"><div class="reviews-empty-icon">✓</div><div><span class="eyebrow">Reviews inbox</span><h2>All caught up</h2><p>New bank transactions and scanned receipts will land here before anything changes in Actual.</p></div><div class="reviews-empty-actions"><button on:click={auditHistoricalReviews} disabled={reviewAuditing}>{reviewAuditing ? 'Checking…' : 'Review past imports'}</button><button class="secondary" on:click={() => show('connections')}>Sync bank</button><label class="secondary receipt-upload">Upload receipts<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple disabled={reviewUploading} on:change={uploadReviewReceipts}></label></div></section>{/if}
  </main>
{/if}
