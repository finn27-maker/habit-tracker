# Bow-and-arrow app icon: Memento plan node 22626ad0
# Owner's request 2026-11-30: replace the flame-and-check icon with a technical bow and arrow
# (a compound bow with a nocked arrow), not a target, before re-adding the app to the Home Screen.
# Original artwork only: no character likeness, no film or comic logo, and no private nickname
# anywhere in the app or the public repository. The app's name stays "Habit Tracker".
# Architecture note: client-only PWA by user decision 0e39a594 (SSR preference waived for this project).
# All icon files are generated from public/favicon.svg by `npm run icons` (pwa-assets-generator).

Feature: Bow-and-arrow app icon
  As a habit tracker owner,
  I need an original bow-and-arrow app icon
  so that the app I re-add to my Home Screen looks the way I want.

  @happy-path
  Scenario: The Home Screen icon is a compound bow with a nocked arrow
    When I add the app to my Home Screen from https://finn27-maker.github.io/habit-tracker/
    Then the icon shows a compound bow with cams, a drawn string and an arrow on a dark purple background
    And it no longer shows the orange flame with a check

  @happy-path
  Scenario: Every icon size comes from the same drawing
    When the icons are generated from public/favicon.svg
    Then apple-touch-icon-180x180.png, pwa-64x64.png, pwa-192x192.png, pwa-512x512.png, maskable-icon-512x512.png and favicon.ico are all rewritten from it

  @edge-case
  Scenario: The bow fits Android's round mask
    Given Android crops maskable icons to a circle of 80% of the width
    Then the bow and arrow sit inside a 410-pixel circle centred in the 512-pixel maskable icon

  @edge-case
  Scenario: The icon reads at the smallest size
    When the 64-pixel icon is shown in a browser tab
    Then the bow's curve and the arrow are distinguishable, with no line thinner than 2 pixels at that size

  @edge-case
  Scenario: Already-installed icons keep the old picture until re-added
    Given a phone added the app before this change
    When the new icon is deployed
    Then that phone's Home Screen icon stays the flame and check until the app is added again

  @security
  Scenario: The icon is original and names no one
    Then the drawing contains no character, logo, letters or nickname, and the manifest name stays "Habit Tracker" and short name "Habits"

  @integration
  Scenario: The manifest and apple-touch-icon still point at the generated files
    When the app is built
    Then the manifest lists pwa-64x64.png, pwa-192x192.png, pwa-512x512.png and maskable-icon-512x512.png, and index.html links apple-touch-icon-180x180.png, each served with status 200

  @performance
  Scenario: The icons stay small
    Then public/favicon.svg is under 3 KB and each generated PNG is under 60 KB

  @error
  Scenario: A broken drawing is caught before deploy
    Given the SVG fails to render
    Then npm run icons exits with an error and no icon file is replaced

  @regression
  Scenario: BDD scenarios written before code, Build verification and Test coverage >=95%
    Given this feature file was committed before the icon change
    Then lint, check, unit tests with coverage, e2e and build pass locally before pushing, and the Actions run is confirmed green after pushing

  @regression
  Scenario: No mocks in production code; ServiceResult<T> pattern; Async/await with CancellationToken
    Then no application code changes, so the existing Result-returning code is untouched

  @regression
  Scenario: SOLID principles and Clean Architecture
    Then only public/ assets and the icon generator settings change, and src/ is untouched

  @regression
  Scenario: Proactive observation of code issues
    When a reviewer notices a god object, dead code, anti-pattern or broken test
    Then it is reported in the same session it is observed
