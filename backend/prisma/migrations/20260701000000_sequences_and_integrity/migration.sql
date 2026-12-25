-- Additive PostgreSQL sequences for concurrency-safe sequential document codes
CREATE SEQUENCE IF NOT EXISTS sales_order_code_seq START WITH 1045 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START WITH 103 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS receivable_code_seq START WITH 102 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS purchase_order_code_seq START WITH 2003 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS payable_code_seq START WITH 102 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS integration_msg_code_seq START WITH 106 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS support_ticket_code_seq START WITH 9 INCREMENT BY 1;

-- Synchronize each sequence safely above any existing rows (preserves existing installations)
SELECT setval(
  'sales_order_code_seq',
  GREATEST(
    1044,
    COALESCE((SELECT MAX(NULLIF(regexp_replace(code, '^SO-', ''), code)::int) FROM "SalesOrder" WHERE code ~ '^SO-[0-9]+$'), 1044)
  ),
  true
);

SELECT setval(
  'invoice_number_seq',
  GREATEST(
    102,
    COALESCE((SELECT MAX(substring(number FROM '([0-9]+)$')::int) FROM "SimulatedInvoice" WHERE number ~ '[0-9]+$'), 102)
  ),
  true
);

SELECT setval(
  'receivable_code_seq',
  GREATEST(
    101,
    COALESCE((SELECT MAX(NULLIF(regexp_replace(code, '^AR-', ''), code)::int) FROM "Receivable" WHERE code ~ '^AR-[0-9]+$'), 101)
  ),
  true
);

SELECT setval(
  'purchase_order_code_seq',
  GREATEST(
    2002,
    COALESCE((SELECT MAX(NULLIF(regexp_replace(code, '^PO-', ''), code)::int) FROM "PurchaseOrder" WHERE code ~ '^PO-[0-9]+$'), 2002)
  ),
  true
);

SELECT setval(
  'payable_code_seq',
  GREATEST(
    101,
    COALESCE((SELECT MAX(NULLIF(regexp_replace(code, '^AP-', ''), code)::int) FROM "Payable" WHERE code ~ '^AP-[0-9]+$'), 101)
  ),
  true
);

SELECT setval(
  'integration_msg_code_seq',
  GREATEST(
    105,
    COALESCE((SELECT MAX(NULLIF(regexp_replace(code, '^INT-', ''), code)::int) FROM "IntegrationMessage" WHERE code ~ '^INT-[0-9]+$'), 105)
  ),
  true
);

SELECT setval(
  'support_ticket_code_seq',
  GREATEST(
    8,
    COALESCE((SELECT MAX(NULLIF(regexp_replace(code, '^INC-', ''), code)::int) FROM "SupportTicket" WHERE code ~ '^INC-[0-9]+$'), 8)
  ),
  true
);
