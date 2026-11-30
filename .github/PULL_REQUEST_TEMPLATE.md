# Pull Request

## Summary

<!-- One or two sentences. Link the task: #123 / US-xx. -->

Closes #

## Type of change

- [ ] `feat` new functionality
- [ ] `fix` bug fix
- [ ] `refactor` no behavior change
- [ ] `test` tests only
- [ ] `docs` documentation
- [ ] `chore` / `build` / `ci` infrastructure
- [ ] `perf` performance
- [ ] `revert` revert a previous change

## Scope and risk

- [ ] Does not change the API contract consumption
- [ ] Changes API consumption → coordinated with the backend
- [ ] Does not touch authentication/session handling or secure storage
- [ ] Touches navigation or state management → reviewed for regressions
- [ ] Introduces a breaking change → documented

## Platforms

- [ ] iOS tested
- [ ] Android tested
- [ ] Web (if applicable) tested

## UI and accessibility

- [ ] Responsive to screen sizes and orientations
- [ ] Accessibility (labels, roles, contrast)
- [ ] Loading, empty and error states handled
- [ ] User-facing text in Spanish; identifiers in English

## Tests

- [ ] Unit tests for new logic
- [ ] Component/screen tests
- [ ] E2E on device/simulator for critical flows
- [ ] `npm run lint` is green
- [ ] `npm run typecheck` is green
- [ ] `npm test` is green
- [ ] No real network calls or credentials in tests

## Build and release

- [ ] EAS build succeeds (if release)
- [ ] No secrets in `app.json`/`eas.json`
- [ ] Version/bump considered

## Documentation

- [ ] Updated `docs/` when a decision changed
- [ ] Updated `CHANGELOG.md` under `Unreleased` (if applicable)

## Evidence

<!-- Screenshots on device/simulator, test output. -->

## Reviewer notes

<!-- Assumptions, trade-offs, open questions, or follow-up tasks. -->
