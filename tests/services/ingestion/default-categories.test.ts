import { test } from "vitest";
import assert from "node:assert/strict";
import { classifyTransaction, type ClassificationInput } from "../../../src/services/ingestion/classifier";
import { getOperationDefault } from "../../../src/services/ingestion/classification-rules";
import { categorizeTransaction, type CategoryCandidate } from "../../../src/services/ingestion/categorizer";

const rows: CategoryCandidate[] = [
  ...["money-sent", "bill-payments", "merchant-payments", "airtime-data", "utilities", "other-expenses", "groceries"].map(slug => ({ id: slug, slug, type: "EXPENSE" as const, isArchived: false })),
  ...["money-received", "other-income", "salary"].map(slug => ({ id: slug, slug, type: "INCOME" as const, isArchived: false })),
];
function payment(operation: ClassificationInput["operation"], counterparty = "EXAMPLE COMPANY", direction: ClassificationInput["direction"] = "DEBIT"): ClassificationInput {
  return { provider: "MPESA", operation, direction, counterparty, needsReview: false, warnings: [] } as ClassificationInput;
}
function categorized(parsed: ClassificationInput, categories = rows, explicit?: string, merchant?: string, override?: Parameters<typeof classifyTransaction>[1]) {
  const result = classifyTransaction(parsed, override);
  assert.equal(result.status, "CLASSIFIED");
  if (result.status !== "CLASSIFIED") throw new Error(result.message);
  const fallback = getOperationDefault(parsed);
  return categorizeTransaction(result, categories, explicit, merchant, fallback?.type === result.type ? fallback.categorySlug : null);
}
for (const [operation, direction, type, category] of [
  ["PAY_BILL", "DEBIT", "EXPENSE", "bill-payments"],
  ["BUY_GOODS", "DEBIT", "EXPENSE", "merchant-payments"],
  ["BUY_AIRTIME", "DEBIT", "EXPENSE", "airtime-data"],
  ["SEND_MONEY", "DEBIT", "EXPENSE", "money-sent"],
  ["RECEIVE_MONEY", "CREDIT", "INCOME", "money-received"],
] as const) {
  test(`${operation} assigns a category without manual review`, () => {
    const result = categorized(payment(operation, "EXAMPLE COMPANY", direction));
    assert.equal(result.status, "CLASSIFIED");
    if (result.status !== "CLASSIFIED") throw new Error(result.message);
    assert.equal(result.type, type); assert.equal(result.categoryId, category); assert.equal(result.needsReview, false);
  });
}
test("specific KPLC rule beats general bill category", () => {
  const result = categorized(payment("PAY_BILL", " kplc prepaid. "));
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.categoryId, "utilities"); assert.equal(result.categoryMatchedBy, "RULE");
});
test("merchant preference beats specific rule", () => {
  const result = categorized(payment("PAY_BILL", "KPLC PREPAID"), rows, undefined, "groceries");
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.categoryId, "groceries"); assert.equal(result.categoryMatchedBy, "MERCHANT_DEFAULT");
});
test("explicit category beats merchant preference", () => {
  const result = categorized(payment("PAY_BILL"), rows, "utilities", "groceries");
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.categoryId, "utilities"); assert.equal(result.categoryMatchedBy, "USER_OVERRIDE");
});
test("archived preference falls back to default", () => {
  const result = categorized(payment("PAY_BILL"), rows.map(r => r.id === "groceries" ? {...r,isArchived:true} : r), undefined, "groceries");
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.categoryId, "bill-payments"); assert.equal(result.categoryMatchedBy, "DEFAULT");
});
test("missing operation category uses Other Expenses and flags review", () => {
  const result = categorized(payment("PAY_BILL"), rows.filter(r => r.id !== "bill-payments"));
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.categoryId, "other-expenses"); assert.equal(result.needsReview, true);
});
test("missing all compatible categories remains unassigned and reviewable", () => {
  const result = categorized(payment("PAY_BILL"), []);
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.categoryId, null); assert.equal(result.needsReview, true);
});
test("incompatible explicit category is rejected", () => assert.equal(categorized(payment("PAY_BILL"), rows, "salary").status, "INVALID_CLASSIFICATION"));
test("invalid ordinary direction is rejected", () => assert.equal(classifyTransaction(payment("PAY_BILL", "EXAMPLE", "CREDIT")).status, "INVALID_CLASSIFICATION"));
test("unknown operation remains unknown", () => {
  const result = classifyTransaction(payment("UNKNOWN"));
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.type, "UNKNOWN"); assert.equal(result.needsReview, true);
});
test("explicit transfer override is preserved without category", () => {
  const result = categorized(payment("SEND_MONEY"), rows, undefined, undefined, "TRANSFER");
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.type, "TRANSFER"); assert.equal(result.categoryId, null);
});
test("loan repayment is not a spending category", () => {
  const result = categorized(payment("LOAN_REPAYMENT"));
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.type, "LOAN_REPAYMENT"); assert.equal(result.categoryId, null);
});
test("parser warnings survive general category assignment", () => {
  const result = categorized({...payment("PAY_BILL"), warnings:["Fee unknown"]});
  assert.equal(result.status, "CLASSIFIED"); if (result.status !== "CLASSIFIED") throw new Error(result.message);
  assert.equal(result.categoryId, "bill-payments"); assert.equal(result.needsReview, true); assert.ok(result.warnings.includes("Fee unknown"));
});
