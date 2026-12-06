<script>
  import { version as appVersion } from '../../package.json';
  import { onMount, tick } from 'svelte';
  import { request } from './lib/api.js';
  import { createApiClient } from './lib/api-client.js';
  import { createSummaryCache } from './lib/client-state.js';
  import { createReviewPageStability } from './lib/review-page-stability.js';
  import { isUnmodifiedPrimaryClick, pathForRoute } from './lib/router.js';
  import { createRouteState } from './lib/routes.js';
  import { itemName, matchItem } from './lib/expense-form.js';
  import Picker from './lib/Picker.svelte';
  import DictationButton from './lib/DictationButton.svelte';
  import RouteOutlet from './routes/RouteOutlet.svelte';
  import TransactionRoute from './routes/TransactionRoute.svelte';
  import CategoryPlan from './routes/CategoryPlan.svelte';
  import Ledger from './routes/Ledger.svelte';
  import Summary from './routes/Summary.svelte';
  import Accounts from './routes/Accounts.svelte';
  import Shared from './routes/Shared.svelte';
  import Inbox from './routes/Inbox.svelte';

  let csrf = '';
  const api = createApiClient(request, () => csrf);
  let routeState;
  let boot = null;
  let signedIn = false;
  let view = 'home';
  let loginPassword = '';
  let loginError = '';
  let quickError = '';
  let quick = { merchant: '', amount: '', date: today(), account: '', category: '', note: '' };
  let search = '';
  let transactions = [];
  let ledgerDrillFilters = {};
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
  let summaryUpdatedAt = null;
  let recentUpdatedAt = null;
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
  const summaryCache = createSummaryCache();
  async function loadHomeReviews(offset = 0, { append = false, limit = HOME_REVIEW_PAGE_SIZE } = {}) {
    homeReviewsLoading = true; homeReviewError = '';
    try {
      const page = await homeReviewPageStability.loadPage(
        (pageOffset) => api.homeReviews(pageOffset, limit),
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
    routeState = createRouteState(window, (route) => applyView(route.view, route.transactionId, route.accountId || ''));
    routeState.start();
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
      routeState?.stop();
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
    const data = await api.bootstrap();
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

  function show(next, options = {}) {
    return routeState.navigate(next, options);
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
    highlightedTransactionId = '';
    if (!signedIn) return;
    if (next === 'home') await loadHomeReviews();
    if (next === 'ledger') {
      ledgerDrillFilters = Object.fromEntries(new URLSearchParams(window.location.search));
      if (transactionId) await openTransaction(transactionId);
      else await loadLedger();
    }
    if (next === 'transaction') await loadTransactionDetail(transactionId);
    if (next === 'summary') await loadSummary();
    if (next === 'categories') await loadCategoryPlan();
    if (next === 'shared') await loadShared();
    if (next === 'accounts') { if (accountId) await loadAccountDetail(accountId); else await loadAccounts(); }
    if (next === 'connections') await loadPlaid();
    if (next === 'reviews') await loadReviews();
  }

  async function openTransaction(transactionId) {
    const rows = await api.transaction(transactionId);
    transactions = rows;
    highlightedTransactionId = transactionId;
    await tick();
    document.getElementById(`transaction-${transactionId}`)?.scrollIntoView({ block: 'center' });
  }

  async function loadLedger() {
    const query = new URLSearchParams(ledgerDrillFilters);
    if (search.trim()) query.set('query', search.trim());
    const data = await request(`/api/transactions?paged=true&limit=500&${query}`, { csrf });
    transactions = data.rows || data;
    recentUpdatedAt = new Date();
  }

  function openLedger(filters = {}) {
    return show('ledger', { filters });
  }

  function ledgerFilterDescription() {
    const labels = [];
    if (ledgerDrillFilters.start || ledgerDrillFilters.end) labels.push([ledgerDrillFilters.start, ledgerDrillFilters.end].filter(Boolean).join(' to '));
    if (ledgerDrillFilters.accountId) labels.push(itemName(accounts, ledgerDrillFilters.accountId));
    if (ledgerDrillFilters.categoryId) labels.push(itemName(categories, ledgerDrillFilters.categoryId));
    return labels.filter(Boolean).join(' · ');
  }

  async function loadTransactionDetail(transactionId) {
    transactionDetail = null;
    transactionDetailError = '';
    try {
      transactionDetail = (await api.transaction(transactionId))[0] || null;
      if (!transactionDetail) transactionDetailError = 'This transaction is no longer available.';
    } catch (error) {
      transactionDetailError = error.message || 'Could not load this transaction.';
    }
  }

  async function loadShared() {
    sharedData = await api.shared();
  }

  async function loadAccounts() {
    accountsError = '';
    try { accountsData = await api.accounts(); }
    catch (error) { accountsError = error.message || 'Could not load accounts.'; }
  }

  async function loadCategoryPlan() {
    categoryPlanError = '';
    categoryPlanData = null;
    try { categoryPlanData = await api.categoryPlan(categoryPlanMonth); }
    catch (error) { categoryPlanError = error.message || 'Could not load the category plan.'; }
  }

  async function loadAccountDetail(accountId) {
    accountDetail = null;
    accountDetailError = '';
    try {
      const { accounts: data, transactions: rows } = await api.account(accountId);
      const account = data.accounts.find((candidate) => candidate.id === accountId);
      if (!account) { accountDetailError = 'This account is no longer available.'; return; }
      accountDetail = { ...account, transactions: rows };
    } catch (error) { accountDetailError = error.message || 'Could not load this account.'; }
  }

  async function loadPlaid() { plaidError = ''; try { plaidData = await api.connections(); } catch (error) { plaidError = error.message; } }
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
  async function loadReviews() { reviewsError = ''; try { reviewsData = await api.reviews(reviewsStatus, reviewQuery); if (reviewsStatus === 'open' && !reviewQuery && reviewsData.length === 0) { const completed = await api.reviews('completed'); if (completed.some((row) => row.historical)) { reviewsStatus = 'completed'; reviewsData = completed; } } } catch (error) { reviewsError = error.message; } }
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
    try { reviewDetail = (await api.transaction(transactionId))[0] || null; if (!reviewDetail) reviewDetailError = 'The matched transaction is no longer available.'; }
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
    searchTimer = setTimeout(() => { void loadLedger(); }, 220);
  }
  async function searchTransactions() {
    await loadLedger();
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
    await loadLedger();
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
    const matches = (value, filter) => String(value || '').toLowerCase().includes(String(filter || '').trim().toLowerCase());
    const amountMatches = (row) => String(Math.abs(row.amountCents || 0) / 100).includes(String(tableFilters.amount || '').replace(/[^0-9.]/g, ''));
    return rows.filter((row) => matches(row.date, tableFilters.date) && matches(row.merchant, tableFilters.merchant) && matches(row.account, tableFilters.account) && matches(row.category, tableFilters.category) && amountMatches(row)).sort((left, right) => {
      const values = tableSort.key === 'amount' ? [left.amountCents || 0, right.amountCents || 0] : [String(left[tableSort.key] || '').toLowerCase(), String(right[tableSort.key] || '').toLowerCase()];
      const order = values[0] < values[1] ? -1 : values[0] > values[1] ? 1 : 0;
      return tableSort.direction === 'asc' ? order : -order;
    });
  }

  async function editTransaction(row, field = 'merchant', source = 'ledger') {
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
    if (source === 'account') await loadAccountDetail(routeAccountId);
    else {
      await loadLedger();
      await refreshSummaryAfterEdit();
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
    else await show('ledger');
    return true;
  }

  async function startReceiptItemSplit(row, result) {
    const saved = result.rows?.find((candidate) => candidate.clientId === row.clientId);
    const transaction = saved?.transactionId && boot?.transactions?.find((candidate) => candidate.id === saved.transactionId);
    if (!transaction) { await show('ledger'); return; }
    await show('ledger');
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
    hoveredMonth = null;
    let data = summaryCache.get(summaryPeriod);
    if (!data || force) { data = await api.summary(summaryPeriod, force); summaryCache.set(summaryPeriod, data); }
    summaryData = data; summaryUpdatedAt = new Date();
  }

  function chatContext() {
    const rows = view === 'ledger' ? transactions : [];
    const dates = rows.map((row) => row.date).filter(Boolean).sort();
    return {
      page: view === 'ledger' ? 'Ledger' : view,
      filters: view === 'ledger' ? { ...ledgerDrillFilters, ...(search ? { search } : {}) } : {},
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

      <div class="category-plan-link"><a href={pathForRoute('ledger')} class:active={view === 'ledger'} aria-current={view === 'ledger' ? 'page' : undefined} on:click={(event) => navigate(event, 'ledger')}>Ledger</a><a href={pathForRoute('categories')} class:active={view === 'categories'} aria-current={view === 'categories' ? 'page' : undefined} on:click={(event) => navigate(event, 'categories')}>Category plan</a></div>
      <RouteOutlet route={view}>
      {#if view === 'home'}
        <Inbox
          rows={homeReviews}
          total={homeReviewTotal}
          loading={homeReviewsLoading}
          error={homeReviewError}
          busyId={homeReviewBusyId}
          {categories}
          {accounts}
          {money}
          accountName={(row) => itemName(accounts, row.accountId) || row.account || 'Account pending'}
          pending={reviewPending}
          candidates={actualReviewCandidates}
          candidateLabel={reviewCandidateLabel}
          confirmLabel={reviewConfirmLabel}
          onPropose={proposeHomeReview}
          onConfirm={confirmHomeReview}
          onComplete={(row) => resolveReview(row, 'complete')}
          onLoadMore={loadMoreHomeReviews}
        />
      {:else if view === 'ledger'}
        <Ledger
          rows={transactions}
          bind:search
          {quick}
          {quickError}
          {accounts}
          {categories}
          {money}
          {hideAmounts}
          filteredBy={ledgerFilterDescription()}
          bind:filters={tableFilters}
          {filteredRows}
          {toggleSort}
          {sortIndicator}
          bind:editingId
          bind:edit
          bind:editError
          {savingEdit}
          bind:splittingId
          bind:splitMode
          bind:splitShares
          bind:splitItems
          {highlightedTransactionId}
          {purchaseGroupSelection}
          bind:purchaseGroupCategoryId
          bind:purchaseGroupComment
          {purchaseGroupError}
          {purchaseGroupBusy}
          {purchaseGroupActionId}
          onToggleAmounts={toggleAmounts}
          onRefresh={loadLedger}
          onAddQuickExpense={addQuickExpense}
          onSearch={queueSearch}
          onClearSearch={() => { search = ''; void loadLedger(); }}
          onClearFilters={() => show('ledger')}
          onGroupSelected={groupSelectedPurchases}
          onClearGroup={clearPurchaseGroupSelection}
          {canGroupPurchase}
          {togglePurchaseGroupSelection}
          {ungroupPurchaseGroup}
          {needsAttention}
          onEdit={editTransaction}
          onReviewLater={openReviewLater}
          onStartSplit={startSplit}
          onConfirmEdit={confirmEdit}
          onCancelEdit={cancelEdit}
          {splitOwner}
          {splitDirection}
          {splitPreview}
          onSetSplitMode={(mode) => splitMode = mode}
          onAddSplitPerson={addSplitPerson}
          onRemoveSplitPerson={removeSplitPerson}
          onAddSplitItem={addSplitItem}
          onRemoveSplitItem={removeSplitItem}
          onAddSplitItemShare={addSplitItemShare}
          onRemoveSplitItemShare={removeSplitItemShare}
          onCancelSplit={cancelSplit}
          {splitSummary}
        />
      {:else if view === 'transaction'}
        <TransactionRoute detail={transactionDetail} error={transactionDetailError} {money} {splitSharePercent} onBack={() => show('ledger')} onEdit={(detail) => { editTransaction(detail); show('home', { transactionId: detail.id }); }} />
      {:else if view === 'categories'}
        <CategoryPlan data={categoryPlanData} error={categoryPlanError} bind:month={categoryPlanMonth} {money} percent={categoryPlanPercent} onMonthChange={loadCategoryPlan} />
      {:else if view === 'summary'}
        <Summary
          data={summaryData}
          bind:period={summaryPeriod}
          updatedAt={summaryUpdatedAt}
          {hideAmounts}
          {money}
          {periodLabel}
          {categoryChart}
          {categoryGradient}
          {chartColors}
          {monthChart}
          {monthHeight}
          {monthLabel}
          {monthLongLabel}
          {categoryColor}
          {hoveredMonth}
          onHoverMonth={(row) => hoveredMonth = row}
          onPeriodChange={() => loadSummary()}
          onRefresh={() => loadSummary(true)}
          onToggleAmounts={toggleAmounts}
          onOpenLedger={openLedger}
        />
      {:else if view === 'accounts'}
        <Accounts
          accountId={routeAccountId}
          data={accountsData}
          error={accountsError}
          detail={accountDetail}
          detailError={accountDetailError}
          {money}
          onRefresh={() => routeAccountId ? loadAccountDetail(routeAccountId) : loadAccounts()}
          onOpenAccount={(accountId) => show('accounts', { accountId })}
          onBack={() => show('accounts')}
          {accounts}
          {categories}
          bind:filters={tableFilters}
          {filteredRows}
          {toggleSort}
          {sortIndicator}
          bind:editingId
          bind:edit
          bind:editError
          {savingEdit}
          bind:splittingId
          bind:splitMode
          bind:splitShares
          bind:splitItems
          onEdit={editTransaction}
          onReviewLater={openReviewLater}
          onStartSplit={startSplit}
          onConfirmEdit={confirmEdit}
          onCancelEdit={cancelEdit}
          {splitOwner}
          {splitDirection}
          {splitPreview}
          onSetSplitMode={(mode) => splitMode = mode}
          onAddSplitPerson={addSplitPerson}
          onRemoveSplitPerson={removeSplitPerson}
          onAddSplitItem={addSplitItem}
          onRemoveSplitItem={removeSplitItem}
          onAddSplitItemShare={addSplitItemShare}
          onRemoveSplitItemShare={removeSplitItemShare}
          onCancelSplit={cancelSplit}
          {splitSummary}
        />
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
        <Shared data={sharedData} {hideAmounts} {money} balanceLabel={balanceLabel} entryLabel={entryLabel} balancePercent={sharedBalancePercent} onToggleAmounts={toggleAmounts} onRefresh={loadShared} />
      {:else if view === 'add'}
        <section class="card"><h2>Review expenses</h2>{#if batch.length}<section class="batch">{#each batch as row, index (row.clientId)}<article class="receipt"><label>Merchant<input bind:value={row.merchant}></label><label>Amount<input bind:value={row.amount} inputmode="decimal"></label><label>Date<input bind:value={row.date} type="date"></label><Picker label="Paid from" items={accounts} bind:value={row.account} placeholder="Search accounts" /><Picker label="Category" items={categories} bind:value={row.category} placeholder="Search categories" /><label class="receipt-note notes-field">Notes<textarea bind:value={row.note} rows="2"></textarea><DictationButton bind:value={row.note} {csrf} /></label>{#if row.duplicates?.length}<label class="duplicate-choice">Likely duplicate <input bind:checked={row.duplicateAcknowledged} type="checkbox"> intentionally new</label>{/if}</article>{/each}</section><button on:click={saveBatch}>Save expenses</button>{#if quickError}<output class="error">{quickError}</output>{/if}{:else}<p class="muted">Use Check an expense to upload a receipt, or add one from Home.</p>{/if}</section>
      {:else if view === 'check'}
        <section class="card"><h2>Check an expense</h2><p>Upload a receipt or ask Chat when you only remember part of it.</p><form on:submit|preventDefault={extractReceipt}><input name="image" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" required><button>Read receipt</button>{#if quickError}<output class="error">{quickError}</output>{/if}</form><details><summary>Enter known details</summary><button on:click={addExpenseInChat}>Add in Chat</button></details></section>
      {/if}
      </RouteOutlet>
    </section>
    {#if editNotice}<aside class="edit-notice" role="status"><span>{editNotice.text}</span>{#if editNotice.transactionId}<button class="secondary" on:click={viewSavedTransaction}>View transaction</button>{/if}</aside>{/if}
    {#if reviewLaterTransaction}<button class="review-later-scrim" aria-label="Close review later" on:click={closeReviewLater}></button><dialog class="review-later-modal" open aria-modal="true" aria-labelledby="review-later-title"><button class="secondary review-later-close" type="button" on:click={closeReviewLater} aria-label="Close review later">×</button><span class="eyebrow">Review later</span><h2 id="review-later-title">{reviewLaterTransaction.merchant}</h2><p class="muted">{money(Math.abs(reviewLaterTransaction.amountCents))} · {reviewLaterTransaction.date}</p><form class="review-later-form" on:submit|preventDefault={saveReviewLater}><label for="review-later-note">Reminder<input id="review-later-note" bind:value={reviewLaterNote} placeholder="Waiting for repayment"></label><div><button disabled={reviewLaterBusy}>{reviewLaterBusy ? 'Saving…' : 'Save for later'}</button><button type="button" class="secondary" on:click={closeReviewLater}>Cancel</button></div></form></dialog>{/if}
    {#if receiptPreviewOpen && pendingReceiptPreview}<button class="receipt-preview-scrim" aria-label="Close receipt preview" on:click={() => receiptPreviewOpen = false}></button><dialog class="receipt-preview-modal" open aria-label="Receipt preview"><button class="secondary" on:click={() => receiptPreviewOpen = false} aria-label="Close receipt preview">×</button><img src={pendingReceiptPreview} alt="Receipt preview"></dialog>{/if}
    {#if chatOpen}<button class="chat-scrim" aria-label="Close chat" on:click={() => chatOpen = false}></button><section class="chat" aria-label="Borton chat"><header class="chat-header"><div><strong>Borton</strong><small>Private budget assistant</small></div><button class="chat-close" on:click={() => chatOpen = false} aria-label="Close chat">×</button></header><nav class="chat-tabs"><button class:active={chatTab === 'chat'} on:click={() => chatTab = 'chat'}>Chat</button><button class:active={chatTab === 'queue'} on:click={() => chatTab = 'queue'}>Activity{#if assistantJobs.filter((job) => ['queued', 'processing', 'retry'].includes(job.status)).length}<span>{assistantJobs.filter((job) => ['queued', 'processing', 'retry'].includes(job.status)).length}</span>{/if}</button></nav>{#if chatTab === 'chat'}<div class="messages">{#each [...assistantJobs].reverse() as job}<article class="chat-thread"><div class="message user">{job.text}</div>{#if job.status === 'complete'}<div class="message assistant">{job.response}</div>{:else}<small class:failed={job.status === 'failed'} class="message-status">{queueLabel(job)}</small>{/if}</article>{:else}<div class="chat-empty"><strong>Ask Borton anything</strong><span>It can check receipts, find duplicates, and stage bulk changes for confirmation.</span></div>{/each}</div>{#if quickError}<output class="error chat-error">{quickError}</output>{/if}{#if receiptLoading}<small class="chat-receipt-status">Reading receipt…</small>{/if}<form class="chat-composer" on:paste|capture={pasteChatReceipt} on:submit|preventDefault={submitChat}><input class="sr-only" bind:this={chatImageInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" on:change={extractChatReceipt}><div class:with-receipt={pendingReceipt} class="chat-input-wrap"><textarea id="chat-message" bind:value={chatText} rows="1" placeholder="Message Borton" on:keydown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submitChat(); } }}></textarea>{#if pendingReceipt}<div class="chat-attachment"><button class="receipt-thumb" type="button" on:click={() => receiptPreviewOpen = true} aria-label="Preview receipt"><img src={pendingReceiptPreview} alt="Receipt preview"></button><button class="secondary" type="button" on:click|stopPropagation={clearPendingReceipt} aria-label="Remove receipt" title="Remove receipt">×</button></div>{/if}</div><button type="button" class="chat-photo" on:click={() => chatImageInput?.click()} aria-label="Upload receipt photo" title="Upload receipt photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h4l1.5-2h5L16 7h4v12H4V7Z"/><circle cx="12" cy="13" r="3.5"/></svg></button><DictationButton bind:value={chatText} {csrf} /><button aria-label={pendingReceipt ? 'Read receipt' : 'Send message'} title={pendingReceipt ? 'Read receipt' : 'Send'} disabled={receiptLoading}>↑</button></form>{:else}<div class="message-activity">{#each assistantJobs as job}<article><div><strong>{job.status === 'complete' ? 'Delivered' : queueLabel(job)}</strong><small>{new Date(job.createdAt).toLocaleString()}</small></div><p>{job.text}</p>{#if job.response}<p class="activity-response">{job.response}</p>{/if}</article>{:else}<div class="chat-empty"><strong>No message activity yet</strong><span>Queued and completed web messages will appear here.</span></div>{/each}</div>{/if}</section>{/if}
        {#if view === 'reviews' && displayedReviews.length === 0}<section class="reviews-empty-state card"><div class="reviews-empty-icon">✓</div><div><span class="eyebrow">Reviews inbox</span><h2>All caught up</h2><p>New bank transactions and scanned receipts will land here before anything changes in Actual.</p></div><div class="reviews-empty-actions"><button on:click={auditHistoricalReviews} disabled={reviewAuditing}>{reviewAuditing ? 'Checking…' : 'Review past imports'}</button><button class="secondary" on:click={() => show('connections')}>Sync bank</button><label class="secondary receipt-upload">Upload receipts<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple disabled={reviewUploading} on:change={uploadReviewReceipts}></label></div></section>{/if}
  </main>
{/if}
