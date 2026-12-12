# Admin dashboard and presence setup

1. Run `migrations/v33_admin_presence.sql` in the Supabase SQL editor. It is safe to rerun.
2. Set the backend environment variable `ADMIN_USER_IDS` to a comma-separated list of administrator account UUIDs from `public.users.id`.
3. Restart or redeploy the API and sign in again. The server checks the allowlist on every admin request.

The dashboard shows registered, verified, and currently online counts plus a paginated user list and last-seen times. It omits email, phone, password, OTP, TOTP, and encryption-key fields.

The client sends a heartbeat while signed in and visible, at most once per minute; the API writes at most once per 45 seconds per account. A user is online when a heartbeat arrived in the last two minutes. In Settings → Chat presence, users can choose Online, Do Not Disturb (shows DND without revealing online/offline activity), or Appear offline. Presence lookups are limited to users who share a conversation. Admins see actual online/offline activity.
