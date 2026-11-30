# Restoring a backup made after deleting a list: Memento plan node 54cab519 (DEFECT)
# Found 2026-11-30: the owner's restore said "This backup file is damaged and can't be restored."
# A count-only check of the file found exactly one Recently deleted item whose list had been
# deleted, and no other broken rule. Deleting a list keeps its items in Recently deleted with
# their old list id (restoring one later picks another list), Export writes them as they are,
# but the restore check demanded every item's list be in the file.
# Amends s7 backup validation: only active items must belong to a list in the file.
# Architecture note: client-only PWA by user decision 0e39a594 (SSR preference waived for this project).

Feature: Restore a backup made after deleting a list
  As a habit tracker user,
  I need a backup made after I deleted a list to restore
  so that I don't lose everything when I move to a new phone or re-add the app.

  @happy-path
  Scenario: A backup made after deleting a list restores
    Given I deleted the list "Therapy", so its habit "Journal" sits in Recently deleted
    And I exported a backup
    When I choose that file under "Restore from file" and replace everything
    Then the message "Restored the backup from" is shown and every list, item and check-in matches the file

  @happy-path
  Scenario: The deleted list's items stay in Recently deleted
    Given that backup has been restored
    When I open Recently deleted
    Then "Journal" is listed there with its check-ins

  @happy-path
  Scenario: Restoring such an item puts it in a list that exists
    Given that backup has been restored
    When I tap "Restore Journal" in Recently deleted
    Then "Journal" moves to one of my current lists with its 1 check-in

  @edge-case
  Scenario: Adding back from such a backup ignores deleted items
    Given that backup
    When I choose it and the pick sheet opens
    Then "Therapy" is not offered, because Recently deleted items are never added back

  @error
  Scenario: An active item in a missing list is still refused
    Given a backup whose habit "Read" is not deleted but names a list that is not in the file
    When I choose that file
    Then the message "This backup file is damaged and can't be restored." is shown and nothing changes

  @security
  Scenario: Validation still checks every field of a deleted item
    Given a backup whose deleted item has a text archive time
    When I choose that file
    Then the message "This backup file is damaged and can't be restored." is shown

  @integration
  Scenario: Backups already exported restore without exporting again
    Given a backup exported before this fix, after deleting a list
    When I restore it with the fixed app
    Then it restores without being exported again

  @performance
  Scenario: The relaxed check costs nothing measurable
    Then restoring three years of history still finishes in the existing e2e budget

  @regression
  Scenario: BDD scenarios written before code, Build verification and Test coverage >=95%
    Given this feature file was committed before the fix
    Then Vitest meets the tiered coverage thresholds and lint, check, unit, e2e and build pass locally before pushing, and the Actions run is confirmed green after pushing

  @regression
  Scenario: No mocks in production code; ServiceResult<T> pattern; Async/await with CancellationToken
    Then parseBackup still returns a Result and never throws for a bad file

  @regression
  Scenario: SOLID principles and Clean Architecture
    Then the rule lives in src/domain/backup.ts and src/domain imports nothing from src/data, src/platform or src/ui

  @regression
  Scenario: Proactive observation of code issues
    When a reviewer notices a god object, dead code, anti-pattern or broken test
    Then it is reported in the same session it is observed
