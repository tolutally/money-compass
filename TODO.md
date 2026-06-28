# TODO / Scope creep parking lot

Things noticed during the build that aren't in the current week's scope. Don't act on these until they fit a week's plan.

## v1.x (after v1 ships)

- _empty_

## v2 ideas

- _empty_

## Bugs

- _empty_

## Known limitations (v1)

- Scotia installment offset pattern: when you enroll a purchase in installments, Scotia posts the charge AND an offsetting credit, then future installments hit as smaller monthly debits. Current pipeline parses both as separate transactions (purchase + refund). The future installment debits will be categorized as new expenses, which means the same purchase gets counted twice. Manual: mark the offsetting credit as "transfer" to suppress it. Fix in v2 with a paired-transaction detector.

- Uber "correction" rows on Scotia bank: cancelled trips show as pos purchase + correction. Both will land in the review screen. Manual: mark both as "transfer" or delete. Detect-and-pair in v2.

- "Venn" autodeposits (RBC chequing): recurring $2,000-2,400 deposits with description "e-Transfer - Autodeposit Venn". Source unclear (contracting client? side business? grant?). Currently triaged as "income" but unclear which income subcategory. Manual review required until pattern is named.

- Generic "Loan payment 611.96" with no merchant name: probably car loan but could be other term loan. Categorizer will guess; user should verify.

- "Misc Payment PCF PAD W/D": PC Financial pre-authorized debit, $16.04. Could be PC Mastercard payment (transfer) or PC subscription (expense). User must specify.

- Multi-line PDF transactions: parser combines them but if a transaction has 3+ lines (e.g. CC with foreign currency), the auth code line may bleed into description. Spot-check on review.
