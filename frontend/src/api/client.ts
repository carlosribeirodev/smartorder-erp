import type {
  Customer,
  IncidentsResponse,
  InvoicesResponse,
  Receivable,
  ReceivablesResponse,
  SalesOrder,
  SupportTicket,
  TicketPriority,
  TicketStatus,
  User,
} from '../types/erp';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '/api';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers,
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const rawMsg = payload?.message;
    const msg = Array.isArray(rawMsg)
      ? rawMsg.join('; ')
      : typeof rawMsg === 'string'
        ? rawMsg
        : `Erro HTTP ${response.status}`;
    throw new ApiError(msg, response.status, payload?.code);
  }

  return payload as T;
}

export const api = {
  // Autenticação
  getAuthDirectory: () => request<User[]>('/auth/directory'),
  login: async (email: string, password: string) => {
    const res = await request<{ accessToken: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.accessToken);
    return res;
  },
  logout: async () => {
    await request('/auth/logout', { method: 'POST' });
    setAuthToken(null);
  },
  me: () => request<{ user: User }>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ updated: boolean; message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  listUsers: () => request<User[]>('/users'),
  listCustomers: () => request<Customer[]>('/customers'),

  listIncidents: () => request<IncidentsResponse>('/incidents'),
  getIncident: (idOrCode: string) =>
    request<SupportTicket>(`/incidents/${encodeURIComponent(idOrCode)}`),
  createIncident: (body: {
    title: string;
    description: string;
    priority?: TicketPriority;
    category?: string;
    orderId?: string;
    relatedEntityType?: string;
    relatedEntityCode?: string;
  }) =>
    request<SupportTicket>('/incidents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateIncidentStatus: (
    idOrCode: string,
    body: {
      status: TicketStatus;
      assigneeId?: string;
      diagnosis?: string;
      notes?: string;
    },
  ) =>
    request<SupportTicket>(`/incidents/${encodeURIComponent(idOrCode)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  addIncidentComment: (idOrCode: string, body: { body: string; internalOnly?: boolean }) =>
    request<SupportTicket>(`/incidents/${encodeURIComponent(idOrCode)}/comments`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listOrders: (status?: string) =>
    request<SalesOrder[]>(status ? `/orders?status=${encodeURIComponent(status)}` : '/orders'),
  getOrder: (idOrCode: string) => request<SalesOrder>(`/orders/${encodeURIComponent(idOrCode)}`),
  createOrder: (body: {
    customerId: string;
    subtotalCents?: number;
    discountBps: number;
    defaultCfop?: string;
    defaultNcm?: string;
    paymentTermDays?: number;
  }) =>
    request<SalesOrder>('/orders', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  decideOrder: (
    idOrCode: string,
    body: { decision: 'APPROVE' | 'REJECT'; notes?: string },
  ) =>
    request<SalesOrder>(`/orders/${encodeURIComponent(idOrCode)}/decision`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listInvoices: () => request<InvoicesResponse>('/invoices'),
  issueInvoiceForOrder: (
    orderIdOrCode: string,
    body: {
      idempotencyKey?: string;
      cfop?: string;
      ncm?: string;
      customerTaxId?: string;
      customerStateRegistration?: string;
      taxRateBps?: number;
    },
  ) =>
    request<{
      simulationDisclaimer: string;
      idempotentReplay: boolean;
      invoice: any;
      receivable: Receivable | null;
      receivableDuplicatePrevented: boolean;
      message: string;
    }>(`/invoices/orders/${encodeURIComponent(orderIdOrCode)}/issue`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateInvoiceFiscalData: (
    idOrNumber: string,
    body: {
      cfop?: string;
      ncm?: string;
      customerTaxId?: string;
      customerStateRegistration?: string;
      taxRateBps?: number;
    },
  ) =>
    request<{ message: string; invoice: any }>(
      `/invoices/${encodeURIComponent(idOrNumber)}/fiscal-data`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),
  reprocessInvoice: (
    idOrNumber: string,
    body: { idempotencyKey?: string; cfop?: string; ncm?: string },
  ) =>
    request<{
      simulationDisclaimer: string;
      idempotentReplay: boolean;
      invoice: any;
      receivable: Receivable | null;
      receivableDuplicatePrevented: boolean;
      message: string;
    }>(`/invoices/${encodeURIComponent(idOrNumber)}/reprocess`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listReceivables: (filter?: 'OPEN' | 'SETTLED' | 'OVERDUE') =>
    request<ReceivablesResponse>(
      filter ? `/receivables?filter=${encodeURIComponent(filter)}` : '/receivables',
    ),
  generateReceivable: (body: { invoiceId: string; idempotencyKey?: string }) =>
    request<{
      receivable: Receivable;
      created: boolean;
      duplicatePrevented: boolean;
      message: string;
    }>('/receivables/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  settleReceivable: (
    idOrCode: string,
    body: {
      paymentMethod: 'PIX' | 'BOLETO' | 'TED' | 'DEPOSITO';
      paymentReference: string;
      notes?: string;
    },
  ) =>
    request<Receivable>(`/receivables/${encodeURIComponent(idOrCode)}/settle`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
