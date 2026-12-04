import { DocumentCategory } from '../types/evidenceos';

export interface MsmeCategoryDefinition {
  sectionCode: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  sectionLabel: string;
  category: DocumentCategory;
  title: string;
  shortTitle: string;
  description: string;
  applicabilityNote: string;
  subcategories: string[];
  extractedFieldsPreview: string[];
}

export const MSME_DOCUMENT_CATEGORIES: MsmeCategoryDefinition[] = [
  {
    sectionCode: 'A',
    sectionLabel: 'Category A',
    category: 'financial_statements',
    title: 'Financial Statements',
    shortTitle: 'Financial Statements',
    description: 'Core historical and provisional financial performance and balance sheet packs.',
    applicabilityNote: 'Required based on loan ticket size and borrower constitution.',
    subcategories: [
      'Balance Sheet',
      'Profit and Loss Statement',
      'Cash Flow Statement',
      'Audited Financial Statements',
      'Provisional Financial Statements',
    ],
    extractedFieldsPreview: [
      'Revenue',
      'COGS & OpEx',
      'EBITDA / Net Profit',
      'Assets & Liabilities',
      'Borrowings & Net Worth',
      'Reporting Period',
    ],
  },
  {
    sectionCode: 'B',
    sectionLabel: 'Category B',
    category: 'banking_documents',
    title: 'Banking Documents',
    shortTitle: 'Banking Documents',
    description: 'Primary operating account statements and existing institutional loan documentation.',
    applicabilityNote: 'Typically 6–12 months of statements depending on lender policy.',
    subcategories: [
      'Business Bank Statements (6–12 months)',
      'Existing Loan Account Statements',
      'Loan Repayment Statements',
      'Loan Sanction Letters',
    ],
    extractedFieldsPreview: [
      'Transaction Dates & Refs',
      'Debits, Credits & Balances',
      'Counterparties',
      'Lender & Sanctioned Amount',
      'EMI, Interest Rate & Tenure',
    ],
  },
  {
    sectionCode: 'C',
    sectionLabel: 'Category C',
    category: 'gst_tax_documents',
    title: 'GST and Tax Documents',
    shortTitle: 'GST & Tax',
    description: 'Statutory GST filings, income tax returns, and tax audit schedules.',
    applicabilityNote: 'Applicable for GST-registered and tax-audited entities.',
    subcategories: [
      'GST Registration Certificate',
      'GSTR-1 Returns',
      'GSTR-3B Returns',
      'Income Tax Returns (ITR)',
      'Tax Audit Reports',
    ],
    extractedFieldsPreview: [
      'Taxable Turnover',
      'Outward Supplies',
      'Input Tax Credit (ITC)',
      'Tax Liability',
      'Filing Period / AY',
    ],
  },
  {
    sectionCode: 'D',
    sectionLabel: 'Category D',
    category: 'transaction_documents',
    title: 'Business Transaction Documents',
    shortTitle: 'Transaction Docs',
    description: 'Commercial invoices, payment receipts, purchase orders, and AR/AP schedules.',
    applicabilityNote: 'Supports trade-flow and invoice-to-bank reconciliation.',
    subcategories: [
      'Sales Invoices',
      'Purchase Invoices',
      'Supplier Invoices',
      'Customer Invoices',
      'Payment Receipts',
      'Purchase Orders',
      'Accounts Receivable Statements',
      'Accounts Payable Statements',
    ],
    extractedFieldsPreview: [
      'Invoice / Receipt No.',
      'Invoice & Due Dates',
      'Buyer / Supplier',
      'Invoice & Tax Amounts',
      'Payment Status',
    ],
  },
  {
    sectionCode: 'E',
    sectionLabel: 'Category E',
    category: 'registration_documents',
    title: 'Business Registration Documents',
    shortTitle: 'Registration Docs',
    description: 'Entity identity, MSME Udyam registration, constitution deeds, and address proof.',
    applicabilityNote: 'Varies by proprietorship, partnership, LLP, or private limited company.',
    subcategories: [
      'Udyam Registration Certificate',
      'Business PAN Documentation',
      'Certificate of Incorporation',
      'Partnership Deed',
      'Business Registration Certificates',
      'Business Address Proof',
    ],
    extractedFieldsPreview: [
      'Legal Business Name',
      'Udyam / CIN / Reg No.',
      'Masked PAN',
      'Constitution Type',
      'Registered Address',
    ],
  },
  {
    sectionCode: 'F',
    sectionLabel: 'Category F',
    category: 'credit_history_documents',
    title: 'Credit History Documents',
    shortTitle: 'Credit History',
    description: 'Authorized commercial bureau reports and existing credit facility repayment histories.',
    applicabilityNote: 'Obtain only with lawful borrower/guarantor authorization.',
    subcategories: [
      'Commercial Credit Bureau Reports',
      'CIBIL Commercial Rank Reports',
      'Existing Credit Facility Statements',
      'Credit Repayment History',
      'Authorized Guarantor / Promoter Credit Reports',
    ],
    extractedFieldsPreview: [
      'Bureau & Commercial Rank',
      'Active Credit Facilities',
      'Total Outstanding',
      'DPD / Overdue Status',
      'Reporting Lenders',
    ],
  },
];

