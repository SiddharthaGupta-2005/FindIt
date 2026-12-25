-- Partial unique index: at most one active (pending or approved) claim per user per item
CREATE UNIQUE INDEX IF NOT EXISTS idx_claims_one_active_per_user_item
  ON "claims" ("item_id", "claimant_id")
  WHERE "status" IN ('pending', 'approved');

-- Match lookup indexes
CREATE INDEX IF NOT EXISTS idx_matches_lost_item_id ON "matches" ("lost_item_id");
CREATE INDEX IF NOT EXISTS idx_matches_found_item_id ON "matches" ("found_item_id");
