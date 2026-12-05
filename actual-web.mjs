import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { findLikelyDuplicates, isValidExpenseDate, withPayeeNames } from './receipt-utils.mjs';
import { withActualLock } from './actual-lock.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const JOURNAL_TTL = DAY_MS;
const unique = (rows) => [...new Map(rows.map((row) => [row.id, row])).values()];
const isExternalImport = (id) => typeof id === 'string' && id && !/^(?:borton-(?:web|split|receipt)-|bot-|agent-)/i.test(id);
const matchesQuery = (row, query) => {
  const terms = String(query || '').trim().match(/\S+/g) || [];
  const all = `${row.merchant} ${row.account} ${row.category} ${row.note}`.toLowerCase();
  return terms.every((term) => {
    const match = term.match(/^([a-z]+):(.*)$/i);
    if (!match) return all.includes(term.toLowerCase());
    const [, key, raw] = match; const value = raw.toLowerCase();
    if (!value) return all.includes(term.toLowerCase());
    if (key === 'merchant') return row.merchant.toLowerCase().includes(value);
    if (key === 'account') return row.account.toLowerCase().includes(value);
    if (key === 'category') return row.category.toLowerCase().includes(value);
    if (key === 'note') return row.note.toLowerCase().includes(value);
    if (key === 'after' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return row.date > value;
    if (key === 'before' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return row.date < value;
    if (key === 'amount') {
      const amount = value.match(/^(>=|<=|>|<|=)?(\d+(?:\.\d{1,2})?)$/);
      if (!amount) return all.includes(term.toLowerCase());
      const cents = Math.round(Number(amount[2]) * 100);
      return amount[1] === '>' ? row.amountCents > cents : amount[1] === '>=' ? row.amountCents >= cents : amount[1] === '<' ? row.amountCents < cents : amount[1] === '<=' ? row.amountCents <= cents : row.amountCents === cents;
    }
    return all.includes(term.toLowerCase());
  });
};
const operationKey = (kind, id) => `actual:${kind}:${id}`;
const validOperationId = (id) => {
  if (id == null) return randomUUID();
  if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw error('A valid operation ID is required.');
  return id;
};
const normalize = (row, payees, accounts, categories, owedAccountPerson) => {
  const splitTransactionIds = (row.subtransactions || []).map((line) => line.id).filter((id) => typeof id === 'string');
  const splitLines = (row.subtransactions || []).map((line) => {
    const categoryId = line.category || null;
    const transferAccount = payees.get(line.payee)?.transfer_acct;
    const account = accounts.get(transferAccount)?.name || '';
    const person = owedAccountPerson(account);
    return { id: line.id, amountCents: Math.abs(line.amount || 0), categoryId, category: categories.get(categoryId)?.name || '', ...(person ? { person, account } : {}) };
  });
  const splitCategoryIds = [...new Set((row.subtransactions || []).map((line) => line.category).filter(Boolean))];
  const categoryId = row.category || (splitCategoryIds.length === 1 ? splitCategoryIds[0] : null);
  const splitDetails = splitLines.filter((line) => line.person).map(({ person, account, amountCents }) => ({ person, account, amountCents, direction: 'they_owe_you' }));
  const debtAccount = accounts.get(row.account)?.name || '';
  const debtPerson = owedAccountPerson(debtAccount);
  return {
    id: row.id, date: String(row.date), amountCents: Math.abs(row.amount), merchant: payees.get(row.payee)?.name || row.payee_name || '',
    accountId: row.account, account: accounts.get(row.account)?.name || '', categoryId,
    category: categories.get(categoryId)?.name || '', note: row.notes || '', cleared: !!row.cleared, isExpense: row.amount < 0,
    ...(splitTransactionIds.length ? { splitTransactionIds, splitLines, splitWith: [...new Set(splitLines.map((line) => line.person).filter(Boolean))], ...(splitDetails.length ? { splitDetails } : {}) } : {}),
    ...(debtPerson ? { debt: { person: debtPerson, account: debtAccount, amountCents: Math.abs(row.amount), direction: row.amount >= 0 ? 'they_owe_you' : 'you_owe_them' } } : {}),
  };
};
const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const zonedDate = (time, timezone) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(time));
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value])); return `${value.year}-${value.month}-${value.day}`;
};
const monthEnd = (month) => `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate().toString().padStart(2, '0')}`;

