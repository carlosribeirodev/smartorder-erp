export type UserRole =
  | 'SALES_REP'
  | 'SALES_MANAGER'
  | 'FISCAL_ANALYST'
  | 'FINANCE_ANALYST'
  | 'BUYER_STOCK'
  | 'ERP_ADMIN';
export type OrderStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
export type InvoiceStatus = 'REJECTED' | 'AUTHORIZED';
export type ReceivableStatus = 'OPEN' | 'SETTLED' | 'CANCELED';
export type TicketStatus = 'OPEN' | 'IN_ANALYSIS' | 'WAITING_USER' | 'RESOLVED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
}

export interface Customer {
  id: string;
  name: string;
  taxId: string;
  stateRegistration: string;
  state: string;
  city: string;
}

export interface SalesOrderItem {
  id: string;
  sku: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  ncm: string;
  cfop: string;
}

export interface OrderHistoryEvent {
  id: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  notes: string;
  createdAt: string;
  actor: User | null;
}

export interface InvoiceAttempt {
  id: string;
  attemptNumber: number;
  idempotencyKey: string;
  status: InvoiceStatus;
  rejectionCode: string | null;
  rejectionReason: string | null;
  createdAt: string;
  actor: User;
}

export interface SimulatedInvoice {
  id: string;
  number: string;
  series: string;
  orderId: string;
  status: InvoiceStatus;
  idempotencyKey: string;
  accessKey: string | null;
  protocolNumber: string | null;
  cfop: string;
  ncm: string;
  customerTaxId: string;
  customerStateRegistration: string;
  taxRateBps: number;
  taxAmountCents: number;
  totalCents: number;
  rejectionCode: string | null;
  rejectionReason: string | null;
  attemptCount: number;
  authorizedAt: string | null;
  createdAt: string;
  order?: SalesOrder;
  issuedBy?: User;
  receivable?: Receivable | null;
  attempts?: InvoiceAttempt[];
}

export interface Receivable {
  id: string;
  code: string;
  orderId: string;
  invoiceId: string;
  idempotencyKey: string;
  customerId: string;
  amountCents: number;
  issueDate: string;
  dueDate: string;
  status: ReceivableStatus;
  isOverdue?: boolean;
  settledAt: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  notes: string | null;
  customer?: Customer;
  order?: SalesOrder;
  invoice?: SimulatedInvoice;
  settledBy?: User | null;
  history?: OrderHistoryEvent[];
}

export interface TicketAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  summary: string;
  fictionalContent: string;
  createdAt: string;
}

export interface TicketComment {
  id: string;
  body: string;
  internalOnly: boolean;
  createdAt: string;
  author: User;
}

export interface TicketHistoryEvent {
  id: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  notes: string;
  createdAt: string;
  actor: User | null;
}

export interface SupportTicket {
  id: string;
  code: string;
  title: string;
  description: string;
  diagnosis: string;
  priority: TicketPriority;
  category: string;
  status: TicketStatus;
  relatedEntityType?: string | null;
  relatedEntityCode?: string | null;
  labScenarioCode?: string | null;
  createdAt: string;
  updatedAt?: string;
  requester: User;
  assignee?: User | null;
  order: SalesOrder | null;
  attachments?: TicketAttachment[];
  comments?: TicketComment[];
  history?: TicketHistoryEvent[];
}

export interface SalesOrder {
  id: string;
  code: string;
  customerId: string;
  salespersonId: string;
  subtotalCents: number;
  discountBps: number;
  discountAmountCents: number;
  totalCents: number;
  status: OrderStatus;
  approvalRequired: boolean;
  approvedAt: string | null;
  decisionNotes: string | null;
  defaultCfop: string;
  defaultNcm: string;
  defaultTaxRateBps: number;
  paymentTermDays: number;
  createdAt: string;
  customer?: Customer;
  salesperson?: User;
  approvedBy?: User | null;
  items?: SalesOrderItem[];
  invoice?: SimulatedInvoice | null;
  receivable?: Receivable | null;
  history?: OrderHistoryEvent[];
  tickets?: SupportTicket[];
}

export interface ReceivablesResponse {
  summary: {
    totalCount: number;
    openCount: number;
    overdueCount: number;
    settledCount: number;
    openAmountCents: number;
    overdueAmountCents: number;
    settledAmountCents: number;
  };
  items: Receivable[];
}

