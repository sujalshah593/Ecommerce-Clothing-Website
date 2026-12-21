# Shreeji newsletter

## Configuration

Use the same MongoDB database, Redis instance, sender and signing secret for the API and worker. The existing supervised worker hosts the newsletter queue. No additional Render service or purchased domain is required. The frontend needs its existing VITE_API_URL and a rewrite to index.html for direct React routes.

- Set EMAIL_PROVIDER=gmail and EMAIL_USER to the Google mailbox authorizing delivery. GMAIL_SENDER_EMAIL is unused. Keep GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN exclusively in backend secrets. Leave GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET for login alone.
- Set FRONTEND_URL to the store origin and BACKEND_URL to the API origin, both HTTPS in production, neither with /api. Local defaults use ports 5173 and 5000. A phone cannot open another computer's localhost.
- Set NEWSLETTER_SECRET to a stable, private, randomly generated value (at least 32 random bytes) before accepting subscriptions. Otherwise the existing JWT_SECRET is used. Do not change this key casually. Confirmation signatures and unsubscribe URLs use it. Rotation needs a link migration plan. Never include secrets or signed links in logs or screenshots.
- NEWSLETTER_DAILY_LIMIT defaults to 100 and is capped at 250. It counts newsletter emails accepted by Gmail in the previous 24 hours, including confirmations, welcome messages, tests and campaigns. Rejected, deferred and skipped attempts do not consume a slot. The local budget is separate from Google's sending limits.

## Google OAuth

Enable Gmail API in Google Cloud. In Google Auth Platform set Branding, support email and contact information. Configure Audience for your organization or External for a regular Gmail account. Add only the sender as a test user during testing. Under Data Access request only [gmail.send](https://developers.google.com/workspace/gmail/api/auth/scopes). Recipients never authorize Gmail access.

For OAuth Playground, use a Web application client with the exact authorized redirect URI https://developers.google.com/oauthplayground. In Playground select server-side, offline, consent and your own OAuth credentials. Authorize the sender for https://www.googleapis.com/auth/gmail.send and exchange the code. Store the refresh token in the backend. Remove temporary redirect URIs when done. Use the production publishing status and complete any review required by Google. Publishing and verification are separate.

External Testing grants with Gmail scope expire after seven days. Reauthorize after publishing. Short-lived access tokens renew automatically. Refresh tokens can also be revoked, expire after six months of inactivity, or stop working after a password change or too many token grants. See [Google token expiration](https://developers.google.com/identity/protocols/oauth2#expiration). If invalid, authorize again, replace backend secrets and restart the API and worker. Revoke exposed grants and retire exposed secrets.

## Operation

- Visit /newsletter without signing in, or use Stay Informed on the homepage. POST /api/newsletter/subscribe requires explicit consent. Duplicate requests give the same response. Only a POST from the confirmation page activates the email. A pending confirmation is valid for 24 hours. Reapply after expiry. Resubscription requires fresh consent and confirmation. No registered users are imported.
- Unsubscribe in the footer opens a public confirmation page. POST /api/newsletter/unsubscribe immediately suppresses marketing. HTTPS messages also supply [one-click headers](https://www.rfc-editor.org/rfc/rfc8058) for mail clients. Do not log request bodies, full unsubscribe paths or URL fragments. Clients decide whether to display one-click controls. Transactional email is independent.
- /admin/newsletter and /api/admin/newsletter require an administrator. Export respects filters. Filter for active before using a CSV for marketing. Treat exports as private. Test sends go only to the signed-in admin and do not enroll them.
- New products are grouped 15 minutes after the first publication, up to eight per digest. Stock updates and edits do not enqueue announcements. Existing products have no publication marker and are never backfilled.
- Campaigns use the administrator's local dates, stored as UTC. Emails show IST. Announcements send immediately or at the selected time. Offers require a unique code, 1–95 percent discount and a start and end date. Select up to 20 products or leave blank for all. Enter the code at checkout. One code per order. Only verified accounts matching active subscribers can redeem during the optional early window. Both payment paths recalculate prices on the server. Disabling automatic emails does not invalidate a redeemable code.
- Automation defaults on. Disabling an automation can skip unsent notifications. It does not recall submitted email. Refresh the dashboard to update counts. Distributed means recipient jobs were created. Submitted means Gmail accepted the request, not guaranteed inbox placement.
- MongoDB stores subscribers, delivery records, campaign history and settings. Unique indexes prevent duplicate submissions. Keep index creation enabled. Redis runs one newsletter dispatch every five seconds at most and yields to waiting or active transactional email. The worker checks outstanding records about every 15 seconds, resuming after restarts. A sleeping Render instance will process overdue work after waking, so schedules are best effort. Expired offers are skipped.
- Four automatic attempts use exponential delays for known failures. Retry eligible failures after correcting configuration. Ambiguous sends (network loss during submission or a stale claim) are held for manual investigation to avoid sending twice. Check the sending mailbox before manually replacing any such campaign. A Gmail request already in flight cannot be recalled.

## Local verification

Run node --test "tests/*.test.js" from Backend with mongod available. For the optional real BullMQ integration test set NEWSLETTER_TEST_REDIS_PORT only to a fresh dedicated local Redis port. The test uses an isolated temporary MongoDB and mocked Gmail responses. Never point it at production. In Frontend/my-app run npm run lint, node --test src/api/homeCollections.test.js and npm run build.
