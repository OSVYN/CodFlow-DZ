-- CodFlow DZ — expiring offline token lifecycle
-- Refresh tokens issued with expiring=1 carry their own lifetime, and refreshes
-- are serialised through a lease stored in D1 so two workers never rotate the
-- same refresh token (which Shopify treats as reuse and revokes).

ALTER TABLE shops ADD COLUMN refresh_token_expires_at TEXT;
ALTER TABLE shops ADD COLUMN refresh_lock TEXT;
