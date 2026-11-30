import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../src/${file}.ts`, import.meta.url), 'utf8')
    .replaceAll('import.meta.env.VITE_SUPABASE_URL', 'undefined')
    .replaceAll('import.meta.env.VITE_SUPABASE_ANON_KEY', 'undefined');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: (id) => dependencies[id] ?? {} });
  return module.exports;
}
const { reviewerChangeRequest, revisionChanges, pendingApprovalLabels } =
  load('po-review', { './service': load('service') });

const po = (props = {}) => ({
  id: 'po',
  revision: 2,
  status: 'awaiting_approval',
  vendor: 'Vendor A',
  amount: 12.5,
  area_id: 'cad',
  purpose: 'First purpose',
  needed_by: null,
  notes: '',
  sheet_url: 'https://docs.google.com/spreadsheets/d/first',
  ...props,
});
const snap = (revision, props = {}, po_id = 'po') => ({ po_id, revision, metadata: po({ id: po_id, revision, ...props }) });
const approval = (props = {}) => ({
  po_id: 'po',
  revision: 2,
  slot: 'po_approver',
  action: 'approved',
  actor_id: 'coach',
  acted_at: '2026-11-20T18:00:00Z',
  explanation: '',
  ...props,
});
const data = (props = {}) => ({
  context: {
    profile: { id: 'coach', display_name: 'Coach', role: 'mentor' },
    capabilities: ['po_approver', 'finance_approver'],
    areas: [{ id: 'cad', name: 'CAD' }, { id: 'power', name: 'Power' }],
  },
  approvals: [],
  revisions: [],
  ...props,
});
const plain = (value) => JSON.parse(JSON.stringify(value));

test('change-request note is the latest applicable reviewer note for this PO and revision', () => {
  const request = approval({ action: 'changes_requested', explanation: 'Add the shipping quote.' });
  const earlier = approval({ action: 'changes_requested', acted_at: '2026-11-20T17:00:00Z', explanation: 'An earlier note.' });
  const d = data({ approvals: [earlier, request,
    { ...request, po_id: 'other', acted_at: '2026-11-21T18:00:00Z' },
    { ...request, revision: 1, acted_at: '2026-11-21T18:00:00Z' },
    { ...request, action: 'approved', acted_at: '2026-11-21T18:00:00Z' },
  ] });
  assert.equal(reviewerChangeRequest(d, po({ status: 'changes_requested' })), request);
  assert.equal(reviewerChangeRequest(d, po({ status: 'draft' })), request);
  assert.equal(reviewerChangeRequest(d, po({ status: 'changes_requested', revision: 3 })), null);
  for (const status of ['awaiting_approval', 'approved', 'submitted_to_school', 'received', 'cancelled']) {
    assert.equal(reviewerChangeRequest(d, po({ status })), null);
  }
});

test('submitted diff compares only this PO’s saved current and previous snapshots', () => {
  const d = data({ revisions: [
    snap(2, { vendor: 'Vendor B', amount: 20.01, area_id: 'power', purpose: 'New purpose', notes: 'Shipping included', needed_by: '2026-12-04', sheet_url: 'https://docs.google.com/spreadsheets/d/second' }),
    snap(1, { vendor: 'Wrong PO' }, 'other'),
    snap(3, { vendor: 'Future submission' }),
    snap(1),
  ] });
  const p = po({ vendor: 'Not the submitted value', school_reference: 'not Finance metadata under review' });
  assert.deepEqual(plain(revisionChanges(d, p)), [
    { label: 'Vendor', before: 'Vendor A', after: 'Vendor B' },
    { label: 'Total amount', before: '$12.50', after: '$20.01' },
    { label: 'Functional area', before: 'CAD', after: 'Power' },
    { label: 'Purpose', before: 'First purpose', after: 'New purpose' },
    { label: 'Needed by', before: '—', after: '2026-12-04' },
    { label: 'Notes', before: '—', after: 'Shipping included' },
    { label: 'Google Sheet link', before: 'https://docs.google.com/spreadsheets/d/first', after: 'https://docs.google.com/spreadsheets/d/second' },
  ]);
});

test('revised draft compares current edits against the most recently submitted revision', () => {
  const d = data({ revisions: [snap(1, { purpose: 'Older purpose' }), snap(2, { notes: 'Old note' })] });
  assert.deepEqual(plain(revisionChanges(d, po({ status: 'draft' }))), [
    { label: 'Notes', before: 'Old note', after: '—' },
  ]);
});

test('no comparable submission is distinct from comparable but unchanged metadata', () => {
  assert.equal(revisionChanges(data(), po()), null);
  assert.equal(revisionChanges(data({ revisions: [snap(1)] }), po({ revision: 1 })), null);
  assert.equal(revisionChanges(data({ revisions: [snap(1), snap(3)] }), po({ revision: 3 })), null);
  assert.equal(revisionChanges(data({ revisions: [snap(1), snap(2, { amount: undefined })] }), po()), null);
  assert.equal(revisionChanges(data({ revisions: [snap(1), snap(2)] }), po({ status: 'cancelled' })), null);
  assert.deepEqual(plain(revisionChanges(data({ revisions: [snap(1), snap(2)] }), po())), []);
});

test('only outstanding current-revision approval roles appear, even for a dual-capability viewer', () => {
  const prior = approval({ revision: 1 });
  const other = approval({ po_id: 'other' });
  const request = approval({ action: 'changes_requested' });
  assert.deepEqual(plain(pendingApprovalLabels(data({ approvals: [prior, other, request] }), po())), ['Lead Coach', 'Finance Lead']);
  const coach = approval();
  const finance = approval({ slot: 'finance_approver', actor_id: 'finance' });
  assert.deepEqual(plain(pendingApprovalLabels(data({ approvals: [coach] }), po())), ['Finance Lead']);
  assert.deepEqual(plain(pendingApprovalLabels(data({ approvals: [finance] }), po())), ['Lead Coach']);
  assert.deepEqual(plain(pendingApprovalLabels(data({ approvals: [coach, finance] }), po())), []);
  for (const status of ['draft', 'changes_requested', 'approved', 'submitted_to_school', 'received', 'cancelled']) {
    assert.deepEqual(plain(pendingApprovalLabels(data(), po({ status }))), []);
  }
});
