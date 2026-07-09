import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appointmentsAPI,
  billsAPI,
  ownersAPI,
  patientsAPI,
  recordsAPI
} from './api';

const jsonResponse = (
  body: unknown,
  { ok = true, status = 200 }: { ok?: boolean; status?: number } = {}
): Response =>
  ({
    ok,
    status,
    json: vi.fn().mockResolvedValue(body)
  }) as unknown as Response;

describe('API transport contracts', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    localStorage.setItem('token', 'test-token');
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('surfaces a server error field through a public API call', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: 'Cannot delete owner with existing patients' }, { ok: false, status: 400 })
    );

    await expect(ownersAPI.delete('owner-1')).rejects.toThrow(
      'Cannot delete owner with existing patients'
    );
  });

  it.each([
    ['owner', () => ownersAPI.delete('owner-1')],
    ['patient', () => patientsAPI.delete('patient-1')],
    ['appointment', () => appointmentsAPI.delete('appointment-1')],
    ['bill', () => billsAPI.delete('bill-1')]
  ])('preserves the %s delete message contract', async (_resource, request) => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: 'Deleted successfully' })
    );

    await expect(request()).resolves.toEqual({ message: 'Deleted successfully' });
  });

  it('serializes the complete bill update payload for server-side mapping', async () => {
    const payload = {
      ownerId: 'owner-1',
      patientId: 'patient-1',
      appointmentId: 'appointment-1',
      medicalRecordIds: ['record-1'],
      items: [
        {
          id: 'item-1',
          description: 'Exam',
          quantity: 1,
          unitPrice: 100,
          totalPrice: 100
        }
      ],
      subtotal: 100,
      tax: 13,
      totalAmount: 113,
      status: 'draft' as const,
      billDate: '2026-07-09',
      dueDate: '2026-08-08',
      notes: 'Follow-up required',
      taxRate: 0.13
    };
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...payload,
        id: 'bill-1',
        billNumber: 'BILL-000001',
        createdAt: '2026-07-09T12:00:00.000Z',
        updatedAt: '2026-07-09T12:00:00.000Z'
      })
    );

    await billsAPI.update('bill-1', payload);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit
    ];
    expect(url).toBe('/api/bills/bill-1');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual(payload);
  });

  it('preserves recordType when creating a medical record', async () => {
    const payload = {
      patientId: 'patient-1',
      visitDate: '2026-07-09',
      recordType: 'surgery' as const,
      symptoms: 'Limping',
      diagnosis: 'Ligament injury',
      treatment: 'Surgery',
      notes: 'Monitor recovery',
      veterinarian: 'Casey Ng'
    };
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...payload,
        id: 'record-1',
        createdAt: '2026-07-09T12:00:00.000Z'
      })
    );

    await recordsAPI.create(payload);

    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit
    ];
    expect(JSON.parse(String(init.body))).toEqual(payload);
  });
});
