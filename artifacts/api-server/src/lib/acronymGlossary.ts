import { db } from "@workspace/db";
import { acronymGlossaryTable, acronymDocumentSourcesTable } from "@workspace/db/schema";
import { eq, notInArray, sql } from "drizzle-orm";
import { logger } from "./logger";

const HARDCODED_ACRONYMS: Record<string, string> = {
  "AA": "Approving Authority",
  "AAD": "Azure Active Directory",
  "ABLR": "Automated Baseline Log Review",
  "AFE": "Authority Furnished Equipment",
  "AFI": "Authority Furnished Information",
  "AI": "Artificial Intelligence",
  "APM": "Application Performance Monitoring",
  "APV": "Approved Procurement Value",
  "ASD": "Application Service Desk",
  "ATP": "Acceptance Test Plan",
  "BCP": "Business Continuity Plan",
  "CBC": "Cipher Block Chaining",
  "CDN": "Content Distribution Network",
  "CIS": "Center for Internet Security",
  "CM": "Change Management",
  "CMS": "Case Management System",
  "COI": "Conflict of Interest",
  "COTS": "Commercial Off-The-Shelf",
  "CPI": "Consumer Price Index",
  "CV": "Curriculum Vitae",
  "CVR": "Contract Variation Request",
  "DA": "Demand Aggregation",
  "DC": "Direct Contracting",
  "DDD": "Domain Driven Design",
  "DGP": "Digital Governance Platform",
  "DORA": "DevOps Research and Assessment",
  "DR": "Disaster Recovery",
  "DSS": "Digital Service Standards",
  "EOT": "Extension of Time",
  "EULA": "End User License Agreement",
  "EPV": "Estimated Procurement Value",
  "ESAPI": "Enterprise Security API",
  "FA": "Framework Agreement",
  "FAQ": "Frequently Asked Questions",
  "FFT": "Free Form Testing",
  "FM": "Facility Management",
  "FOC": "Free of Charge",
  "GCC": "Government Commercial Cloud",
  "GEBIZ": "Government Electronic Business",
  "GPFO": "Government Procurement Function Office",
  "GR": "Goods Receipt",
  "GSC": "GeBIZ Service Centre",
  "GTP": "GeBIZ Trading Partner",
  "HIPS": "Host Intrusion Protection",
  "HR": "Human Resource",
  "IA": "Implementation Advice",
  "ICT": "Information and Communications Technology",
  "IIR": "Incident Investigation Request",
  "IM": "Instruction Manual",
  "IP": "Intellectual Property",
  "ISMS": "Information Security Management System",
  "ITIL": "Information Technology Infrastructure Library",
  "ITQ": "Invitation to Quote",
  "ITSM": "IT Service Management",
  "ITT": "Invitation to Tender",
  "KMS": "Key Management Service",
  "KPI": "Key Performance Indicator",
  "KT": "Knowledge Transfer",
  "LD": "Liquidated Damages",
  "LOA": "Letter of Acceptance",
  "MAC": "Media Access Control",
  "MDM": "Master Data Management",
  "MFA": "Multi-Factor Authentication",
  "MOQ": "Minimum Order Quantity",
  "MSA": "Micro Service Architecture",
  "MTTR": "Mean Time to Recovery",
  "MVP": "Minimum Viable Product",
  "NAC": "Network Access Control",
  "NACL": "Network Access Control Lists",
  "NDA": "Non-Disclosure Agreement",
  "NEO": "Notice to Exercise Option",
  "NIPS": "Network Intrusion Prevention System",
  "NTP": "Networked Trade Platform",
  "OAS": "OpenAPI Specifications",
  "OEM": "Original Equipment Manufacturer",
  "OS": "Operating System",
  "OTP": "One-Time Password",
  "OWASP": "Open Web Application Security Project",
  "PC": "Period Contracts",
  "PGP": "Performance Guarantee Period",
  "PMP": "Project Management Plan",
  "PO": "Purchase Order",
  "PRD": "Product Requirements Document",
  "PRM": "Project Release Manager",
  "QA": "Quality Assurance",
  "QMS": "Quality Management System",
  "RACI": "Responsible Accountable Consulted Informed",
  "RAG": "Retrieval Augmented Generation",
  "RFQ": "Request for Quotation",
  "RPO": "Recovery Point Objective",
  "RTO": "Recovery Time Objective",
  "SCI": "Software Configuration Items",
  "SCOD": "Standing Committee on Debarment",
  "SCR": "Source Code Review",
  "SD": "Security Deposit",
  "SEED": "SEED MDM",
  "SEO": "Search Engine Optimisation",
  "SGTS": "Singapore Government Tech Stack",
  "SIEM": "Security Information and Event Management",
  "SIT": "System Integration Test",
  "SLA": "Service Level Agreement",
  "SOR": "Schedule of Rate",
  "SPOC": "Single Point of Contact",
  "SR": "Service Request",
  "SSDP": "Secure System Development Process",
  "SSP": "System Security Plan",
  "SVP": "Small Value Purchase",
  "SWQAT": "Software QA and Testing",
  "TCQ": "Tender Clarification Questionnaire",
  "TDD": "Test Driven Development",
  "TLS": "Transport Layer Security",
  "TOC": "Tender Opening Committee",
  "TRR": "Tender Recommendation Report",
  "UAT": "User Acceptance Test",
  "UI": "User Interface",
  "UOM": "Unit of Measure",
  "VA": "Variation Agreement",
  "VO": "Variation Order",
  "VOC": "Validation of Competency",
  "VPN": "Virtual Private Network",
  "WAF": "Web Application Firewall",
  "WCAG": "Web Content Accessibility Guidelines",
  "WOG": "Whole of Government",
  "XP": "Extreme Programming",
};

