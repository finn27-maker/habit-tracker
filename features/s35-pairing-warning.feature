# A card on Today when the phone is not connected to the assistant: Memento plan node b18653a9
# Requested by the owner's assistant (routed by Developermgr, approved by the owner 2026-12-05) after
# re-adding the app to the Home Screen silently dropped the pairing code: a backup never carries the
# code, so to-dos stopped arriving with nothing on screen to say so.
# Owner's choices 2026-12-05: the backup remembers that this phone was paired (a marker, never the
# code); the warning is a card on Today; a paired phone that hasn't reached the assistant for 2 days
# while opened online also shows it.
# Family safety (decision 7ac92147) is unchanged: with no code no request is ever made. A family
# install has no code and no marker, so it never sees the card.
# Amends s7 (a backup now carries the paired marker) and s21 (Remove also clears the marker).
# Architecture note: client-only PWA by user decision 0e39a594 (SSR preference waived for this project).

Feature: A card on Today when the phone is not connected to the assistant
  As a habit tracker owner,
  I need a card on Today when my phone is not connected to my assistant
  so that to-dos never silently stop arriving.

  @happy-path
  Scenario: A restored backup from a paired phone asks to pair again
    Given a backup made on a phone that was paired with the assistant
    When I restore it on a phone that is not paired
    Then Today shows the card "Not connected to your assistant"
    And the card says to-dos from the assistant won't arrive until this phone is paired again
    And no request is made to the assistant

  @happy-path
  Scenario: Pairing removes the card
    Given Today shows the card "Not connected to your assistant"
    When I tap "Pair" on the card and pair with a new code
    Then the card is gone

  @happy-path
  Scenario: A refused code shows the card
    Given this phone is paired
    When the assistant refuses the code
    Then Today shows the card "Your assistant didn't accept this phone's code"
    And tapping "Pair" opens the assistant sheet to paste a new code

  @happy-path
  Scenario: Two days without reaching the assistant shows the card
    Given this phone is paired and last reached the assistant on December 1
    When I open the app online on December 4 and the assistant can't be reached
    Then Today shows the card "Can't reach your assistant since Dec 1"

  @edge-case
  Scenario: Less than two days without reaching the assistant shows nothing
    Given this phone is paired and last reached the assistant 47 hours ago
    When I open the app online and the assistant can't be reached
    Then Today shows no card

  @edge-case
  Scenario: Being offline is not a failure
    Given this phone is paired and last reached the assistant 5 days ago
    When I open the app with no connection
    Then Today shows no card

  @edge-case
  Scenario: A successful check-in removes the stale card
    Given Today shows the card "Can't reach your assistant since Dec 1"
    When the next check-in reaches the assistant
    Then the card is gone

  @security
  Scenario: A family install never sees the card
    Given an install that was never paired and restored no backup from a paired phone
    When I open Today
    Then no card is shown and no request is made to the assistant

  @security
  Scenario: The backup never carries the pairing code
    Given this phone is paired with code "secret-code-123"
    When I back up
    Then the file says the phone was paired
    And the file does not contain "secret-code-123"

  @edge-case
  Scenario: Remove clears the reminder
    Given Today shows the card "Not connected to your assistant"
    When I hold the version line and tap Remove
    Then the card is gone and a later backup does not say the phone was paired

  @edge-case
  Scenario: A backup without the marker restores as before
    Given a backup made before this change or on a phone never paired
    When I restore it
    Then Today shows no card

  @edge-case
  Scenario: A restored marker survives being backed up again
    Given I restored a backup from a paired phone and have not paired yet
    When I back up again
    Then the new file still says the phone was paired

  @error
  Scenario: A damaged marker refuses the backup
    Given a backup whose paired marker is anything other than true
    When I choose that file
    Then the message "This backup file is damaged and can't be restored: its paired marker is incomplete." is shown

  @integration
  Scenario: The card updates after each check-in
    Given the app is open on Today
    When a check-in on return to the app is refused by the assistant
    Then the card appears without reopening the app

  @performance
  Scenario: The card costs nothing measurable
    Then reading the pairing state adds one meta read to opening Today and no request

  @regression
  Scenario: BDD scenarios written before code, Build verification and Test coverage >=95%
    Given this feature file was committed before the code that implements it
    Then Vitest meets the tiered coverage thresholds and lint, check, unit, e2e and build pass locally before pushing, and the Actions run is confirmed green after pushing

  @regression
  Scenario: No mocks in production code; ServiceResult<T> pattern; Async/await with CancellationToken
    Then the repository returns a Result and the warning rule is a pure function

  @regression
  Scenario: SOLID principles and Clean Architecture
    Then the warning rule lives in src/domain and src/domain imports nothing from src/data, src/platform or src/ui

  @regression
  Scenario: Proactive observation of code issues
    When a reviewer notices a god object, dead code, anti-pattern or broken test
    Then it is reported in the same session it is observed
