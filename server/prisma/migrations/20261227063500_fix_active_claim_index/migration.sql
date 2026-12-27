DROP INDEX IF EXISTS idx_claims_one_active_per_user_item;

CREATE UNIQUE INDEX idx_claims_one_active_per_user_item
  ON "claims" ("item_id", "claimant_id")
  WHERE "status" IN ('pending', 'needs_info', 'approved');