export function createActualWeb({ api, dataDir, lockPath = path.join(dataDir, 'actual.lock'), currency = 'CAD', timezone = 'America/Toronto', owedAccountFormat = 'Owed by {name}', cardmap = {}, now = () => Date.now() } = {}) {
  if (!api || !dataDir) throw new Error('api and dataDir are required.');
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const journalPath = path.join(dataDir, 'web-request-journal.json');
  let lastSync = 0;
  let queue = Promise.resolve();
  const readJournal = () => { try { return JSON.parse(fs.readFileSync(journalPath, 'utf8')); } catch { return {}; } };
  const writeJournal = (journal) => { const tmp = `${journalPath}.tmp`; fs.writeFileSync(tmp, JSON.stringify(journal), { mode: 0o600 }); fs.renameSync(tmp, journalPath); };
  const implicitOperationId = (kind, stableId) => {
    const journal = readJournal(); const key = `actual:implicit:${kind}:${stableId}`;
    if (journal[key]?.operationId) return journal[key].operationId;
    const operationId = randomUUID(); journal[key] = { at: now(), operationId }; writeJournal(journal); return operationId;
  };
  const getOperation = (operationId, kind) => readJournal()[operationKey(kind, operationId)];
  const beginOperation = (operationId, kind, request) => {
    const journal = readJournal(); const key = operationKey(kind, operationId); const fingerprint = JSON.stringify(request);
    if (journal[key]) {
      if (journal[key].fingerprint !== fingerprint) throw error('An operation ID cannot be reused for different review details.');
      return journal[key];
    }
    const operation = { at: now(), fingerprint, status: 'in_progress' };
    journal[key] = operation; writeJournal(journal); return operation;
  };
  const saveOperation = (operationId, kind, fields) => {
    const journal = readJournal(); const key = operationKey(kind, operationId);
    const operation = { ...journal[key], ...fields, at: now() };
    journal[key] = operation; writeJournal(journal); return operation;
  };
  const runExclusive = (work) => {
    const guarded = () => withActualLock(lockPath, work);
    const next = queue.then(guarded, guarded); queue = next.catch(() => {}); return next;
  };
  const owedAccountPerson = (name = '') => {
    const [prefix, suffix = ''] = owedAccountFormat.split('{name}');
    if (!owedAccountFormat.includes('{name}') || !name.startsWith(prefix) || !name.endsWith(suffix)) return '';
    return name.slice(prefix.length, suffix ? -suffix.length : undefined).trim();
  };
  const owedAccountName = (person) => owedAccountFormat.replace('{name}', person);
  const accountOwner = (name = '') => {
    const owners = cardmap.owners || {};
    const key = Object.keys(owners).find((candidate) => candidate.toLowerCase() === String(name).toLowerCase());
    if (key) return String(owners[key] || '').trim();
    return String(name).match(/^(.+?)(?:'s|s)\s+\S/i)?.[1].trim() || '';
  };
  async function sync(force = false) {
    if (force || now() - lastSync > 15_000) { await api.sync(); lastSync = now(); }
  }
  const purchaseGroupsPath = path.join(dataDir, 'purchase-groups.json');
  const readPurchaseGroups = () => {
    if (!fs.existsSync(purchaseGroupsPath)) return { version: 1, groups: [] };
    let state;
    try { state = JSON.parse(fs.readFileSync(purchaseGroupsPath, 'utf8')); }
    catch { throw error('Unreadable purchase groups; preserve the file before recovery.', 500); }
    if (state?.version !== 1 || !Array.isArray(state.groups)) throw error('Unreadable purchase groups; preserve the file before recovery.', 500);
    const groupIds = new Set(); const transactionIds = new Set();
    for (const group of state.groups) {
      if (typeof group?.id !== 'string' || !group.id || groupIds.has(group.id) || typeof group.comment !== 'string' || !group.comment.trim() || group.comment.length > 1000 || !Number.isFinite(group.createdAt) || !Array.isArray(group.transactionIds) || group.transactionIds.length < 2 || group.transactionIds.length > 50) throw error('Unreadable purchase groups; preserve the file before recovery.', 500);
      groupIds.add(group.id);
      for (const id of group.transactionIds) {
        if (typeof id !== 'string' || !id || transactionIds.has(id)) throw error('Unreadable purchase groups; preserve the file before recovery.', 500);
        transactionIds.add(id);
      }
    }
    return state;
  };
  const writePurchaseGroups = (state) => {
    const temporary = `${purchaseGroupsPath}.tmp`; const fd = fs.openSync(temporary, 'w', 0o600);
    try { fs.fchmodSync(fd, 0o600); fs.writeFileSync(fd, JSON.stringify(state)); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temporary, purchaseGroupsPath);
  };
  const rowsWithPurchaseGroups = (rows) => {
    const grouped = new Map();
    for (const group of readPurchaseGroups().groups) {
      const purchaseGroup = { id: group.id, comment: group.comment, transactionIds: group.transactionIds };
      for (const id of group.transactionIds) grouped.set(id, purchaseGroup);
    }
    return rows.map((row) => {
      const purchaseGroup = grouped.get(row.id);
      return purchaseGroup ? { ...row, purchaseGroup } : row;
    });
  };
  const itemSplitsPath = path.join(dataDir, 'item-splits.json');
  const itemSplitError = () => error('Unreadable item allocations; preserve the file before recovery.', 500);
  const cleanItemSplit = (items, totalCents) => {
    if (!Array.isArray(items) || !items.length || items.length > 50) throw error('Add between 1 and 50 items.');
    const cleaned = items.map((item) => {
      const label = String(item?.label || '').trim();
      const amountCents = Number(item?.amountCents);
      if (!label || label.length > 160 || !Number.isSafeInteger(amountCents) || amountCents <= 0 || !Array.isArray(item?.shares) || item.shares.length > 20) throw error('Enter a name, amount, and valid shares for every item.');
      const shares = item.shares.map((share) => ({ person: String(share?.person || '').trim(), amountCents: Number(share?.amountCents) })).filter((share) => share.person || share.amountCents);
      if (shares.some((share) => !share.person || share.person.length > 80 || !Number.isSafeInteger(share.amountCents) || share.amountCents <= 0) || new Set(shares.map((share) => share.person.toLowerCase())).size !== shares.length || shares.reduce((sum, share) => sum + share.amountCents, 0) > amountCents) throw error('Item shares cannot exceed the item amount.');
      return { label, amountCents, shares };
    });
    if (cleaned.reduce((sum, item) => sum + item.amountCents, 0) !== totalCents) throw error('Item amounts must equal the expense total.');
    return { items: cleaned };
  };
  const readItemSplits = () => {
    if (!fs.existsSync(itemSplitsPath)) return { version: 1, splits: [] };
    let state;
    try { state = JSON.parse(fs.readFileSync(itemSplitsPath, 'utf8')); }
    catch { throw itemSplitError(); }
    if (state?.version !== 1 || !Array.isArray(state.splits)) throw itemSplitError();
    const transactionIds = new Set();
    for (const split of state.splits) {
      if (typeof split?.transactionId !== 'string' || !split.transactionId || transactionIds.has(split.transactionId)) throw itemSplitError();
      transactionIds.add(split.transactionId);
      try { cleanItemSplit(split.items, split.items.reduce((sum, item) => sum + Number(item?.amountCents || 0), 0)); }
      catch { throw itemSplitError(); }
    }
    return state;
  };
  const writeItemSplits = (state) => {
    const temporary = `${itemSplitsPath}.tmp`; const fd = fs.openSync(temporary, 'w', 0o600);
    try { fs.fchmodSync(fd, 0o600); fs.writeFileSync(fd, JSON.stringify(state)); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temporary, itemSplitsPath);
  };
  const rowsWithItemSplits = (rows) => {
    const splits = new Map(readItemSplits().splits.map((split) => [split.transactionId, { items: split.items }]));
    return rows.map((row) => splits.has(row.id) ? { ...row, itemSplit: splits.get(row.id) } : row);
  };
  async function maps() {
    const [allAccounts, visible, hidden, payeeRows] = await Promise.all([api.getAccounts(), api.getCategories(), api.getCategories({ hidden: true }), api.getPayees()]);
    const accounts = new Map(allAccounts.map((row) => [row.id, row]));
    const categories = new Map(unique([...visible, ...hidden]).map((row) => [row.id, row]));
    const payees = new Map(payeeRows.map((row) => [row.id, row]));
    return { accounts, categories, payees, payeeRows };
  }
  async function findImportedTransaction(importedId, accounts) {
    for (const account of accounts.values()) {
      const found = (await api.getTransactions(account.id, '1900-01-01', '2099-12-31')).find((row) => row.imported_id === importedId);
      if (found) return found;
    }
    return null;
  }
  async function updateChecked(id, fields) {
    const result = await api.updateTransaction(id, fields);
    if (Array.isArray(result) && !result.length) throw error('Actual could not update this transaction.');
  }
  async function owedAccount(person) {
    const name = owedAccountName(person);
    let current = await maps();
    let account = [...current.accounts.values()].find((row) => row.name.toLowerCase() === name.toLowerCase());
    if (!account) {
      await api.createAccount({ name, offbudget: false }, 0);
      await api.sync(); lastSync = now();
      current = await maps();
      account = [...current.accounts.values()].find((row) => row.name.toLowerCase() === name.toLowerCase());
    }
    if (!account) throw error(`Could not create ${name}.`);
    return { account, maps: current };
  }
  async function transactions({ start, end, transactionId, query = '', limit = 50, offset = 0, categoryId, accountId, includeClosed = false, paged = false, force = false } = {}) {
    const rangeStart = start || (transactionId ? '1900-01-01' : zonedDate(now() - 89 * DAY_MS, timezone));
    const rangeEnd = end || zonedDate(now(), timezone);
    await sync(force); const { accounts, categories, payees } = await maps(); const rows = [];
    for (const account of accounts.values()) {
      if (account.closed && !includeClosed) continue;
      if (accountId && account.id !== accountId) continue;
      rows.push(...await api.getTransactions(account.id, rangeStart, rangeEnd));
    }
    const normalized = unique(rows).filter((row) => !row.transfer_id && !payees.get(row.payee)?.transfer_acct)
      .map((row) => normalize(row, payees, accounts, categories, owedAccountPerson));
    const linkedDebtIds = new Set();
    for (const debtRow of normalized.filter((row) => row.debt)) {
      const { person } = debtRow.debt;
      const source = normalized.find((row) => row.id !== debtRow.id && accountOwner(row.account) === person && row.date === debtRow.date && row.merchant === debtRow.merchant && row.note.includes(`${person} paid`) && debtRow.note.includes(`your share — ${person} paid`));
      if (source) { source.sharedDebt = debtRow.debt; linkedDebtIds.add(debtRow.id); }
    }
    const filtered = normalized.filter((row) => !linkedDebtIds.has(row.id))
      .filter((row) => !transactionId || row.id === transactionId)
      .filter((row) => !categoryId || (categoryId === '__uncategorized__' ? !row.categoryId : row.categoryId === categoryId))
      .filter((row) => matchesQuery(row, query))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const startAt = Math.max(Number(offset) || 0, 0);
    const requestedLimit = Number(limit);
    const page = requestedLimit === 0 ? filtered.slice(startAt) : filtered.slice(startAt, startAt + Math.min(requestedLimit || 50, 5000));
    const grouped = rowsWithItemSplits(rowsWithPurchaseGroups(page));
    return paged ? { rows: grouped, total: filtered.length } : grouped;
  }
  const breakdown = (rows, field, filters) => [...rows.reduce((groups, row) => {
    const id = field === 'category' ? row.categoryId || 'uncategorized' : field === 'account' ? row.accountId : row.date.slice(0, 7);
    const name = field === 'month' ? id : row[field] || 'Uncategorized'; const current = groups.get(id) || { id, name, amountCents: 0, count: 0, filters: field === 'month' ? { start: `${id}-01`, end: monthEnd(id) } : { ...filters, [field === 'category' ? 'categoryId' : 'accountId']: field === 'category' && !row.categoryId ? '__uncategorized__' : row[`${field}Id`] || null } };
    current.amountCents += row.amountCents; current.count += 1; groups.set(id, current); return groups;
  }, new Map()).values()].sort((a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name));
  async function duplicateRows({ merchant, amountCents, date, accountId }) {
    await sync(); const { accounts, categories, payees } = await maps();
    const start = new Date(Date.parse(`${date}T12:00:00Z`) - 5 * DAY_MS).toISOString().slice(0, 10);
    const end = new Date(Date.parse(`${date}T12:00:00Z`) + 5 * DAY_MS).toISOString().slice(0, 10);
    const raw = [];
    for (const account of accounts.values()) if (!account.closed && (!accountId || account.id === accountId)) raw.push(...await api.getTransactions(account.id, start, end));
    const rows = unique(raw).filter((row) => !row.transfer_id && !payees.get(row.payee)?.transfer_acct).map((row) => normalize(row, payees, accounts, categories, owedAccountPerson));
    const candidates = rows.map((row) => ({ id: row.id, date: row.date, amount: -row.amountCents, payee_name: row.merchant }));
    return findLikelyDuplicates(candidates, { merchant, total: amountCents / 100, date }).map((match) => rows.find((row) => row.id === match.id));
  }
  async function validateRows(rows = []) {
    if (!Array.isArray(rows) || rows.length > 50) throw error('Submit between 1 and 50 rows.');
    const { accounts, categories } = await maps();
    return Promise.all(rows.map(async (row) => {
      const valid = row && typeof row.clientId === 'string' && String(row.merchant || '').trim() && Number.isSafeInteger(row.amountCents) && row.amountCents > 0 && isValidExpenseDate(row.date) && accounts.get(row.accountId) && !accounts.get(row.accountId).closed && categories.has(row.categoryId);
      if (!valid) return { ...row, status: 'invalid', duplicates: [] };
      const duplicates = await duplicateRows(row);
      return { ...row, merchant: String(row.merchant).trim(), note: String(row.note || '').trim(), status: duplicates.length && !row.duplicateAcknowledged ? 'check_required' : 'ready', duplicates };
    }));
  }
  async function applySplitTransaction(input = {}) {
    const { id, accountId, date, person, mode = 'equal', shares } = input;
    if (typeof id !== 'string' || !id || typeof accountId !== 'string' || !accountId || !isValidExpenseDate(date, zonedDate(now(), timezone))) throw error('Choose a valid transaction to split.');
    if (!['equal', 'amount', 'percent'].includes(mode)) throw error('Choose Equal, Amount, or %.');
    const operationId = input.operationId == null ? implicitOperationId('split', JSON.stringify([accountId, id])) : validOperationId(input.operationId);
    const hasCategory = Object.hasOwn(input, 'categoryId');
    const hasNote = Object.hasOwn(input, 'note');
    const request = { id, accountId, date, person: person || null, mode, shares: shares || null, items: input.items || null, hasCategory, categoryId: hasCategory ? input.categoryId : null, hasNote, note: hasNote ? input.note : null };
    const operation = beginOperation(operationId, 'split', request);
    if (operation.result) return operation.result;
    await sync();
    let plan = operation.plan;
    if (!plan) {
      const current = await maps();
      const sourceAccount = current.accounts.get(accountId);
      if (!sourceAccount || sourceAccount.closed || owedAccountPerson(sourceAccount.name)) throw error('Choose a regular expense account to split.');
      const owner = accountOwner(sourceAccount.name);
      const raw = (await api.getTransactions(accountId, date, date)).find((row) => row.id === id);
      if (!raw || raw.amount >= 0 || raw.parent_id) throw error('Choose an expense to split.');
      const childCategories = [...new Set((raw.subtransactions || []).map((line) => line.category).filter(Boolean))];
      if ((raw.subtransactions || []).length && childCategories.length !== 1) throw error('This transaction has multiple category allocations and cannot be converted to one shared expense.');
      const category = hasCategory ? current.categories.get(String(input.categoryId || '')) : null;
      if (hasCategory && (!category || category.hidden || category.is_income)) throw error('Choose a valid expense category.');
      const sourceCategoryId = hasCategory ? category.id : raw.category || childCategories[0] || null;
      const note = hasNote ? String(input.note ?? '').trim() : String(raw.notes || '');
      const amountCents = Math.abs(raw.amount);
      const itemSplit = input.items == null ? null : cleanItemSplit(input.items, amountCents);
      if (itemSplit && owner) throw error('Itemized splits need an expense paid from your own account.');
      const itemShares = itemSplit ? [...itemSplit.items.flatMap((item) => item.shares).reduce((totals, share) => totals.set(share.person.toLowerCase(), { person: share.person, value: (totals.get(share.person.toLowerCase())?.value || 0) + share.amountCents / 100 }), new Map()).values()] : [];
      const entries = itemSplit ? itemShares : Array.isArray(shares) && shares.length ? shares : person ? [{ person, value: null }] : [];
      const allocationMode = itemSplit ? 'amount' : mode;
      const namedShares = entries.map((entry) => ({ person: String(entry?.person || '').trim(), value: entry?.value })).filter((entry) => entry.person);
      const shareCents = (value) => {
        const number = Number(value);
        if (!Number.isFinite(number) || number <= 0) throw error('Enter a positive share for each person.');
        return allocationMode === 'amount' ? Math.round(number * 100) : Math.round(amountCents * number / 100);
      };
      const resolveAmounts = (people, includeYou) => {
        if (!people.length || people.length > 20 || new Set(people.map((entry) => entry.person.toLowerCase())).size !== people.length) throw error('Give each split a unique person.');
        if (allocationMode === 'equal') {
          const each = Math.round(amountCents / (people.length + (includeYou ? 1 : 0)));
          return people.map((entry) => ({ ...entry, amountCents: each }));
        }
        return people.map((entry) => {
          if (allocationMode === 'percent' && Number(entry.value) > 100) throw error('A percentage cannot exceed 100%.');
          return { ...entry, amountCents: shareCents(entry.value) };
        });
      };
      const importedId = raw.imported_id || `borton-split-${operationId}`;
      const debtRows = [];
      let mainRow; let result;
      if (owner) {
        const selected = entries[0] || { value: null };
        const myShareCents = allocationMode === 'equal' ? Math.round(amountCents / 2) : shareCents(selected.value);
        if (myShareCents > amountCents) throw error('Your share cannot exceed the transaction total.');
        const { account: debtAccount } = await owedAccount(owner);
        mainRow = { account: accountId, date: String(raw.date), amount: -amountCents, payee: raw.payee, notes: [note, `${owner} paid`].filter(Boolean).join(' · '), category: sourceCategoryId, cleared: !!raw.cleared, reconciled: !!raw.reconciled, imported_id: importedId };
        debtRows.push({ account: debtAccount.id, row: { account: debtAccount.id, date: String(raw.date), amount: -myShareCents, payee: raw.payee, notes: [note, `your share — ${owner} paid`].filter(Boolean).join(' · '), category: sourceCategoryId, cleared: false, reconciled: false, imported_id: `borton-split-debt-${operationId}` } });
        result = { direction: 'you_owe_them', person: owner, shares: [{ person: owner, account: debtAccount.name, amountCents: myShareCents }] };
      } else {
        const parts = resolveAmounts(namedShares, true);
        const totalSharedCents = parts.reduce((total, entry) => total + entry.amountCents, 0);
        const myShareCents = amountCents - totalSharedCents;
        if (myShareCents <= 0) throw error('Leave an amount for your share.');
        const resolved = [];
        for (const part of parts) {
          const owed = await owedAccount(part.person);
          const transferPayee = owed.maps.payeeRows.find((row) => row.transfer_acct === owed.account.id);
          if (!transferPayee) throw error(`Could not find the transfer payee for ${owed.account.name}.`);
          resolved.push({ ...part, account: owed.account.name, transferPayee: transferPayee.id });
        }
        mainRow = { account: accountId, date: String(raw.date), amount: -amountCents, payee: raw.payee, notes: note, cleared: !!raw.cleared, reconciled: !!raw.reconciled, imported_id: importedId, subtransactions: [
          { amount: -myShareCents, category: sourceCategoryId, notes: 'your share' },
          ...resolved.map((part) => ({ amount: -part.amountCents, payee: part.transferPayee, notes: `owed by ${part.person}` })),
        ] };
        result = { direction: 'they_owe_you', person: resolved[0]?.person || '', shares: resolved.map(({ person: name, account: accountName, amountCents: value }) => ({ person: name, account: accountName, amountCents: value })) };
      }
      plan = { sourceId: id, accountId, date: String(raw.date), importedId, mainRow, debtRows, result, itemSplit };
      saveOperation(operationId, 'split', { plan, stage: 'planned' });
    }
    const findMain = async () => (await api.getTransactions(plan.accountId, '1900-01-01', '2099-12-31')).find((row) => row.imported_id === plan.importedId && row.id !== plan.sourceId);
    let main = await findMain();
    if (!main) {
      const source = (await api.getTransactions(plan.accountId, '1900-01-01', '2099-12-31')).find((row) => row.id === plan.sourceId);
      if (source) {
        saveOperation(operationId, 'split', { stage: 'deleting_source' });
        await api.deleteTransaction(plan.sourceId);
        saveOperation(operationId, 'split', { stage: 'source_deleted' });
      }
      if (!(main = await findMain())) {
        saveOperation(operationId, 'split', { stage: 'writing_main' });
        await api.addTransactions(plan.accountId, [plan.mainRow], { runTransfers: true });
        saveOperation(operationId, 'split', { stage: 'main_written' });
        await api.sync(); lastSync = now();
        main = await findMain();
      }
    }
    if (!main) throw error('Could not find the replacement transaction.');
    for (let index = 0; index < plan.debtRows.length; index += 1) {
      const debt = plan.debtRows[index];
      const exists = (await api.getTransactions(debt.account, '1900-01-01', '2099-12-31')).some((row) => row.imported_id === debt.row.imported_id);
      if (exists) continue;
      saveOperation(operationId, 'split', { stage: 'writing_debt', debtIndex: index });
      await api.addTransactions(debt.account, [debt.row], { runTransfers: true });
      saveOperation(operationId, 'split', { stage: 'debt_written', debtIndex: index });
    }
    await api.sync(); lastSync = now();
    main = await findMain();
    if (!main) throw error('Could not find the replacement transaction.');
    if (plan.itemSplit) {
      const state = readItemSplits();
      state.splits = [...state.splits.filter((split) => split.transactionId !== main.id), { transactionId: main.id, ...plan.itemSplit }];
      writeItemSplits(state);
    }
    const completed = { status: 'complete', transactionId: main.id, ...plan.result };
    saveOperation(operationId, 'split', { status: 'complete', result: completed });
    return completed;
  }
  async function splitReviewTarget({ operationId, kind, operation, targetId, accountId, date, split, categoryId, hasNote, note }) {
    const current = getOperation(operationId, kind) || operation;
    const progress = getOperation(operationId, 'split');
    const id = current.splitTargetId || targetId || progress?.plan?.sourceId;
    const targetAccountId = current.splitAccountId || accountId || progress?.plan?.accountId;
    const targetDate = current.splitDate || date || progress?.plan?.date;
    if (!id || !targetAccountId || !targetDate) throw error('Could not resume the reviewed split.');
    if (!current.splitTargetId) saveOperation(operationId, kind, { splitTargetId: id, splitAccountId: targetAccountId, splitDate: targetDate });
    return applySplitTransaction({ id, accountId: targetAccountId, date: targetDate, operationId, mode: split.mode, shares: split.shares, ...(categoryId !== undefined ? { categoryId } : {}), ...(hasNote ? { note } : {}) });
  }
  return {
    runExclusive,
    async bootstrap() {
      const [{ accounts, categories }, rows] = await Promise.all([maps(), transactions({})]);
      return { currency, syncedAt: new Date(lastSync).toISOString(), accounts: [...accounts.values()].filter((row) => !row.closed).map((row) => ({ id: row.id, name: row.name, owner: accountOwner(row.name) || null })), categories: [...categories.values()].filter((row) => !row.hidden && !row.is_income).map((row) => ({ id: row.id, name: row.name })), transactions: rows };
    },
    async accounts() {
      await sync();
      const { accounts } = await maps();
      const visible = [...accounts.values()].filter((row) => !row.closed);
      return {
        accounts: await Promise.all(visible.map(async (row) => ({
          id: row.id,
          name: row.name,
          owner: accountOwner(row.name) || null,
          onBudget: !row.offbudget,
          balanceCents: await api.getAccountBalance(row.id),
        }))),
      };
    },
    findTransactions: transactions,
    async reviewCandidates({ accountId, date } = {}) {
      if (typeof accountId !== 'string' || !accountId || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return [];
      await sync(); const { accounts, payees } = await maps();
      const account = accounts.get(accountId); if (!account || account.closed) return [];
      const center = Date.parse(`${date}T12:00:00Z`); if (!Number.isFinite(center)) return [];
      const start = new Date(center - 21 * DAY_MS).toISOString().slice(0, 10);
      const end = new Date(center + 21 * DAY_MS).toISOString().slice(0, 10);
      return (await api.getTransactions(accountId, start, end))
        .filter((row) => !row.transfer_id && !payees.get(row.payee)?.transfer_acct)
        .map((row) => ({ id: row.id, accountId, date: String(row.date), amountCents: row.amount, merchant: payees.get(row.payee)?.name || row.payee_name || '', importedId: row.imported_id || '' }));
    },
    async importedMatches(rows = []) {
      return runExclusive(async () => {
        if (!Array.isArray(rows) || rows.length > 500) throw error('Invalid historical import audit.');
        await sync(); const { accounts } = await maps(); const matches = [];
        const byAccount = new Map();
        for (const row of rows) if (row?.importedId && accounts.has(row.accountId) && !accounts.get(row.accountId).closed && /^\d{4}-\d{2}-\d{2}$/.test(row.date || '')) {
          const group = byAccount.get(row.accountId) || []; group.push(row); byAccount.set(row.accountId, group);
        }
        for (const [accountId, group] of byAccount) {
          const wanted = new Map(group.map((row) => [row.importedId, row])); const dates = group.map((row) => row.date).sort();
          const existing = await api.getTransactions(accountId, dates[0], dates.at(-1));
          for (const transaction of existing) if (wanted.has(transaction.imported_id)) matches.push({ ...wanted.get(transaction.imported_id), transactionId: transaction.id });
        }
        return matches;
      });
    },
    async shared() {
      await sync(); const { accounts, payees } = await maps();
      const people = [];
      for (const account of accounts.values()) {
        const name = owedAccountPerson(account.name);
        if (!name) continue;
        const rows = (await api.getTransactions(account.id, '1900-01-01', '2099-12-31')).sort((left, right) => String(left.date).localeCompare(String(right.date)) || String(left.id).localeCompare(String(right.id)));
        const balanceCents = await api.getAccountBalance(account.id);
        let runningBalanceCents = balanceCents - rows.reduce((total, row) => total + row.amount, 0);
        const entries = rows.map((row) => {
          runningBalanceCents += row.amount;
          return { id: row.id, date: String(row.date), merchant: payees.get(row.payee)?.name || row.payee_name || '', note: row.notes || '', amountCents: Math.abs(row.amount), direction: row.amount >= 0 ? 'they_owe_you' : 'you_owe_them', runningBalanceCents };
        }).reverse();
        people.push({ id: account.id, name, balanceCents, direction: balanceCents >= 0 ? 'they_owe_you' : 'you_owe_them', entries });
      }
      return { people: people.sort((left, right) => Math.abs(right.balanceCents) - Math.abs(left.balanceCents) || left.name.localeCompare(right.name)) };
    },
    async summary({ period, days = 90, force = false } = {}) {
      const range = period === 'all' ? null : Math.min(Math.max(Number(period || days) || 90, 1), 365);
      const end = zonedDate(now(), timezone); const start = range ? zonedDate(now() - (range - 1) * DAY_MS, timezone) : '1900-01-01';
      const rows = (await transactions({ start, end, limit: 0, includeClosed: !range, force })).filter((row) => row.isExpense);
      const filters = { start, end };
      const byMonth = breakdown(rows, 'month', filters);
      const monthCategories = byMonth.map((month) => ({
        ...month,
        categories: breakdown(rows.filter((row) => row.date.startsWith(month.name)), 'category', month.filters),
      }));
      return { period: range ? String(range) : 'all', start, end, totalCents: rows.reduce((total, row) => total + row.amountCents, 0), count: rows.length, byCategory: breakdown(rows, 'category', filters), byAccount: breakdown(rows, 'account', filters), byMonth, monthCategories };
    },
    async categoryPlan({ month } = {}) {
      if (!/^\d{4}-\d{2}$/.test(month || '')) throw error('Choose a valid budget month.');
      await sync();
      const [budget, rows] = await Promise.all([
        api.getBudgetMonth(month),
        transactions({ start: `${month}-01`, end: monthEnd(month), limit: 0 }),
      ]);
      const spent = new Map(rows.reduce((totals, row) => totals.set(row.categoryId, (totals.get(row.categoryId) || 0) + row.amountCents), new Map()));
      const categories = (budget.categoryGroups || []).flatMap((group) => (group.categories || [])
        .filter((category) => !category.is_income && !category.hidden)
        .map((category) => {
          const budgetedCents = Number(category.budgeted) || 0;
          const spentCents = spent.get(category.id) || 0;
          return { id: category.id, name: category.name, group: group.name || 'Uncategorized', budgetedCents, spentCents, remainingCents: budgetedCents - spentCents };
        }));
      return { month, categories: categories.sort((left, right) => left.group.localeCompare(right.group) || left.name.localeCompare(right.name)) };
    },
    checkDuplicates: duplicateRows,
    async validateBatch({ rows }) { return { rows: await validateRows(rows) }; },
    importTransactions(rows = []) {
      return runExclusive(async () => {
        if (!Array.isArray(rows) || rows.length > 500) throw error('Invalid Plaid import.');
        await sync();
        const { accounts, payeeRows } = await maps();
        const payeesByName = new Map(payeeRows.map((payee) => [payee.name.toLowerCase(), payee]));
        const payee = async (name) => {
          const key = name.toLowerCase(); let found = payeesByName.get(key);
          if (!found) { found = { id: await api.createPayee({ name }), name }; payeesByName.set(key, found); }
          return found;
        };
        let added = 0; let modified = 0;
        for (const row of rows) {
          if (!row || !accounts.get(row.accountId) || accounts.get(row.accountId).closed || !isValidExpenseDate(row.date) || !Number.isSafeInteger(row.amountCents) || !row.importedId || !row.merchant) continue;
          const existing = (await api.getTransactions(row.accountId, '1900-01-01', '2099-12-31')).find((transaction) => transaction.imported_id === row.importedId);
          const foundPayee = await payee(String(row.merchant).trim());
          if (existing) {
            if (row.modified && !existing.reconciled) { await api.updateTransaction(existing.id, { date: row.date, amount: row.amountCents, payee: foundPayee.id, cleared: true }); modified += 1; }
            continue;
          }
          await api.addTransactions(row.accountId, [{ account: row.accountId, date: row.date, amount: row.amountCents, payee: foundPayee.id, cleared: true, imported_id: row.importedId }], { runTransfers: true }); added += 1;
        }
        await api.sync(); lastSync = now();
        return { added, modified };
      });
    },
    applyReview(review = {}) {
      return runExclusive(async () => {
        const resolution = review.resolution || {}; const action = resolution.action;
        if (!['merge', 'import', 'ignore'].includes(action) || typeof review.importedId !== 'string' || !review.importedId) throw error('Choose a valid review decision.');
        if (action === 'ignore') return { status: 'complete', transactionId: null };
        if (resolution.split != null && (typeof resolution.split !== 'object' || Array.isArray(resolution.split))) throw error('Choose a valid split.');
        const operationId = review.operationId == null && resolution.split ? implicitOperationId('review', review.importedId) : validOperationId(review.operationId);
        const hasCategory = Object.hasOwn(resolution, 'categoryId');
        const hasNote = Object.hasOwn(resolution, 'note');
        const request = { action, importedId: review.importedId, accountId: review.accountId, transactionId: resolution.transactionId || null, date: review.date, amountCents: review.amountCents, merchant: review.merchant, categoryId: hasCategory ? resolution.categoryId : null, hasNote, note: hasNote ? resolution.note : null, split: resolution.split || null };
        const operation = beginOperation(operationId, 'review', request);
        if (operation.result) return operation.result;
        await sync();
        const { accounts, categories, payeeRows } = await maps();
        const account = accounts.get(review.accountId);
        if (!account || account.closed) throw error('Choose a valid account.');
        const category = hasCategory || action === 'import' ? categories.get(String(resolution.categoryId || '')) : null;
        if ((action === 'import' || hasCategory) && (!category || category.hidden || category.is_income)) throw error('Choose a valid expense category.');
        let transactionIdResult;
        if (action === 'merge') {
          const transactionId = String(resolution.transactionId || '');
          const found = (await api.getTransactions(account.id, '1900-01-01', '2099-12-31')).find((row) => row.id === transactionId);
          if (!found && resolution.split && operation.splitTargetId) {
            const splitResult = await splitReviewTarget({ operationId, kind: 'review', operation, accountId: account.id, split: resolution.split, categoryId: hasCategory ? category.id : undefined, hasNote, note: String(resolution.note ?? '').trim() });
            const result = { status: 'complete', transactionId: splitResult.transactionId };
            saveOperation(operationId, 'review', { status: 'complete', result });
            return result;
          }
          if (!found) throw error('Choose a transaction in the same account.');
          const fields = { imported_id: review.importedId, cleared: true };
          if (hasCategory) fields.category = category.id;
          if (hasNote) fields.notes = String(resolution.note ?? '').trim();
          if (!Object.entries(fields).every(([key, value]) => found[key] === value)) await updateChecked(found.id, fields);
          saveOperation(operationId, 'review', { stage: 'metadata' });
          transactionIdResult = found.id;
          if (resolution.split) {
            const splitResult = await splitReviewTarget({ operationId, kind: 'review', operation, targetId: found.id, accountId: account.id, date: String(found.date), split: resolution.split, categoryId: hasCategory ? category.id : undefined, hasNote, note: String(resolution.note ?? '').trim() });
            transactionIdResult = splitResult.transactionId;
          }
        } else {
          if (!isValidExpenseDate(review.date) || !Number.isSafeInteger(review.amountCents) || !String(review.merchant || '').trim()) throw error('Review transaction details are invalid.');
          let created = await findImportedTransaction(review.importedId, accounts);
          if (created && created.account !== account.id) throw error('That imported transaction is already linked to another account.');
          if (!created && !(resolution.split && operation.splitTargetId)) {
            const name = String(review.merchant).trim(); let payee = payeeRows.find((row) => row.name.toLowerCase() === name.toLowerCase());
            if (!payee) payee = { id: await api.createPayee({ name }), name };
            saveOperation(operationId, 'review', { stage: 'creating', importedId: review.importedId });
            await api.addTransactions(account.id, [{ account: account.id, date: review.date, amount: review.amountCents, payee: payee.id, category: category.id, notes: hasNote ? String(resolution.note ?? '').trim() : '', cleared: true, imported_id: review.importedId }], { runTransfers: true });
            saveOperation(operationId, 'review', { stage: 'created' });
            await api.sync(); lastSync = now();
            created = await findImportedTransaction(review.importedId, accounts);
          }
          if (!created && resolution.split && !operation.splitTargetId) throw error('Could not find the imported transaction to split.');
          if (created) {
            const fields = {};
            if (created.category !== category.id) fields.category = category.id;
            if (hasNote && created.notes !== String(resolution.note ?? '').trim()) fields.notes = String(resolution.note ?? '').trim();
            if (Object.keys(fields).length) await updateChecked(created.id, fields);
          }
          transactionIdResult = created?.id || null;
          if (resolution.split) {
            const splitResult = await splitReviewTarget({ operationId, kind: 'review', operation, targetId: created?.id, accountId: created?.account || account.id, date: String(created?.date || review.date), split: resolution.split, categoryId: category.id, hasNote, note: String(resolution.note ?? '').trim() });
            transactionIdResult = splitResult.transactionId;
          }
        }
        await api.sync(); lastSync = now();
        const result = { status: 'complete', transactionId: transactionIdResult };
        saveOperation(operationId, 'review', { status: 'complete', result });
        return result;
      });
    },
    resetImportedTuitionCategory({ dryRun = false, transactionIds } = {}) {
      return runExclusive(async () => {
        if (transactionIds != null && (!Array.isArray(transactionIds) || transactionIds.some((id) => typeof id !== 'string' || !id))) throw error('Invalid review migration targets.');
        const targets = transactionIds ? new Set(transactionIds) : null;
        await sync(true);
        const { accounts, categories, payees } = await maps();
        const tuition = [...categories.values()].find((category) => String(category.name || '').trim().toLowerCase() === 'tuition');
        if (!tuition) return { rows: [] };
        const rows = [];
        for (const account of accounts.values()) {
          const transactions = await api.getTransactions(account.id, '1900-01-01', '2099-12-31');
          for (const transaction of transactions) {
            if (!isExternalImport(transaction.imported_id) || (targets && !targets.has(transaction.id))) continue;
            const categoryTargetIds = [transaction.category === tuition.id ? transaction.id : null, ...(transaction.subtransactions || []).filter((line) => line.category === tuition.id).map((line) => line.id)].filter(Boolean);
            if (!categoryTargetIds.length) continue;
            rows.push({ transactionId: transaction.id, importedId: transaction.imported_id, accountId: transaction.account, account: account.name || '', date: String(transaction.date), amountCents: transaction.amount, merchant: payees.get(transaction.payee)?.name || transaction.payee_name || '', note: transaction.notes || '', categoryTargetIds });
            if (!dryRun) for (const id of categoryTargetIds) await api.updateTransaction(id, { category: null });
          }
        }
        if (!dryRun && rows.length) { await api.sync(); lastSync = now(); }
        return { rows };
      });
    },
    applyLegacyReview(review = {}) {
      return runExclusive(async () => {
        const resolution = review.resolution || {};
        if (resolution.action !== 'import' || !review.transactionId || !review.importedId || !review.accountId) throw error('Choose a valid review decision.');
        if (resolution.split != null && (typeof resolution.split !== 'object' || Array.isArray(resolution.split))) throw error('Choose a valid split.');
        const operationId = review.operationId == null && resolution.split ? implicitOperationId('legacy-review', JSON.stringify([review.accountId, review.transactionId, review.importedId])) : validOperationId(review.operationId);
        const hasNote = Object.hasOwn(resolution, 'note');
        const targets = Array.isArray(review.categoryTargetIds) && review.categoryTargetIds.length ? review.categoryTargetIds : [review.transactionId];
        const request = { transactionId: review.transactionId, importedId: review.importedId, accountId: review.accountId, targets, categoryId: resolution.categoryId, hasNote, note: hasNote ? resolution.note : null, split: resolution.split || null };
        const operation = beginOperation(operationId, 'legacy-review', request);
        if (operation.result) return operation.result;
        await sync();
        const { accounts, categories } = await maps();
        const account = accounts.get(review.accountId);
        const category = categories.get(String(resolution.categoryId || ''));
        if (!account || account.closed || !category || category.hidden || category.is_income) throw error('Choose a valid expense category.');
        const transaction = (await api.getTransactions(account.id, '1900-01-01', '2099-12-31')).find((row) => row.id === review.transactionId && row.imported_id === review.importedId);
        if (!transaction && resolution.split && operation.splitTargetId) {
          const splitResult = await splitReviewTarget({ operationId, kind: 'legacy-review', operation, accountId: account.id, split: resolution.split, categoryId: category.id, hasNote, note: String(resolution.note ?? '').trim() });
          const result = { status: 'complete', transactionId: splitResult.transactionId };
          saveOperation(operationId, 'legacy-review', { status: 'complete', result });
          return result;
        }
        if (!transaction) throw error('That imported transaction is no longer available.');
        const update = async (id, fields) => {
          const row = id === transaction.id ? transaction : (transaction.subtransactions || []).find((line) => line.id === id);
          if (row && Object.entries(fields).every(([key, value]) => row[key] === value)) return;
          saveOperation(operationId, 'legacy-review', { stage: 'updating', targetId: id });
          await updateChecked(id, fields);
          if (row) Object.assign(row, fields);
          saveOperation(operationId, 'legacy-review', { stage: 'updated', targetId: id });
        };
        for (const id of targets) await update(id, { category: category.id, ...(hasNote && id === transaction.id ? { notes: String(resolution.note ?? '').trim() } : {}) });
        if (hasNote && !targets.includes(transaction.id)) await update(transaction.id, { notes: String(resolution.note ?? '').trim() });
        let transactionIdResult = transaction.id;
        if (resolution.split) {
          const splitResult = await splitReviewTarget({ operationId, kind: 'legacy-review', operation, targetId: transaction.id, accountId: account.id, date: String(transaction.date), split: resolution.split, categoryId: category.id, hasNote, note: String(resolution.note ?? '').trim() });
          transactionIdResult = splitResult.transactionId;
        } else {
          await api.sync(); lastSync = now();
        }
        const result = { status: 'complete', transactionId: transactionIdResult };
        saveOperation(operationId, 'legacy-review', { status: 'complete', result });
        return result;
      });
    },
    applyReceiptReview(review = {}) {
      return runExclusive(async () => {
        const resolution = review.resolution || {};
        if (!['create', 'attach'].includes(resolution.action)) throw error('Choose a valid receipt decision.');
        if (resolution.split != null && (typeof resolution.split !== 'object' || Array.isArray(resolution.split))) throw error('Choose a valid split.');
        if (review.operationId == null) throw error('A valid operation ID is required.');
        const operationId = validOperationId(review.operationId);
        const hasNote = Object.hasOwn(resolution, 'note');
        const accountId = resolution.action === 'create' ? resolution.accountId || review.accountId : null;
        const importedId = resolution.action === 'create' ? `borton-receipt-${operationId}` : null;
        const request = { action: resolution.action, transactionId: resolution.transactionId || null, accountId, importedId, date: review.date, amountCents: review.amountCents, merchant: review.merchant, categoryId: resolution.categoryId, hasNote, note: hasNote ? resolution.note : null, split: resolution.split || null };
        const operation = beginOperation(operationId, 'receipt-review', request);
        if (operation.result) return operation.result;
        await sync();
        const { accounts, categories, payeeRows } = await maps();
        const category = categories.get(String(resolution.categoryId || ''));
        if (!category || category.hidden || category.is_income) throw error('Choose a valid expense category.');
        let transactionIdResult;
        if (resolution.action === 'create') {
          const account = accounts.get(accountId);
          if (!account || account.closed) throw error('Choose a valid account.');
          if (!isValidExpenseDate(review.date) || !Number.isSafeInteger(review.amountCents) || review.amountCents >= 0 || !String(review.merchant || '').trim()) throw error('Receipt transaction details are invalid.');
          let created = await findImportedTransaction(importedId, accounts);
          if (created && created.account !== account.id) throw error('That receipt transaction is already linked to another account.');
          if (!created && !(resolution.split && operation.splitTargetId)) {
            const name = String(review.merchant).trim(); let payee = payeeRows.find((row) => row.name.toLowerCase() === name.toLowerCase());
            if (!payee) payee = { id: await api.createPayee({ name }), name };
            saveOperation(operationId, 'receipt-review', { stage: 'creating', importedId });
            await api.addTransactions(account.id, [{ account: account.id, date: review.date, amount: review.amountCents, payee: payee.id, category: category.id, notes: hasNote ? String(resolution.note ?? '').trim() : '', cleared: false, reconciled: false, imported_id: importedId }], { runTransfers: true });
            saveOperation(operationId, 'receipt-review', { stage: 'created' });
            await api.sync(); lastSync = now();
            created = await findImportedTransaction(importedId, accounts);
          }
          if (!created && resolution.split && !operation.splitTargetId) throw error('Could not find the receipt transaction to split.');
          if (created) {
            const fields = {};
            if (created.category !== category.id) fields.category = category.id;
            if (hasNote && created.notes !== String(resolution.note ?? '').trim()) fields.notes = String(resolution.note ?? '').trim();
            if (Object.keys(fields).length) await updateChecked(created.id, fields);
          }
          transactionIdResult = created?.id || null;
          if (resolution.split) {
            const splitResult = await splitReviewTarget({ operationId, kind: 'receipt-review', operation, targetId: created?.id, accountId: created?.account || account.id, date: String(created?.date || review.date), split: resolution.split, categoryId: category.id, hasNote, note: String(resolution.note ?? '').trim() });
            transactionIdResult = splitResult.transactionId;
          }
        } else {
          const transactionId = String(resolution.transactionId || '');
          if (!transactionId) throw error('Choose an available Actual transaction.');
          let transaction = null;
          for (const account of accounts.values()) {
            transaction = (await api.getTransactions(account.id, '1900-01-01', '2099-12-31')).find((row) => row.id === transactionId) || null;
            if (transaction) break;
          }
          if (!transaction && resolution.split && operation.splitTargetId) {
            const splitResult = await splitReviewTarget({ operationId, kind: 'receipt-review', operation, split: resolution.split, categoryId: category.id, hasNote, note: String(resolution.note ?? '').trim() });
            const result = { status: 'complete', transactionId: splitResult.transactionId };
            saveOperation(operationId, 'receipt-review', { status: 'complete', result });
            return result;
          }
          if (!transaction) throw error('Choose an available Actual transaction.');
          const fields = { category: category.id };
          if (hasNote) fields.notes = String(resolution.note ?? '').trim();
          if (!Object.entries(fields).every(([key, value]) => transaction[key] === value)) await updateChecked(transaction.id, fields);
          saveOperation(operationId, 'receipt-review', { stage: 'metadata' });
          transactionIdResult = transaction.id;
          if (resolution.split) {
            const splitResult = await splitReviewTarget({ operationId, kind: 'receipt-review', operation, targetId: transaction.id, accountId: transaction.account, date: String(transaction.date), split: resolution.split, categoryId: category.id, hasNote, note: String(resolution.note ?? '').trim() });
            transactionIdResult = splitResult.transactionId;
          }
        }
        await api.sync(); lastSync = now();
        const result = { status: 'complete', transactionId: transactionIdResult };
        saveOperation(operationId, 'receipt-review', { status: 'complete', result });
        return result;
      });
    },
    createPurchaseGroup(input = {}) {
      return runExclusive(async () => {
        const { members, categoryId, comment } = input && typeof input === 'object' ? input : {};
        if (!Array.isArray(members) || members.length < 2 || members.length > 50 || members.some((member) => !member || typeof member.id !== 'string' || !member.id || typeof member.accountId !== 'string' || !member.accountId || typeof member.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(member.date))) throw error('Choose 2–50 valid transaction members.');
        const transactionIds = members.map((member) => member.id);
        if (new Set(transactionIds).size !== transactionIds.length) throw error('Choose each transaction only once.');
        if (typeof comment !== 'string' || !comment.trim() || comment.trim().length > 1000) throw error('Enter a comment between 1 and 1000 characters.');
        if (typeof categoryId !== 'string' || !categoryId) throw error('Choose a valid expense category.');
        const stored = readPurchaseGroups();
        const existingIds = new Set(stored.groups.flatMap((group) => group.transactionIds));
        if (transactionIds.some((id) => existingIds.has(id))) throw error('A selected transaction is already grouped.');
        const { categories } = await maps();
        const category = categories.get(categoryId);
        if (!category || category.hidden || category.is_income) throw error('Choose a valid expense category.');
        const dates = members.map((member) => member.date).sort();
        const currentRows = await transactions({ start: dates[0], end: dates.at(-1), limit: 0 });
        const rowsById = new Map(currentRows.map((row) => [row.id, row]));
        const selectedRows = members.map((member) => {
          const row = rowsById.get(member.id);
          if (!row || row.accountId !== member.accountId || row.date !== member.date) throw error('A selected transaction has changed. Reload and try again.');
          if (!row.isExpense || row.debt || row.sharedDebt) throw error('Only regular expense transactions can be grouped.');
          if (row.splitTransactionIds?.length) throw error('Split transactions cannot be grouped.');
          if (row.purchaseGroup) throw error('A selected transaction is already grouped.');
          return row;
        });
        const group = { id: randomUUID(), comment: comment.trim(), transactionIds, createdAt: now() };
        const changed = [];
        try {
          for (const row of selectedRows) {
            changed.push({ id: row.id, categoryId: row.categoryId });
            await updateChecked(row.id, { category: categoryId });
          }
          await sync(true);
          writePurchaseGroups({ version: 1, groups: [...stored.groups, group] });
          return { status: 'complete', group };
        } catch (cause) {
          const rollbackErrors = [];
          for (const row of changed.reverse()) {
            try { await updateChecked(row.id, { category: row.categoryId }); }
            catch (rollbackError) { rollbackErrors.push(rollbackError); }
          }
          if (changed.length) {
            try { await sync(true); }
            catch (rollbackError) { rollbackErrors.push(rollbackError); }
          }
          if (rollbackErrors.length) throw error(`Purchase group failed and category rollback was incomplete: ${rollbackErrors.map((rollbackError) => rollbackError.message).join('; ')}`, 500);
          throw cause;
        }
      });
    },
    removePurchaseGroup(input = {}) {
      return runExclusive(async () => {
        const id = input && typeof input === 'object' ? input.id : null;
        const stored = readPurchaseGroups();
        if (typeof id !== 'string' || !stored.groups.some((group) => group.id === id)) throw error('Purchase group not found.', 404);
        writePurchaseGroups({ version: 1, groups: stored.groups.filter((group) => group.id !== id) });
        return { status: 'complete', id };
      });
    },
    editTransaction({ id, merchant, amountCents, date, accountId, categoryId, note = '', splitTransactionIds = [] } = {}) {
      return runExclusive(async () => {
        if (typeof id !== 'string' || !id || !String(merchant || '').trim() || !Number.isSafeInteger(amountCents) || amountCents <= 0 || !isValidExpenseDate(date, zonedDate(now(), timezone))) throw error('Enter valid expense details.');
        if (!Array.isArray(splitTransactionIds) || splitTransactionIds.length > 100 || splitTransactionIds.some((lineId) => typeof lineId !== 'string' || !lineId || lineId === id)) throw error('Invalid split transaction details.');
        await sync();
        const { accounts, categories, payeeRows } = await maps();
        if (!accounts.get(accountId) || accounts.get(accountId).closed || !categories.has(categoryId)) throw error('Choose a valid account and category.');
        const name = String(merchant).trim();
        let payee = payeeRows.find((row) => row.name.toLowerCase() === name.toLowerCase());
        if (!payee) payee = { id: await api.createPayee({ name }), name };
        const updated = await api.updateTransaction(id, { date, amount: -amountCents, payee: payee.id, notes: String(note || '').trim(), account: accountId, category: categoryId });
        if (Array.isArray(updated) && !updated.length) throw error('Actual could not update this transaction.');
        for (const lineId of splitTransactionIds) await api.updateTransaction(lineId, { category: categoryId });
        await api.sync(); lastSync = now();
        return { status: 'complete', id };
      });
    },
    splitTransaction(input = {}) {
      return runExclusive(() => applySplitTransaction(input));
    },
    submitBatch({ requestId, rows }) {
      return runExclusive(async () => {
        if (!/^[A-Za-z0-9_-]{8,128}$/.test(requestId || '')) throw error('Invalid request ID.');
        const journal = readJournal();
        for (const [key, value] of Object.entries(journal)) if (!key.startsWith('actual:') && value.at < now() - JOURNAL_TTL) delete journal[key];
        if (journal[requestId]?.result) return journal[requestId].result;
        if (journal[requestId]?.uncertain) return { status: 'uncertain', rows: [], error: 'This request may have started writing. Check Actual before submitting again.' };
        journal[requestId] = { at: now(), uncertain: true }; writeJournal(journal);
        const checked = await validateRows(rows);
        for (let i = 0; i < checked.length; i += 1) {
          const row = checked[i]; if (row.status !== 'ready') continue;
          const earlier = checked.slice(0, i).filter((candidate) => candidate.status === 'ready').map((candidate, index) => ({ id: `batch-${index}`, date: candidate.date, amount: -candidate.amountCents, payee_name: candidate.merchant }));
          if (findLikelyDuplicates(earlier, { merchant: row.merchant, total: row.amountCents / 100, date: row.date }).length && !row.duplicateAcknowledged) { row.status = 'check_required'; row.duplicates = [{ id: 'batch', merchant: row.merchant, amountCents: row.amountCents }]; }
        }
        if (checked.some((row) => row.status === 'invalid')) return { status: 'invalid', rows: checked };
        if (checked.some((row) => row.status === 'check_required')) return { status: 'review_required', rows: checked };
        const { payeeRows } = await maps(); const byName = new Map(payeeRows.map((row) => [row.name.toLowerCase(), row]));
        const outcome = [];
        try {
          for (const row of checked) {
            const key = row.merchant.toLowerCase(); let payee = byName.get(key);
            if (!payee) { const id = await api.createPayee({ name: row.merchant }); payee = { id, name: row.merchant }; byName.set(key, payee); }
            const importedId = `borton-web-${requestId}-${row.clientId}`;
            await api.addTransactions(row.accountId, [{ date: row.date, amount: -row.amountCents, payee: payee.id, notes: row.note, category: row.categoryId, imported_id: importedId }], { runTransfers: true });
            const created = (await api.getTransactions(row.accountId, row.date, row.date)).find((transaction) => transaction.imported_id === importedId);
            outcome.push({ clientId: row.clientId, status: 'complete', transactionId: created?.id || null, importedId });
          }
          await api.sync(); lastSync = now();
          const result = { status: 'complete', rows: outcome }; journal[requestId] = { at: now(), result }; writeJournal(journal); return result;
        } catch (cause) {
          const result = { status: outcome.length ? 'partial' : 'uncertain', rows: outcome, error: cause.message }; journal[requestId] = { at: now(), result }; writeJournal(journal); return result;
        }
      });
    },
    async close() { await api.shutdown?.(); },
  };
}
