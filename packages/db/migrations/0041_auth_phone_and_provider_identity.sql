-- 0041_auth_phone_and_provider_identity.sql
-- ADR-0056: 支持手机短信验证码与微信扫码多通道身份认证

ALTER TABLE auth."user"
  ADD COLUMN IF NOT EXISTS phone_number TEXT,
  ADD COLUMN IF NOT EXISTS phone_number_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS ux_auth_user_phone_number
  ON auth."user" (phone_number)
  WHERE phone_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_auth_account_provider_account
  ON auth.account (provider_id, account_id);