export interface IncidentsResponse {
  summary?: {
    total: number;
    open: number;
    inAnalysis: number;
    waitingUser: number;
    resolved: number;
    critical: number;
  };
  tickets: SupportTicket[];
  comparisonOrder: SalesOrder | null;
}

export interface InvoicesResponse {
  simulationDisclaimer: string;
  items: SimulatedInvoice[];
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  ncm: string;
  defaultCfop: string;
  unit: string;
  costCents: number;
  salePriceCents: number;
  minStockQty: number;
  isActive: boolean;
  onHandQty: number;
  reservedQty: number;
  availableQty: number;
  belowMinStock: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  taxId: string;
  stateRegistration: string;
  state: string;
  city: string;
  paymentTermDays: number;
  isActive: boolean;
}

export interface InventoryOverviewResponse {
  summary: {
    totalSkus: number;
    belowMinCount: number;
    totalOnHandUnits: number;
    totalReservedUnits: number;
  };
  balances: {
    productId: string;
    sku: string;
    name: string;
    ncm: string;
    unit: string;
    warehouseCode: string;
    onHandQty: number;
    reservedQty: number;
    availableQty: number;
    minStockQty: number;
    belowMinStock: boolean;
  }[];
  movements: {
    id: string;
    type: string;
    quantityDelta: number;
    referenceType: string | null;
    referenceCode: string | null;
    notes: string;
    createdAt: string;
    product?: { sku: string; name: string };
    actor?: User | null;
  }[];
}

export interface PurchaseOrder {
  id: string;
  code: string;
  status: 'DRAFT' | 'APPROVED' | 'RECEIVED' | 'CANCELED';
  totalCents: number;
  paymentTermDays: number;
  notes: string | null;
  approvedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  supplier: Supplier;
  buyer: User;
  approvedBy: User | null;
  items: {
    id: string;
    productId: string;
    sku: string;
    description: string;
    quantity: number;
    unitCostCents: number;
    lineTotalCents: number;
  }[];
  payable: Payable | null;
}

export interface Payable {
  id: string;
  code: string;
  purchaseOrderId: string;
  supplierId: string;
  idempotencyKey: string;
  amountCents: number;
  issueDate: string;
  dueDate: string;
  status: 'OPEN' | 'PAID' | 'CANCELED';
  isOverdue?: boolean;
  paidAt: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  notes: string | null;
  supplier?: Supplier;
  purchaseOrder?: { code: string; status: string };
  paidBy?: User | null;
}

export interface PayablesResponse {
  summary: {
    totalCount: number;
    openCount: number;
    overdueCount: number;
    paidCount: number;
    openAmountCents: number;
    overdueAmountCents: number;
    paidAmountCents: number;
  };
  items: Payable[];
}

export interface IntegrationLog {
  id: string;
  correlationId: string;
  level: string;
  step: string;
  details: string;
  createdAt: string;
  actor?: User | null;
}

export interface IntegrationMessage {
  id: string;
  code: string;
  correlationId: string;
  idempotencyKey: string;
  queueName: string;
  eventType: string;
  direction: 'OUTBOUND' | 'INBOUND';
  payloadFormat: 'JSON' | 'XML';
  payloadBody: string;
  responseBody: string | null;
  status: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED' | 'DEAD_LETTER';
  attemptCount: number;
  maxAttempts: number;
  lastError: string | null;
  relatedEntityType: string | null;
  relatedEntityCode: string | null;
  processedAt: string | null;
  createdAt: string;
  logs?: IntegrationLog[];
}

export interface IntegrationsResponse {
  summary: {
    total: number;
    processed: number;
    failed: number;
    pending: number;
    deadLetter: number;
    queues: string[];
  };
  items: IntegrationMessage[];
}

export interface ScenarioManifest {
  erpVersion: string;
  activeScenarioCode: string;
  versionTag: string;
  activeScenarioName: string;
  updatedAt: string;
  catalog: {
    code: string;
    versionTag: string;
    name: string;
    description: string;
  }[];
  challenges: {
    code: string;
    ticketCode: string;
    title: string;
    completed: boolean;
  }[];
  history: {
    id: string;
    fromScenario: string;
    toScenario: string;
    notes: string;
    createdAt: string;
    actor?: User | null;
  }[];
}
