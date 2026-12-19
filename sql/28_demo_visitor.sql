-- ACC 556: Family Health Tracker. 28: the public demo login (one click, no password to type).
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project", SQL Editor.
-- Run AFTER sql/15_demo_family.sql, and again after any re-run of 15 (its Part 0 deletes Emma's
-- login, which also deletes the row this file makes).
--
-- WHAT IT DOES
--   /demo (app/demo/route.ts) signs a visitor in as Emma, one of the five fictional people in
--   The Demo Family, so anyone with the link can look around a full family without an account.
--   1. Gives Emma's login a long random password. Nobody types it and it is never printed:
--      it is stored in demo_access.visitor, which only the app's server connection can read
--      (the public API roles get no access to the schema).
--   2. Locks Emma's email and password, so a visitor holding the session can't change them
--      through Supabase Auth and lock the next visitor out.
--   The app makes the visitor read-only (lib/demo.ts): every Server Action refuses Emma.
--
-- SAFE TO RUN AGAIN: each run picks a new random password. Nothing outside Emma's login and the
-- demo_access schema is touched. To turn the demo off:  DELETE FROM demo_access.visitor;
-- (/demo then sends visitors to the normal sign-in page).

BEGIN;

CREATE SCHEMA IF NOT EXISTS demo_access;
REVOKE ALL ON SCHEMA demo_access FROM PUBLIC;
REVOKE ALL ON SCHEMA demo_access FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS demo_access.visitor (
    user_id    UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
    password   TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
REVOKE ALL ON demo_access.visitor FROM PUBLIC;
REVOKE ALL ON demo_access.visitor FROM anon, authenticated;

-- The lock. Runs only for Emma's row (the WHEN clause), so it never touches a real login.
-- This file's own update sets demo_access.unlock for its transaction to get past it.
CREATE OR REPLACE FUNCTION demo_access.lock_visitor() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF coalesce(current_setting('demo_access.unlock', true), '') <> 'on' THEN
        NEW.email                      := OLD.email;
        NEW.encrypted_password         := OLD.encrypted_password;
        NEW.phone                      := OLD.phone;
        NEW.email_change               := OLD.email_change;
        NEW.email_change_token_new     := OLD.email_change_token_new;
        NEW.email_change_token_current := OLD.email_change_token_current;
        NEW.phone_change               := OLD.phone_change;
        NEW.banned_until               := OLD.banned_until;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS demo_visitor_lock ON auth.users;
CREATE TRIGGER demo_visitor_lock
    BEFORE UPDATE ON auth.users
    FOR EACH ROW
    WHEN (OLD.id = 'd0000000-0000-4000-8000-000000000003'::uuid)
    EXECUTE FUNCTION demo_access.lock_visitor();

DO $$
DECLARE
    v_id       UUID := 'd0000000-0000-4000-8000-000000000003';   -- Emma (sql/15)
    v_email    TEXT := 'emma@demo-family.invalid';
    v_password TEXT := encode(extensions.gen_random_bytes(24), 'hex');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles
                   WHERE id = v_id AND family_id = 'f2000000-0000-4000-8000-000000000001') THEN
        RAISE EXCEPTION 'Emma is not in The Demo Family. Run sql/15_demo_family.sql first.';
    END IF;

    PERFORM set_config('demo_access.unlock', 'on', true);       -- this transaction only
    UPDATE auth.users
    SET encrypted_password     = extensions.crypt(v_password, extensions.gen_salt('bf')),
        email_confirmed_at     = coalesce(email_confirmed_at, now()),
        raw_app_meta_data      = '{"provider": "email", "providers": ["email"]}'::jsonb,
        confirmation_token     = coalesce(confirmation_token, ''),
        recovery_token         = coalesce(recovery_token, ''),
        email_change_token_new = coalesce(email_change_token_new, ''),
        email_change           = coalesce(email_change, ''),
        updated_at             = now()
    WHERE id = v_id;
    PERFORM set_config('demo_access.unlock', '', true);

    INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (v_id::text, v_id,
            jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
            'email', now(), now(), now())
    ON CONFLICT DO NOTHING;

    INSERT INTO demo_access.visitor (user_id, password) VALUES (v_id, v_password)
    ON CONFLICT (user_id) DO UPDATE SET password = EXCLUDED.password, created_at = now();
END;
$$;

COMMIT;

-- Proof: one row, a password set, and the API roles can't read the table (both false).
SELECT u.email,
       u.encrypted_password <> ''                                       AS has_password,
       u.email_confirmed_at IS NOT NULL                                 AS confirmed,
       has_table_privilege('anon', 'demo_access.visitor', 'SELECT')          AS anon_can_read,
       has_table_privilege('authenticated', 'demo_access.visitor', 'SELECT') AS signed_in_can_read
FROM demo_access.visitor v
JOIN auth.users u ON u.id = v.user_id;
