import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bill, MedicalRecord, Owner, Patient, User } from '../types';
import { renderAs } from '../test/render-as';
import BillList from './Billing/BillList';
import OwnerList from './Owners/OwnerList';
import PatientList from './Patients/PatientList';
import PatientMedicalRecordsModal from './Patients/PatientMedicalRecordsModal';
import RecordList from './Records/RecordList';

const api = vi.hoisted(() => ({
  bills: vi.fn(),
  owners: vi.fn(),
  patients: vi.fn(),
  records: vi.fn()
}));

vi.mock('../services/api', () => ({
  billsAPI: { getAll: api.bills },
  ownersAPI: { getAll: api.owners },
  patientsAPI: { getAll: api.patients },
  recordsAPI: { getAll: api.records, getByPatientId: api.records }
}));

const createdAt = '2026-01-05T15:00:00.000Z';
const owner: Owner = {
  id: 'owner-1',
  firstName: 'Avery',
  lastName: 'Stone',
  email: 'avery@example.test',
  phone: '555-0100',
  address: '1 Test Street',
  createdAt
};
const patient: Patient = {
  id: 'patient-1',
  name: 'Biscuit',
  species: 'Dog',
  breed: 'Beagle',
  age: 4,
  gender: 'Male',
  weight: 24,
  ownerId: owner.id,
  owner,
  status: 'active',
  createdAt
};
const record: MedicalRecord = {
  id: 'record-1',
  patientId: patient.id,
  patient,
  visitDate: '2026-01-05',
  recordType: 'treatment',
  symptoms: 'Limping',
  diagnosis: 'Sprain',
  treatment: 'Rest',
  veterinarian: 'Casey Ng',
  createdAt
};
const bill: Bill = {
  id: 'bill-1',
  billNumber: 'BILL-000001',
  ownerId: owner.id,
  owner,
  patientId: patient.id,
  patient,
  medicalRecordIds: [],
  items: [],
  subtotal: 0,
  tax: 0,
  totalAmount: 0,
  status: 'draft',
  billDate: '2026-01-05',
  dueDate: '2026-02-04',
  createdAt,
  updatedAt: createdAt
};

const roles: Array<[string, User['roles'], { records: boolean; deletion: boolean }]> = [
  ['staff', ['staff'], { records: false, deletion: false }],
  ['a veterinarian', ['veterinarian'], { records: true, deletion: false }],
  ['an administrator', ['veterinarian', 'admin'], { records: true, deletion: true }]
];

describe.each(roles)('buttons shown to %s', (_name, userRoles, allowed) => {
  beforeEach(() => {
    api.bills.mockResolvedValue([bill]);
    api.owners.mockResolvedValue([owner]);
    api.patients.mockResolvedValue([patient]);
    api.records.mockResolvedValue([record]);
  });

  const expectButton = (button: HTMLElement | null, shown: boolean) =>
    shown
      ? expect(button).toBeInTheDocument()
      : expect(button).not.toBeInTheDocument();

  it.each([
    ['owner', () => <OwnerList />, 'Avery Stone', 'Edit owner', 'Delete owner'],
    ['patient', () => <PatientList />, 'Biscuit', 'Edit patient', 'Delete patient'],
    ['bill', () => <BillList />, 'BILL-000001', 'Edit bill', 'Delete bill']
  ])('%s: editing is open, deleting needs an administrator', async (_item, ui, text, edit, remove) => {
    renderAs(userRoles, ui());

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByTitle(edit)).toBeInTheDocument();
    expectButton(screen.queryByTitle(remove), allowed.deletion);
  });

  it('medical records: adding and editing need a veterinarian', async () => {
    renderAs(userRoles, <RecordList />);

    expect(await screen.findByText('Biscuit')).toBeInTheDocument();
    expect(screen.getByTitle('Print record')).toBeInTheDocument();
    expectButton(screen.queryByRole('button', { name: /add record/i }), allowed.records);
    expectButton(screen.queryByTitle('Edit record'), allowed.records);
  });

  it('a patient\'s record window: adding needs a veterinarian', async () => {
    renderAs(userRoles, <PatientMedicalRecordsModal patient={patient} onClose={vi.fn()} />);

    expect(await screen.findByText('1 medical record found')).toBeInTheDocument();
    expectButton(screen.queryByRole('button', { name: /add record/i }), allowed.records);
  });
});