export const MSME_CATEGORY_BY_ID: Record<DocumentCategory, MsmeCategoryDefinition> =
  MSME_DOCUMENT_CATEGORIES.reduce(
    (acc, item) => {
      acc[item.category] = item;
      return acc;
    },
    {} as Record<DocumentCategory, MsmeCategoryDefinition>
  );

export const ALLOWED_MSME_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'] as const;
export const ALLOWED_MSME_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
] as const;

export function getCategoryLabel(category: DocumentCategory | string): string {
  const normalized = normalizeDocumentCategory(category);
  return MSME_CATEGORY_BY_ID[normalized]?.title || 'Business Transaction Documents';
}

export function getCategoryShortLabel(category: DocumentCategory | string): string {
  const normalized = normalizeDocumentCategory(category);
  return MSME_CATEGORY_BY_ID[normalized]?.shortTitle || 'Transaction Docs';
}

/**
 * Maps both current 6 MSME categories and any legacy Firestore records cleanly.
 */
export function normalizeDocumentCategory(raw?: string | null): DocumentCategory {
  if (!raw) return 'transaction_documents';
  const v = String(raw).trim().toLowerCase();
  if (
    v === 'financial_statements' ||
    v === 'financial_statement' ||
    v === 'financials'
  ) {
    return 'financial_statements';
  }
  if (v === 'banking_documents' || v === 'bank' || v === 'loan' || v === 'banking') {
    return 'banking_documents';
  }
  if (v === 'gst_tax_documents' || v === 'gst' || v === 'tax') {
    return 'gst_tax_documents';
  }
  if (
    v === 'transaction_documents' ||
    v === 'transaction_evidence' ||
    v === 'invoices'
  ) {
    return 'transaction_documents';
  }
  if (v === 'registration_documents' || v === 'identity' || v === 'kyc') {
    return 'registration_documents';
  }
  if (v === 'credit_history_documents' || v === 'credit_history' || v === 'bureau') {
    return 'credit_history_documents';
  }
  return 'transaction_documents';
}

export interface ClassificationSuggestion {
  category: DocumentCategory;
  subcategory: string;
  confidencePct: number;
  rationale: string;
}

/**
 * Deterministic MSME document classifier using file name & optional text cues.
 * Used for instant pre-upload suggestions and as a fallback/corroborator for Gemini classification.
 */