let cachedGlossary: Record<string, string> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60_000;

export async function seedAcronymGlossary(): Promise<void> {
  try {
    const entries = Object.entries(HARDCODED_ACRONYMS);
    for (const [acronym, fullForm] of entries) {
      await db
        .insert(acronymGlossaryTable)
        .values({ acronym, fullForm, seeded: true })
        .onConflictDoNothing({ target: acronymGlossaryTable.acronym });
    }
    const count = await db.select({ id: acronymGlossaryTable.id }).from(acronymGlossaryTable);
    logger.info({ total: count.length, attempted: entries.length }, "Acronym glossary seeded");
  } catch (err) {
    logger.warn({ err }, "Failed to seed acronym glossary, will use hardcoded fallback");
  }
}

export async function upsertAcronymsForDocument(
  acronyms: Map<string, string>,
  documentId: number,
): Promise<void> {
  for (const [acronym, fullForm] of acronyms) {
    const [row] = await db
      .insert(acronymGlossaryTable)
      .values({ acronym, fullForm, seeded: false })
      .onConflictDoNothing({ target: acronymGlossaryTable.acronym })
      .returning({ id: acronymGlossaryTable.id });

    let glossaryId: number;
    if (row) {
      glossaryId = row.id;
    } else {
      const existing = await db
        .select({ id: acronymGlossaryTable.id })
        .from(acronymGlossaryTable)
        .where(eq(acronymGlossaryTable.acronym, acronym))
        .limit(1);
      if (existing.length === 0) continue;
      glossaryId = existing[0].id;
    }

    await db
      .insert(acronymDocumentSourcesTable)
      .values({ glossaryId, documentId })
      .onConflictDoNothing();
  }
  invalidateAcronymCache();
}

export async function removeAcronymsForDocument(documentId: number): Promise<void> {
  try {
    await db
      .delete(acronymDocumentSourcesTable)
      .where(eq(acronymDocumentSourcesTable.documentId, documentId));

    await db.execute(sql`
      DELETE FROM acronym_glossary
      WHERE seeded = false
        AND id NOT IN (
          SELECT glossary_id FROM acronym_document_sources
        )
    `);

    invalidateAcronymCache();
  } catch (err) {
    logger.warn({ err, documentId }, "Failed to clean up acronyms for deleted document, proceeding with deletion");
  }
}

export async function getAcronymGlossary(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGlossary && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedGlossary;
  }

  try {
    const rows = await db.select().from(acronymGlossaryTable);
    const glossary: Record<string, string> = {};
    for (const row of rows) {
      glossary[row.acronym] = row.fullForm;
    }
    if (Object.keys(glossary).length > 0) {
      cachedGlossary = glossary;
      cacheTimestamp = now;
      return glossary;
    }
  } catch (err) {
    logger.warn({ err }, "Failed to load acronym glossary from DB, using hardcoded fallback");
  }

  cachedGlossary = { ...HARDCODED_ACRONYMS };
  cacheTimestamp = now;
  return cachedGlossary;
}

export function invalidateAcronymCache(): void {
  cachedGlossary = null;
  cacheTimestamp = 0;
}

export async function expandAcronyms(query: string): Promise<string> {
  const glossary = await getAcronymGlossary();
  const words = query.trim().split(/\s+/);

  const expansions: string[] = [];
  for (const word of words) {
    const clean = word.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (glossary[clean]) {
      expansions.push(glossary[clean]);
    }
  }

  if (expansions.length > 0) {
    return `${query.trim()} ${expansions.join(" ")}`;
  }

  return query.trim();
}
