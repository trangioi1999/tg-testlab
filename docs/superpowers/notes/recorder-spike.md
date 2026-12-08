# Recorder spike (plan Task S10, step 0)

Date: 2026-12-08

## Options
1. **Injected recorder** (`addInitScript` + `exposeBinding`): our script listens to click / change / Enter, sends element info to the server, the server builds the locator.
2. **Playwright's internal recorder** (private `_enableRecorder` / codegen).

## Finding
- In `playwright-core` 1.65.2 the private recorder entry point is not reachable from the public client (no `_enableRecorder` in the package). Using it would mean depending on internals that change between versions.
- Option 1 is ~200 lines, fully under our control, and lets us apply the spec's locator priority (data-testid → role+name → label → placeholder → formcontrolname → text → CSS marked fragile) and tie every action to the current workflow step and user.

## Choice
Option 1, the injected recorder.

## Not verified yet (needs VPN + a real BPA screen)
- Angular Material overlays (mat-select, datepicker, autocomplete): option panels render in a CDK overlay outside the form field; we record the click on the `mat-option` by role `option` + name, which Playwright replays correctly, but this must be checked on a real screen.
- Elements inside shadow DOM are not handled.
Re-check both on the first real recording and note the result here.