export function suggestMsmeClassification(
  fileName: string,
  textHint?: string
): ClassificationSuggestion {
  const hay = `${fileName} ${(textHint || '').slice(0, 1200)}`
    .replace(/[_-]+/g, ' ')
    .toLowerCase();

  // F. Credit History Documents
  if (/cibil|cmr[-\s]?\d|crif|experian|equifax|commercial\s*credit|credit\s*bureau|credit\s*report|guarantor\s*credit|promoter\s*credit/.test(hay)) {
    const sub = /cibil|cmr/.test(hay)
      ? 'CIBIL Commercial Rank Reports'
      : /guarantor|promoter/.test(hay)
        ? 'Authorized Guarantor / Promoter Credit Reports'
        : /repayment\s*history/.test(hay)
          ? 'Credit Repayment History'
          : /facility/.test(hay)
            ? 'Existing Credit Facility Statements'
            : 'Commercial Credit Bureau Reports';
    return {
      category: 'credit_history_documents',
      subcategory: sub,
      confidencePct: 92,
      rationale: 'Matched commercial credit bureau / CIBIL rank terminology.',
    };
  }

  // C. GST and Tax Documents
  if (/gstr[\s_-]?1|gstr[\s_-]?3b|gst\s*return|gst\s*reg|reg-06|itr[\s_-]?\d|income\s*tax\s*return|tax\s*audit|form\s*3cd|form\s*3cb/.test(hay)) {
    const sub = /gstr[\s_-]?1/.test(hay)
      ? 'GSTR-1 Returns'
      : /gstr[\s_-]?3b/.test(hay)
        ? 'GSTR-3B Returns'
        : /gst\s*reg|reg-06|gst\s*cert/.test(hay)
          ? 'GST Registration Certificate'
          : /tax\s*audit|3cd|3cb/.test(hay)
            ? 'Tax Audit Reports'
            : 'Income Tax Returns (ITR)';
    return {
      category: 'gst_tax_documents',
      subcategory: sub,
      confidencePct: 93,
      rationale: 'Matched GST return, GST registration, or income tax filing cues.',
    };
  }

  // B. Banking Documents (Bank Statements + Loan Statements / Sanction Letters)
  if (/sanction\s*letter|loan\s*repayment|emi\s*schedule|term\s*loan|loan\s*account|loan\s*statement|sidbi|bank\s*statement|current\s*account|savings\s*account|sbi|hdfc|icici|axis\s*bank|kotak|neft|rtgs|imps|passbook/.test(hay)) {
    const sub = /sanction/.test(hay)
      ? 'Loan Sanction Letters'
      : /repayment|emi|schedule/.test(hay)
        ? 'Loan Repayment Statements'
        : /loan\s*account|term\s*loan|facility/.test(hay)
          ? 'Existing Loan Account Statements'
          : 'Business Bank Statements (6–12 months)';
    return {
      category: 'banking_documents',
      subcategory: sub,
      confidencePct: 91,
      rationale: 'Matched bank statement, account activity, or institutional loan facility terms.',
    };
  }

  // A. Financial Statements
  if (/balance\s*sheet|profit\s*(and|&)\s*loss|p&l|pnl|cash\s*flow|audited\s*financial|provisional\s*financial|provisional\s*p|financial\s*statement|trial\s*balance|fy\s*\d{2}/.test(hay)) {
    const sub = /balance\s*sheet/.test(hay) && !/p&l|pnl|profit/.test(hay)
      ? 'Balance Sheet'
      : /cash\s*flow/.test(hay)
        ? 'Cash Flow Statement'
        : /audited/.test(hay)
          ? 'Audited Financial Statements'
          : /provisional/.test(hay)
            ? 'Provisional Financial Statements'
            : 'Profit and Loss Statement';
    return {
      category: 'financial_statements',
      subcategory: sub,
      confidencePct: 90,
      rationale: 'Matched Balance Sheet, Profit & Loss, Cash Flow, or FY statement cues.',
    };
  }

  // E. Business Registration Documents
  if (/udyam|msme\s*cert|pan\s*card|business\s*pan|incorporation|cin\b|partnership\s*deed|shop\s*act|gumasta|registration\s*cert|address\s*proof|utility\s*bill|electricity\s*bill|rent\s*agreement/.test(hay)) {
    const sub = /udyam|msme/.test(hay)
      ? 'Udyam Registration Certificate'
      : /pan/.test(hay)
        ? 'Business PAN Documentation'
        : /incorporation|cin\b/.test(hay)
          ? 'Certificate of Incorporation'
          : /partnership/.test(hay)
            ? 'Partnership Deed'
            : /address|utility|electricity|rent/.test(hay)
              ? 'Business Address Proof'
              : 'Business Registration Certificates';
    return {
      category: 'registration_documents',
      subcategory: sub,
      confidencePct: 90,
      rationale: 'Matched Udyam, PAN, incorporation, partnership deed, or address proof cues.',
    };
  }

  // D. Business Transaction Documents
  if (/invoice|inv[\s_-]?\d|bill|receipt|purchase\s*order|po[\s_-]?\d|receivable|payable|ar\s*aging|ap\s*aging|ageing|challan|settlement|supplier|customer|ledger/.test(hay)) {
    const sub = /purchase\s*order|po[\s_-]?\d/.test(hay)
      ? 'Purchase Orders'
      : /receivable|ar\s*ag/.test(hay)
        ? 'Accounts Receivable Statements'
        : /payable|ap\s*ag/.test(hay)
          ? 'Accounts Payable Statements'
          : /receipt|cash\s*register|payment\s*voucher/.test(hay)
            ? 'Payment Receipts'
            : /supplier|vendor|settlement/.test(hay)
              ? 'Supplier Invoices'
              : /purchase/.test(hay)
                ? 'Purchase Invoices'
                : /customer/.test(hay)
                  ? 'Customer Invoices'
                  : 'Sales Invoices';
    return {
      category: 'transaction_documents',
      subcategory: sub,
      confidencePct: 86,
      rationale: 'Matched commercial invoice, receipt, purchase order, or AR/AP schedule cues.',
    };
  }

  return {
    category: 'transaction_documents',
    subcategory: 'Sales Invoices',
    confidencePct: 55,
    rationale: 'No explicit filename keyword matched; verify category manually or run Gemini extraction.',
  };
}
