# Shared cloud connection

The existing server-held GitHub connection remains the default for every device; no personal token is needed to use it. The server placeholder is never copied as a key. Settings can check the server connection through the existing proxy.

For an optional personal token, Settings → Cloud automation is the common connection for Opera Scan, IN-Gauge audit, manual sales, Immigration, Neorcha, guest enrolment and run controls. Credentials remain local to the device and are not included in synced preferences or written to the hotel database. Readers fetch the current local value for every request. Save & check validates a replacement before overwriting the existing credential; network failure, invalid responses, storage failure or another concurrent replacement preserve the saved value. A GET check verifies workflow access, not proof of Actions write permission. Starting a workflow remains the write-permission check.

Copy saved key transfers an existing connection from another trusted device through the user's clipboard. It never renders the stored token in the Settings HTML. A revoked or expired key still needs replacement.

## GitHub approval sign-in

Connect GitHub uses the existing Firebase SDK's GitHub provider in a separate named Firebase app with no persistent secondary auth session. The main HotelOps authentication account is unchanged. GitHub consent requests `public_repo`, required for OAuth workflow dispatches to this public repository. OAuth credentials are checked before saving to the same shared local key. Cancellation, provider errors and HotelOps account changes preserve the saved key. The secondary auth session is signed out after the flow. Reconnect through GitHub if its token expires.

This is a GitHub approval popup, not a generated GitHub device code. GitHub may require its own sign-in or account verification. The same connection is used by all tools.

## One-time provider setup

A read-only Firebase Auth configuration probe on 3 December returned `OPERATION_NOT_ALLOWED: The identity provider configuration is not found` for `github.com`. Therefore the owner must enable GitHub sign-in once before the approval button can succeed:

1. Register a HotelOps OAuth app on GitHub, with homepage `https://ahmed0088.github.io/Depature-Tool/` and callback `https://ibis-ops-dubai.firebaseapp.com/__/auth/handler`.
2. Enable GitHub under Firebase Authentication → Sign-in method. Enter the OAuth app Client ID and Client secret **in Firebase Console only**.
3. Authorize `ahmed0088.github.io` under Firebase Authentication settings and save.

The product exposes these exact links/instructions when a provider/domain setup error occurs. No OAuth client secret belongs in repository files, the HotelOps UI or chat. Key-based connection remains available while the provider is disabled. The new approval flow is covered by controlled browser tests; live OAuth approval requires that owner setup first.
