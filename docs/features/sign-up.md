# Sign-Up and Confirming Changes

`fbmcp-accounts` stands behind these pages, reached at `/gateway/sign-up`, `/gateway/recovery/stop` and `/gateway/accounts/v1/recoveries`. `AccountsRepository` (`src/app/data/accounts.repository.ts`) is the only object that calls it. `accountsUrl` in `/config.json` says whether the installation has it.

## Sign-Up (`/sign-up`, `src/app/sign-up/`)

- `SignUpPage` with `SignUpBloc` opens without a session. It asks for the email address, for a passkey or an authenticator app, and for consent to the terms and the privacy notice, which it links.
- Before it sends the form, the browser solves the puzzle that came with the page (`puzzle.ts`). This takes a second or two and keeps programs from sending thousands of forms.
- The page then says that an email is on its way. It says the same for every address, so nobody learns who has an account.
- Password, second step and recovery codes are set on the sign-in server, behind the link in the email. `daph` never sees them.
- If the terms change while the page is open, consent must be given again.
- While an invitation waits in the browser, the page says so, and the form tells the service (`invited`). Such an account sees no market, boards or reports until its first own house is added.
- Where the sign-up is closed, the page says so.

## Stopping a Recovery (`/stop-recovery`)

`StopRecoveryPage` opens from the warning email a user gets when an admin starts to remove their second step. It needs no session. The secret stands behind the `#` of the address, which no server sees. Nothing happens before the user presses the button, because mail programs open links by themselves.

## Lost Second Steps (`/administration/recoveries`)

`RecoveriesSettings` (`src/app/settings/recoveries.ts`) needs `users.manage`. An admin enters the user's email address and confirms that they have made sure who the person is. The list shows what waits, who started it and how former ones ended. Until its 72 hours are over, a recovery can be stopped here too.

## Confirming a Change

A service refuses an admin's change, and an owner's change to who helps with their houses, with `X-Fbmcp-Refused: confirm` when the last sign-in is more than 15 minutes ago.

1. `Session` (`src/app/core/session.ts`) keeps the request and asks `Confirmation` (`src/app/core/confirmation.ts`).
2. `ConfirmDialog` explains it and opens the sign-in server in a small window. There the user enters the password and the second step.
3. The window ends at `/confirmed`, which tells the portal and closes.
4. The request is sent again with the new session. What the user typed is still there. Several requests share one question.

If the user cancels, the request fails as refused.
