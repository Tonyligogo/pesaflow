import { describe, expect, it } from "vitest";

import {
    categorizeTransaction,
    type CategoryCandidate,
} from "../../src/services/ingestion/categorizer";

import type { ClassificationSuccess } from "../../src/services/ingestion/types";

const categories: CategoryCandidate[] = [
  {
    id: "category-airtime",
    slug: "airtime-data",
    type: "EXPENSE",
    isArchived: false,
  },
  {
    id: "category-utilities",
    slug: "utilities",
    type: "EXPENSE",
    isArchived: false,
  },
  {
    id: "category-groceries",
    slug: "groceries",
    type: "EXPENSE",
    isArchived: false,
  },
  {
    id: "category-salary",
    slug: "salary",
    type: "INCOME",
    isArchived: false,
  },
  {
    id: "category-archived",
    slug: "archived",
    type: "EXPENSE",
    isArchived: true,
  },
];

function makeClassification(
  overrides: Partial<ClassificationSuccess> = {},
): ClassificationSuccess {
  return {
    status: "CLASSIFIED",
    type: "EXPENSE",
    matchedBy: "RULE",
    suggestedCategorySlug: null,
    needsReview: false,
    warnings: [],
    ...overrides,
  };
}

describe("categorizeTransaction", () => {
  it("automatically categorizes airtime", () => {
    const result = categorizeTransaction(
      makeClassification({
        suggestedCategorySlug: "airtime-data",
      }),
      categories,
    );

    expect(result).toMatchObject({
      status: "CLASSIFIED",
      categoryId: "category-airtime",
      categoryMatchedBy: "RULE",
      needsReview: false,
    });
  });

  it("automatically categorizes electricity payments", () => {
    const result = categorizeTransaction(
      makeClassification({
        suggestedCategorySlug: "utilities",
      }),
      categories,
    );

    expect(result).toMatchObject({
      categoryId: "category-utilities",
      categoryMatchedBy: "RULE",
    });
  });

  it("allows an explicit category to override a suggestion", () => {
    const result = categorizeTransaction(
      makeClassification({
        suggestedCategorySlug: "utilities",
      }),
      categories,
      "category-groceries",
    );

    expect(result).toMatchObject({
      categoryId: "category-groceries",
      categoryMatchedBy: "USER_OVERRIDE",
    });
  });

  it("accepts an income category for income", () => {
    const result = categorizeTransaction(
      makeClassification({
        type: "INCOME",
      }),
      categories,
      "category-salary",
    );

    expect(result).toMatchObject({
      categoryId: "category-salary",
      categoryMatchedBy: "USER_OVERRIDE",
    });
  });

  it("rejects an income category for an expense", () => {
    expect(
      categorizeTransaction(
        makeClassification(),
        categories,
        "category-salary",
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("rejects an archived category", () => {
    expect(
      categorizeTransaction(
        makeClassification(),
        categories,
        "category-archived",
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("rejects nonexistent categories", () => {
    expect(
      categorizeTransaction(
        makeClassification(),
        categories,
        "nonexistent-category",
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("leaves unknown expense categories unassigned", () => {
    expect(
      categorizeTransaction(makeClassification(), categories),
    ).toMatchObject({
      categoryId: null,
      categoryMatchedBy: "UNASSIGNED",
      needsReview: true,
    });
  });

  it("handles unavailable automatic categories", () => {
    expect(
      categorizeTransaction(
        makeClassification({
          suggestedCategorySlug: "nonexistent",
        }),
        categories,
      ),
    ).toMatchObject({
      categoryId: null,
      needsReview: true,
    });
  });

  it("does not automatically select archived categories", () => {
    expect(
      categorizeTransaction(
        makeClassification({
          suggestedCategorySlug: "archived",
        }),
        categories,
      ),
    ).toMatchObject({
      categoryId: null,
      needsReview: true,
    });
  });

  it("does not categorize internal transfers", () => {
    expect(
      categorizeTransaction(
        makeClassification({
          type: "TRANSFER",
        }),
        categories,
      ),
    ).toMatchObject({
      categoryId: null,
      categoryMatchedBy: "NOT_APPLICABLE",
    });
  });

  it("rejects categories assigned to transfers", () => {
    expect(
      categorizeTransaction(
        makeClassification({
          type: "TRANSFER",
        }),
        categories,
        "category-groceries",
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("allows expense categories for refunds", () => {
    expect(
      categorizeTransaction(
        makeClassification({
          type: "REFUND",
        }),
        categories,
        "category-groceries",
      ),
    ).toMatchObject({
      categoryId: "category-groceries",
    });
  });

  it("supports refunds without a category", () => {
    expect(
      categorizeTransaction(
        makeClassification({
          type: "REFUND",
        }),
        categories,
      ),
    ).toMatchObject({
      categoryId: null,
      needsReview: false,
    });
  });

  it("preserves existing review flags", () => {
    expect(
      categorizeTransaction(
        makeClassification({
          needsReview: true,
          suggestedCategorySlug: "utilities",
        }),
        categories,
      ),
    ).toMatchObject({
      categoryId: "category-utilities",
      needsReview: true,
    });
  });
});

describe("merchant category preferences", () => {
  it("applies a valid merchant default category", () => {
    const result = categorizeTransaction(
      makeClassification(),
      categories,
      undefined,
      "category-groceries",
    );

    expect(result).toMatchObject({
      status: "CLASSIFIED",
      categoryId: "category-groceries",
      categoryMatchedBy: "MERCHANT_DEFAULT",
      needsReview: false,
    });
  });

  it("prioritizes a merchant preference over a built-in rule", () => {
    const result = categorizeTransaction(
      makeClassification({
        suggestedCategorySlug: "utilities",
      }),
      categories,
      undefined,
      "category-groceries",
    );

    expect(result).toMatchObject({
      categoryId: "category-groceries",
      categoryMatchedBy: "MERCHANT_DEFAULT",
    });
  });

  it("prioritizes an explicit category over a merchant preference", () => {
    const result = categorizeTransaction(
      makeClassification(),
      categories,
      "category-utilities",
      "category-groceries",
    );

    expect(result).toMatchObject({
      categoryId: "category-utilities",
      categoryMatchedBy: "USER_OVERRIDE",
    });
  });

  it("ignores incompatible merchant categories", () => {
    const result = categorizeTransaction(
      makeClassification(),
      categories,
      undefined,
      "category-salary",
    );

    expect(result).toMatchObject({
      categoryId: null,
      categoryMatchedBy: "UNASSIGNED",
      needsReview: true,
    });
  });

  it("falls back to rules when a merchant category is archived", () => {
    const result = categorizeTransaction(
      makeClassification({
        suggestedCategorySlug: "utilities",
      }),
      categories,
      undefined,
      "category-archived",
    );

    expect(result).toMatchObject({
      categoryId: "category-utilities",
      categoryMatchedBy: "RULE",
    });
  });

  it("ignores missing merchant categories", () => {
    const result = categorizeTransaction(
      makeClassification(),
      categories,
      undefined,
      "nonexistent-category",
    );

    expect(result).toMatchObject({
      categoryId: null,
      categoryMatchedBy: "UNASSIGNED",
      needsReview: true,
    });
  });

  it("does not assign merchant categories to transfers", () => {
    const result = categorizeTransaction(
      makeClassification({
        type: "TRANSFER",
      }),
      categories,
      undefined,
      "category-groceries",
    );

    expect(result).toMatchObject({
      categoryId: null,
      categoryMatchedBy: "NOT_APPLICABLE",
    });
  });

  it("preserves existing parser review flags", () => {
    const result = categorizeTransaction(
      makeClassification({
        needsReview: true,
        warnings: ["Transaction fee is unknown."],
      }),
      categories,
      undefined,
      "category-groceries",
    );

    expect(result).toMatchObject({
      categoryId: "category-groceries",
      needsReview: true,
      warnings: ["Transaction fee is unknown."],
    });
  });
});
