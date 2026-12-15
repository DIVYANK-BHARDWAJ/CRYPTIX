import {
  AnswerFieldInputType,
  AnswerFieldValidationType,
  ClueDifficulty,
} from '@prisma/client';

export interface ProductionFieldTemplate {
  fieldKey: string;
  label: string;
  inputType: AnswerFieldInputType;
  validationType: AnswerFieldValidationType;
  displayOrder: number;
  required: boolean;
  unit: string | null;
  roundingHint: string | null;
  validationConfig?: Record<string, unknown>;
}

export interface ProductionChallengeTemplate {
  order: number;
  title: string;
  difficulty: ClueDifficulty;
  points: number;
  questionText: string;
  resources: Array<{ displayName: string; originalFileName: string; mimeType: string }>;
  fields: ProductionFieldTemplate[];
}

export const PRODUCTION_QUESTION_BANK: ProductionChallengeTemplate[] = [
  {
    order: 1,
    title: 'The Money That Never Existed',
    difficulty: ClueDifficulty.MEDIUM,
    points: 100,
    questionText:
      'Eighteen months after founding NEXORA Technologies, the company stands weeks away from its flagship product launch when your Chief Financial Officer resigns without warning ahead of an emergency board expenditure vote. Management insists the automated treasury dashboard proves NEXORA holds ample liquidity to sustain operations for several months. Yet the outgoing CFO left a stark warning: the figures displayed on the dashboard are arithmetically accurate, but what those figures represent is fundamentally misleading. Operations is pressing for immediate hardware procurement approval while the next institutional financing round remains delayed.\n\nYour systems engineering team recently migrated historical accounting feeds into a unified ledger, and customer success separately manages refundable enterprise escrow deposits. If the board authorizes new commitments based on inflated liquidity, NEXORA could breach its legally protected reserve before the quarter closes. Reconstruct the company’s true unrestricted operating capital from the bank and ledger records, pinpoint the duplicated migration source reference, establish the authoritative protected emergency reserve under current board policy, and calculate how many complete whole months of net cash burn NEXORA can survive without breaching that reserve. Submit all four verified treasury findings in INR.',
    resources: [
      { displayName: 'Accounting Records Workbook', originalFileName: 'Accounting_Records.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { displayName: 'Board Resolutions Archive', originalFileName: 'Board_Resolutions.pdf', mimeType: 'application/pdf' },
      { displayName: 'Treasury Financial Report', originalFileName: 'Financial_Report.pdf', mimeType: 'application/pdf' },
      { displayName: 'Internal Finance Correspondence', originalFileName: 'Internal_Correspondence.pdf', mimeType: 'application/pdf' },
    ],
    fields: [
      { fieldKey: 'unrestrictedCapital', label: 'Verified unrestricted capital', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 1, required: true, unit: 'INR', roundingHint: 'Exact whole INR amount' },
      { fieldKey: 'duplicateLedgerRef', label: 'Duplicate ledger reference', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 2, required: true, unit: null, roundingHint: 'Exact source reference code (format: DEP-NN)' },
      { fieldKey: 'authoritativeReserve', label: 'Authoritative emergency reserve', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 3, required: true, unit: 'INR', roundingHint: 'Exact whole INR amount' },
      { fieldKey: 'runwayMonths', label: 'Remaining complete months of runway', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 4, required: true, unit: 'months', roundingHint: 'Whole completed months (floor)' },
    ],
  },
  {
    order: 2,
    title: 'The Customers Who Do Not Exist',
    difficulty: ClueDifficulty.MEDIUM,
    points: 100,
    questionText:
      'With investor due diligence scheduled within days, NEXORA’s marketing director prepares a celebratory growth deck showcasing record enterprise adoption and surging monthly recurring revenue. However, a senior revenue operations analyst privately flags that the customer relationship management export counts raw CRM rows rather than distinct economic customers. The sales director strongly denies any intentional misrepresentation, arguing that every row in the database corresponds to a legitimately provisioned workspace.\n\nPresenting inflated customer counts or overstated recurring revenue during a rescue financing negotiation would expose NEXORA and its founders to severe legal and reputational liability. Investors will only accept figures reconciled under the strict accounting convention agreed during the finance alignment meeting. Reconcile the CRM subscription export against actual settled payments, refunds, account statuses, billing organization identities, and annual-to-monthly normalization rules. Determine the verified count of unique paying organizations, the corrected monthly recurring revenue in INR, and the identifier of the single account row responsible for the largest overstatement against the investor draft. Submit all three verified commercial metrics.',
    resources: [
      { displayName: 'Confidential Sales Transcript', originalFileName: 'Confidential_Sales_Transcript.pdf', mimeType: 'application/pdf' },
      { displayName: 'Customer Subscription Database', originalFileName: 'Customer_Database.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { displayName: 'Investor Growth Draft Report', originalFileName: 'Growth_Report.pdf', mimeType: 'application/pdf' },
      { displayName: 'Revenue Operations Policy', originalFileName: 'Meeting_Records.pdf', mimeType: 'application/pdf' },
    ],
    fields: [
      { fieldKey: 'payingOrganizations', label: 'Verified paying organization count', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 1, required: true, unit: 'organizations', roundingHint: 'Whole integer count' },
      { fieldKey: 'monthlyRecurringRevenue', label: 'Corrected monthly recurring revenue', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 2, required: true, unit: 'INR', roundingHint: 'Exact whole INR per month' },
      { fieldKey: 'largestOverstatedAccount', label: 'Largest falsely reported contribution identifier', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 3, required: true, unit: null, roundingHint: 'Account identifier (format: A0N)' },
    ],
  },
  {
    order: 3,
    title: 'The Contract Within the Contract',
    difficulty: ClueDifficulty.MEDIUM,
    points: 100,
    questionText:
      'Five enterprise prospects have issued commercial proposals awaiting founder signature, and sales leadership urges immediate execution of the highest-value deal to stabilize NEXORA’s cash outlook. Yet general counsel cautions that the contract summary circulating on the sales channel relies on an unexecuted draft rather than the legally binding agreements currently in force. Master commercial restrictions, subsequent amendments, and a scanned board exception govern which corporate groups NEXORA may contract with and how signing caps are calculated.\n\nExecuting an unauthorized agreement or exceeding delegated founder signing limits would render the contract voidable and trigger breach-of-governance remedies at the worst possible moment. Examine the master commercial archive, the executed versus draft amendments, the board’s delegated authority correspondence, the active customer proposal schedule, and the signed board exception scan. Identify the highest-value proposal that founders may legally execute without further board escalation, cite the governing executed amendment, report the full committed contractual value in INR, and specify the applicable authorization clause.',
    resources: [
      { displayName: 'Commercial Agreement Archive', originalFileName: 'Commercial_Agreements.pdf', mimeType: 'application/pdf' },
      { displayName: 'Customer Proposals Schedule', originalFileName: 'Customer_Proposals.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { displayName: 'Legal Authorization Memo', originalFileName: 'Legal_Correspondence.pdf', mimeType: 'application/pdf' },
      { displayName: 'Signed Board Exception Scan', originalFileName: 'Signed_Approval.png', mimeType: 'image/png' },
    ],
    fields: [
      { fieldKey: 'eligibleProposalId', label: 'Eligible proposal ID', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 1, required: true, unit: null, roundingHint: 'Proposal ID (e.g., P02)' },
      { fieldKey: 'governingAmendmentId', label: 'Governing amendment ID', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 2, required: true, unit: null, roundingHint: 'Executed amendment ID (e.g., AM-02)' },
      { fieldKey: 'totalContractValue', label: 'Total contractual value', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 3, required: true, unit: 'INR', roundingHint: 'Full multi-year committed INR value' },
      { fieldKey: 'authorizationClause', label: 'Applicable authorization clause', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 4, required: true, unit: null, roundingHint: 'Clause identifier (e.g., B7)' },
    ],
  },
  {
    order: 4,
    title: 'The Ghost in the Ledger',
    difficulty: ClueDifficulty.HARD,
    points: 100,
    questionText:
      'NEXORA’s corporate bank flags multiple high-value outgoing disbursements for manual review. Accounts payable insists that every transfer matched an approved vendor invoice, and the automated payment monitor marked all disbursements compliant. However, informal procurement chat messages suggest that a supplier requested an urgent settlement bank account change during business hours, raising the risk that funds were wired before formal treasury authorization took effect.\n\nFalsely accusing an innocent supplier of fraud would sever a critical vendor relationship, whereas overlooking an unauthorized settlement leaves NEXORA exposed to an unrecovered cash loss that directly impacts its survival runway. Reconcile the bank settlement ledger, vendor master records, invoice registry, UTC approval logs, local IST settlement timestamps, and procurement chat evidence. Distinguish reversed transfers and properly authorized payments from any settled transfer executed to an unapproved destination account. Report the unauthorized transaction ID, the affected vendor ID, the relevant beneficiary change approval reference, and the exact unrecovered financial exposure in INR.',
    resources: [
      { displayName: 'Beneficiary Approval Logs', originalFileName: 'Approval_Logs.json', mimeType: 'application/json' },
      { displayName: 'Financial Transactions Ledger', originalFileName: 'Financial_Transactions.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { displayName: 'Payment & Settlement Policies', originalFileName: 'Payment_Policies.pdf', mimeType: 'application/pdf' },
      { displayName: 'Procurement Chat Capture', originalFileName: 'Procurement_Chat.png', mimeType: 'image/png' },
    ],
    fields: [
      { fieldKey: 'unauthorizedTransactionId', label: 'Unauthorized transaction ID', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 1, required: true, unit: null, roundingHint: 'Transaction ID (e.g., TX72)' },
      { fieldKey: 'affectedVendorId', label: 'Affected vendor ID', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 2, required: true, unit: null, roundingHint: 'Vendor ID (e.g., V2)' },
      { fieldKey: 'approvalReference', label: 'Relevant approval reference', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 3, required: true, unit: null, roundingHint: 'Approval reference ID (e.g., AP91)' },
      { fieldKey: 'unrecoveredExposure', label: 'Unrecovered financial exposure', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 4, required: true, unit: 'INR', roundingHint: 'Exact whole INR amount' },
    ],
  },
  {
    order: 5,
    title: 'The Launch That Never Happened',
    difficulty: ClueDifficulty.HARD,
    points: 100,
    questionText:
      'Minutes before NEXORA’s flagship enterprise launch, production checkout endpoints begin returning HTTP 503 errors across customer regions. On-call alerts light up simultaneously across multiple microservices, triggering sharp disagreement within engineering. One group advocates restarting the primary database cluster to relieve retry pressure, another proposes scaling checkout replicas, and a third suspects the most recent deployment bundle.\n\nComplicating the decision, a mandatory security patch was rolled out during the same maintenance window; an indiscriminate rollback to an older release could restore routing while reopening a critical vulnerability. Using the service topology diagram, distributed request traces, deployment version history, and engineering incident notes—including documented host clock offsets—reconstruct the true causal failure chain. Identify the root-cause service, the failing configuration reference, the safe recovery action that restores routing while preserving the mandatory security patch, and the earliest causal trace ID after clock correction.',
    resources: [
      { displayName: 'Deployment History & Audit', originalFileName: 'Deployment_History.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { displayName: 'Engineering Incident Postmortem', originalFileName: 'Engineering_Incident.pdf', mimeType: 'application/pdf' },
      { displayName: 'Production Service Architecture', originalFileName: 'Production_Architecture.png', mimeType: 'image/png' },
      { displayName: 'Distributed Production Traces', originalFileName: 'Production_Traces.json', mimeType: 'application/json' },
    ],
    fields: [
      { fieldKey: 'rootCauseService', label: 'Root-cause service', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 1, required: true, unit: null, roundingHint: 'Service name (e.g., Router)' },
      { fieldKey: 'failedConfigReference', label: 'Failed configuration reference', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 2, required: true, unit: null, roundingHint: 'Configuration ID (e.g., CFG9)' },
      { fieldKey: 'safeRecoveryAction', label: 'Safe recovery action', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 3, required: true, unit: null, roundingHint: 'Recovery action ID (e.g., R2)' },
      { fieldKey: 'earliestCausalTraceId', label: 'Earliest causal trace ID', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 4, required: true, unit: null, roundingHint: 'Trace ID (e.g., TR11)' },
    ],
  },
  {
    order: 6,
    title: 'Growth at Any Cost',
    difficulty: ClueDifficulty.HARD,
    points: 100,
    questionText:
      'To demonstrate commercial momentum before the board reconvenes, product and marketing propose four competing pricing experiments. Headline projections make high-price tiers appear overwhelmingly profitable, but finance warns that departmental acquisition spending, non-refundable payment processing fees, and revised cloud infrastructure billing tiers were omitted from the marketing model. Moreover, promotional infrastructure credits have recently expired.\n\nPursuing a strategy that fails the board’s minimum retained-customer threshold or burns cash through hidden unit-economics losses would jeopardize NEXORA’s survival. Cross-reference the pricing experiment workbook and campaign ledger against customer telemetry usage, the active cloud provider billing schedule, and executive meeting rules. Compute the retained paying customer count and true monthly financial contribution for each experiment, and select the optimal pricing plan meeting the retention floor. Report the plan identifier, retained paying customer count, corrected monthly contribution in INR, and applicable cloud billing tier.',
    resources: [
      { displayName: 'Customer Usage Telemetry', originalFileName: 'Customer_Telemetry.json', mimeType: 'application/json' },
      { displayName: 'Executive Unit Economics Notes', originalFileName: 'Executive_Meeting_Notes.pdf', mimeType: 'application/pdf' },
      { displayName: 'Cloud Infrastructure Agreement', originalFileName: 'Infrastructure_Agreement.pdf', mimeType: 'application/pdf' },
      { displayName: 'Pricing Experiments & Ledger', originalFileName: 'Pricing_Experiments.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    ],
    fields: [
      { fieldKey: 'optimalPlanId', label: 'Optimal pricing strategy', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 1, required: true, unit: null, roundingHint: 'Plan ID (e.g., P4)' },
      { fieldKey: 'retainedCustomers', label: 'Retained customer count', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 2, required: true, unit: 'customers', roundingHint: 'Whole integer count' },
      { fieldKey: 'monthlyContribution', label: 'Correct monthly financial contribution', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 3, required: true, unit: 'INR', roundingHint: 'Exact whole INR amount' },
      { fieldKey: 'billingTier', label: 'Applicable infrastructure billing tier', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 4, required: true, unit: null, roundingHint: 'Tier letter (A or B)' },
    ],
  },
  {
    order: 7,
    title: 'The Price of Survival',
    difficulty: ClueDifficulty.EXPERT,
    points: 100,
    questionText:
      'Five institutional and strategic investors submit competing rescue financing term sheets as NEXORA’s liquidity tightens. Headline valuations vary sharply, and several offers bundle secondary share purchases from existing non-founder holders alongside primary capital injections or pre-investment option pool expansions. Meanwhile, the corporate secretary discovers that a previously issued convertible financing instrument was omitted from the summary table used during preliminary negotiations.\n\nAccepting a term sheet that breaches the founders’ minimum ownership threshold or grants an unacceptable investor veto would surrender control of NEXORA, whereas miscalculating secondary proceeds would overstate actual cash entering the company’s treasury. Evaluate all five term sheets against the complete capitalization table, executed governance rules, and the confidential investor negotiation transcript. Identify the compliant investor offer maximizing net new primary capital received by NEXORA, and report the resulting post-transaction fully diluted founder ownership percentage (to two decimal places), net new company cash in INR, and total post-investment diluted share count.',
    resources: [
      { displayName: 'Capitalization Table & Register', originalFileName: 'Capitalization_Table.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { displayName: 'Confidential Investor Transcript', originalFileName: 'Confidential_Investor_Transcript.pdf', mimeType: 'application/pdf' },
      { displayName: 'Corporate Governance Policy', originalFileName: 'Corporate_Governance.pdf', mimeType: 'application/pdf' },
      { displayName: 'Rescue Investment Term Sheets', originalFileName: 'Investment_Term_Sheets.pdf', mimeType: 'application/pdf' },
    ],
    fields: [
      { fieldKey: 'eligibleInvestorId', label: 'Eligible investor ID', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 1, required: true, unit: null, roundingHint: 'Investor ID (e.g., I5)' },
      { fieldKey: 'founderOwnershipPercent', label: 'Fully diluted founder ownership', inputType: AnswerFieldInputType.PERCENTAGE, validationType: AnswerFieldValidationType.PERCENTAGE, displayOrder: 2, required: true, unit: '%', roundingHint: 'Percentage rounded to 2 decimal places (e.g., 53.85)', validationConfig: { scale: 2 } },
      { fieldKey: 'newCompanyCash', label: 'Net new capital received by company', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 3, required: true, unit: 'INR', roundingHint: 'Primary company cash only (INR)' },
      { fieldKey: 'postInvestmentShares', label: 'Post-investment share count', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 4, required: true, unit: 'shares', roundingHint: 'Whole integer diluted shares' },
    ],
  },
  {
    order: 8,
    title: 'The Invisible Supply Chain',
    difficulty: ClueDifficulty.EXPERT,
    points: 100,
    questionText:
      'NEXORA has committed to an urgent enterprise hardware delivery contract, but its primary manufacturing partner unexpectedly defaults seven days before the customer deadline. Four alternative suppliers claim they can fulfill the order rapidly at competitive quotations. However, procurement alerts warn that seemingly independent vendors may share underlying manufacturing facilities, regional transport disruptions have closed a key corridor, and mandatory quality inspection days count toward total delivery lead time.\n\nDelivering fewer usable units than contracted or missing the seven-day fulfillment window triggers immediate contract termination. Reconstruct the manufacturing facility dependencies, defective unit rates, inspection lead times, active transport routes, and conditional combined-shipment discounts across the supplier database, logistics network map, customer contract, and procurement updates. Select exactly two suppliers from distinct facilities and one valid route per supplier that together satisfy the minimum usable unit requirement by day seven at the lowest possible total cost. Submit the supplier pair, route pair, combined usable units, and minimum total procurement cost in INR.',
    resources: [
      { displayName: 'Customer Delivery Contract', originalFileName: 'Customer_Contract.pdf', mimeType: 'application/pdf' },
      { displayName: 'Logistics Route Network Map', originalFileName: 'Logistics_Network.png', mimeType: 'image/png' },
      { displayName: 'Procurement Route Bulletin', originalFileName: 'Procurement_Updates.pdf', mimeType: 'application/pdf' },
      { displayName: 'Supplier Quotes & Inspections', originalFileName: 'Supplier_Database.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    ],
    fields: [
      { fieldKey: 'supplierPair', label: 'Selected supplier combination', inputType: AnswerFieldInputType.IDENTIFIER_SET, validationType: AnswerFieldValidationType.UNORDERED_SET, displayOrder: 1, required: true, unit: null, roundingHint: 'Two supplier IDs (e.g., S1, S4 or S1-S4)', validationConfig: { expectedCardinality: 2, splitHyphen: true } },
      { fieldKey: 'routePair', label: 'Selected transportation route combination', inputType: AnswerFieldInputType.IDENTIFIER_SET, validationType: AnswerFieldValidationType.UNORDERED_SET, displayOrder: 2, required: true, unit: null, roundingHint: 'Two route IDs (e.g., R1, R4 or R1-R4)', validationConfig: { expectedCardinality: 2, splitHyphen: true } },
      { fieldKey: 'usableUnits', label: 'Total usable delivered units', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 3, required: true, unit: 'units', roundingHint: 'Whole integer units' },
      { fieldKey: 'minimumTotalCost', label: 'Minimum total procurement cost', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 4, required: true, unit: 'INR', roundingHint: 'Exact whole INR after discounts' },
    ],
  },
  {
    order: 9,
    title: 'The Market That Was a Mirage',
    difficulty: ClueDifficulty.EXPERT,
    points: 100,
    questionText:
      'Sales leadership proposes immediate international expansion into four candidate markets supported by aggressive first-quarter revenue forecasts. Before committing scarce capital, the board commissioned an independent due diligence audit and regulatory compliance review. Early findings indicate that several headline customer commitments come from duplicate parent entities, one market’s regulatory approval has already expired, and NEXORA’s engineering implementation capacity is tightly constrained by existing signed obligations.\n\nEntering an expired regulatory jurisdiction or overcommitting implementation capacity would strand expansion capital and cripple domestic operations. Cross-examine the expansion projections workbook, customer commitment schedule, regulatory approval register, independent due diligence report, and executed board directive. Filter out expired markets, deduplicate mirrored parent commitments, enforce the net remaining implementation capacity limit, and convert verified USD revenue using the board-approved exchange rate. Identify the compliant market delivering the highest first-quarter net contribution, along with its verified customer demand, remaining implementation capacity after selection, and corrected first-quarter contribution in INR.',
    resources: [
      { displayName: 'Executed Expansion Directive', originalFileName: 'Board_Directive.png', mimeType: 'image/png' },
      { displayName: 'Expansion Projections & Pipeline', originalFileName: 'Expansion_Projections.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { displayName: 'Independent Due Diligence Report', originalFileName: 'Independent_Due_Diligence.pdf', mimeType: 'application/pdf' },
      { displayName: 'Regulatory Approval Register', originalFileName: 'Regulatory_Register.json', mimeType: 'application/json' },
    ],
    fields: [
      { fieldKey: 'selectedMarketId', label: 'Selected market ID', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 1, required: true, unit: null, roundingHint: 'Market ID (e.g., M2)' },
      { fieldKey: 'verifiedDemand', label: 'Verified customer demand', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 2, required: true, unit: 'units', roundingHint: 'Whole integer units' },
      { fieldKey: 'remainingCapacity', label: 'Remaining implementation capacity', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 3, required: true, unit: 'slots', roundingHint: 'Whole integer remaining slots' },
      { fieldKey: 'quarterContribution', label: 'Corrected first-quarter contribution', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 4, required: true, unit: 'INR', roundingHint: 'Exact whole INR contribution' },
    ],
  },
  {
    order: 10,
    title: "The Founder's Final Decision",
    difficulty: ClueDifficulty.EXPERT,
    points: 100,
    questionText:
      'NEXORA’s emergency board meeting enters its final vote. Six ninety-day rescue strategies combine new financing, cost schedules, operational capacity commitments, and compliance waivers. Several executive briefs still rely on unverified cash balances, inflated recurring revenue, or unadjusted loss figures that your earlier forensic investigations already disproved. Meanwhile, an unsigned compliance draft circulates alongside the executed compliance register, and engineering dependencies prohibit any strategy that disables mandatory security patches.\n\nRetrieve your verified findings from Case 01 (unrestricted capital and protected reserve), Case 02 (corrected monthly recurring revenue), and Case 04 (unrecovered financial exposure) from your Investigation Notebook—ensuring no cash item is double-counted. Apply the executed emergency board directive formula and constraints across all six rescue packages, cost schedules, executed compliance records, and operational dependency flags. Identify the only optimal and feasible rescue strategy maximizing ninety-day ending cash above the protected reserve, and report the strategy ID, projected ending cash in INR, final founder ownership percentage, remaining operational capacity, and governing board directive reference.',
    resources: [
      { displayName: 'Executed Compliance Dossier', originalFileName: 'Compliance_Dossier.pdf', mimeType: 'application/pdf' },
      { displayName: 'Emergency Board Directive', originalFileName: 'Emergency_Board_Directive.pdf', mimeType: 'application/pdf' },
      { displayName: 'Operational Dependencies Log', originalFileName: 'Operational_Dependencies.json', mimeType: 'application/json' },
      { displayName: 'Rescue Strategies & Cost Schedule', originalFileName: 'Rescue_Strategies.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    ],
    fields: [
      { fieldKey: 'optimalStrategyId', label: 'Optimal rescue strategy', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 1, required: true, unit: null, roundingHint: 'Strategy ID (e.g., Z5)' },
      { fieldKey: 'endingCash', label: 'Projected ninety-day cash balance', inputType: AnswerFieldInputType.CURRENCY, validationType: AnswerFieldValidationType.CURRENCY, displayOrder: 2, required: true, unit: 'INR', roundingHint: 'Exact whole INR ending cash' },
      { fieldKey: 'founderOwnershipPercent', label: 'Final founder ownership', inputType: AnswerFieldInputType.PERCENTAGE, validationType: AnswerFieldValidationType.PERCENTAGE, displayOrder: 3, required: true, unit: '%', roundingHint: 'Percentage (e.g., 57 or 57.00)', validationConfig: { scale: 2 } },
      { fieldKey: 'remainingCapacity', label: 'Remaining operational capacity', inputType: AnswerFieldInputType.INTEGER, validationType: AnswerFieldValidationType.INTEGER, displayOrder: 4, required: true, unit: 'units', roundingHint: 'Whole integer remaining capacity' },
      { fieldKey: 'governingDirective', label: 'Governing board directive reference', inputType: AnswerFieldInputType.IDENTIFIER, validationType: AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER, displayOrder: 5, required: true, unit: null, roundingHint: 'Directive code (e.g., BD90)' },
    ],
  },
];
