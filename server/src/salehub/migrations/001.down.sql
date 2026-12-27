DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM sh_listings) OR EXISTS (SELECT 1 FROM sh_accounts) OR EXISTS (SELECT 1 FROM sh_jobs) THEN
    RAISE EXCEPTION 'SaleHub records exist; pause and preserve integration tables for rollback';
  END IF;
END $$;
DROP TABLE sh_conflicts,sh_claims,sh_outbox,sh_jobs,sh_media,sh_listings,sh_link_tokens,sh_accounts,sh_signals;
