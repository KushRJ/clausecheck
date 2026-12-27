// ClauseCheck — bundled fictional sample contracts.
// Embedded in JS (no fetch) so samples load instantly, including from file://.
// All parties, amounts and terms are invented. These are NOT real contracts
// and must not be used as legal templates.

export const SAMPLE_CONTRACTS = [
  {
    id: 'vendor-msa',
    name: 'Vendor MSA (complete)',
    kind: 'Master Services Agreement',
    blurb: 'A balanced, complete fictional MSA — every expected clause present, capped liability, manual renewal.',
    text: `MASTER SERVICES AGREEMENT

This Master Services Agreement (the "Agreement") is entered into by and between Northwind Retail Pvt. Ltd. ("Customer") and CloudServe Technologies Inc. ("Provider"). The Effective Date of this Agreement is 1 January 2027.

1. Services. Provider will provide cloud migration, managed support and reporting services as described in each signed statement of work.

2. Term. The initial term of this Agreement shall be three (3) years from the Effective Date, unless terminated earlier under Section 5.

3. Renewal. This Agreement does not automatically renew. It may be renewed only by a signed written agreement between the parties, which the parties will discuss at least sixty (60) days before expiry of the then-current term.

4. Fees and Payment. Customer will pay Provider fees of USD 120,000 per year for the services. Each undisputed invoice is payable Net 30, that is, within thirty (30) days of the invoice date. Late amounts bear interest at 1% per month.

5. Termination. Either party may terminate this Agreement for convenience on ninety (90) days' prior written notice. Either party may terminate for cause if the other party materially breaches this Agreement and fails to cure the breach within thirty (30) days after receiving written notice of the breach.

6. Confidentiality. Each party will keep the other party's Confidential Information confidential and will use it only to perform this Agreement. The confidentiality obligations in this Section survive for three (3) years following termination or expiry of this Agreement.

7. Intellectual Property. Customer owns all Customer Data and materials it provides. Provider retains ownership of its platform, tools and pre-existing intellectual property. Provider grants Customer a non-exclusive licence to use deliverables for its internal business purposes.

8. Indemnity. Each party shall indemnify the other party against third-party claims arising from its negligence, wilful misconduct or infringement of intellectual property rights. Indemnity payments under this Section are subject to the liability cap in Section 9.

9. Limitation of Liability. Neither party's aggregate liability under this Agreement shall exceed USD 250,000. Neither party is liable for indirect or consequential loss, except for breaches of confidentiality or intellectual property infringement.

10. Data Protection. Provider will process personal data only on Customer's documented instructions and in compliance with the Digital Personal Data Protection Act, 2023 and, where applicable, the GDPR. Provider will notify Customer of a confirmed personal data breach within seventy-two (72) hours of becoming aware of it.

11. Notices. All notices under this Agreement must be in writing and sent by email to the addresses in the signature block, with a copy by courier. A notice sent by email is deemed received on the next business day.

12. Governing Law. This Agreement is governed by the laws of India. The courts in Bengaluru, Karnataka shall have exclusive jurisdiction over disputes arising under this Agreement.`,
  },
  {
    id: 'nda',
    name: 'NDA (short)',
    kind: 'Non-Disclosure Agreement',
    blurb: 'A short fictional mutual NDA — only the clauses an NDA needs are expected, so it is not penalised for having no payment terms.',
    text: `MUTUAL NON-DISCLOSURE AGREEMENT

This Mutual Non-Disclosure Agreement (the "Agreement") is entered into by and between Aaranya Health Pvt. Ltd. ("Disclosing Party") and Mehta Analytics LLP ("Receiving Party"). The Effective Date of this Agreement is 10 February 2027.

1. Purpose. The parties wish to exchange confidential information to evaluate a possible analytics pilot.

2. Term. The term of this Agreement shall be two (2) years from the Effective Date.

3. Confidentiality. Each party agrees to keep the other party's Confidential Information secret, to use it only for the Purpose, and not to disclose it to any third party. The confidentiality obligations in this Section survive for three (3) years after disclosure of the relevant Confidential Information.

4. Termination. Either party may terminate this Agreement for convenience on thirty (30) days' prior written notice. Termination does not affect confidentiality obligations that have already accrued.

5. Notices. All notices under this Agreement must be in writing and sent by email to the addresses in the signature block. A notice sent by email is deemed received on the next business day.

6. Governing Law. This Agreement is governed by the laws of India. The courts in Mumbai, Maharashtra shall have exclusive jurisdiction over disputes arising under this Agreement.`,
  },
  {
    id: 'saas-terms',
    name: 'SaaS terms (risky)',
    kind: 'SaaS Subscription Terms',
    blurb: 'Deliberately risky fictional SaaS terms: no liability cap, no governing law, auto-renewal on 15 days’ notice, and an uncapped indemnity.',
    text: `SAAS SUBSCRIPTION TERMS

These SaaS Subscription Terms (the "Terms") are entered into by and between BrightCart Inc. ("Customer") and NimbusStack LLC ("Provider"). The Effective Date of these Terms is 15 February 2027.

1. Service. Provider will make its inventory analytics platform available to Customer on a subscription basis.

2. Term. The initial term of these Terms shall be twelve (12) months from the Effective Date.

3. Renewal. These Terms will automatically renew for successive twelve (12) month periods unless Customer gives written notice of non-renewal at least fifteen (15) days before the end of the then-current term. Provider may increase the subscription fees by up to 15% at each renewal.

4. Fees and Payment. Customer will pay subscription fees of USD 48,000 per year. Each invoice is payable Net 15, that is, within fifteen (15) days of the invoice date.

5. Termination. Provider may suspend or terminate Customer's access immediately and without notice for any reason. Customer may terminate for convenience on ninety (90) days' prior written notice, with no refund of prepaid fees.

6. Confidentiality. Each party will keep the other party's Confidential Information confidential. The confidentiality obligations in this Section survive for two (2) years following termination of these Terms.

7. Intellectual Property. Provider owns all feedback, usage data and derivative works arising from Customer's use of the service, and Customer assigns all rights in feedback to Provider on a perpetual, royalty-free basis.

8. Indemnity. Customer shall indemnify and hold harmless Provider against all claims, losses, damages and expenses of any kind arising from Customer's use of the service. Customer's indemnity obligations are uncapped and unlimited and are not subject to any cap or limitation whatsoever.

9. Data Protection. Provider will process personal data in accordance with applicable privacy laws and will notify Customer of a confirmed personal data breach within seventy-two (72) hours of becoming aware of it.

10. Notices. All notices under these Terms must be in writing and sent by email to the addresses on the order form. A notice sent by email is deemed received on the next business day.`,
  },
];
