# A refused backup says what is wrong with it: Memento plan node 38c07b60
# Owner's choice 2026-12-01, after the s33 defect was hard to diagnose because the restore only
# said "This backup file is damaged and can't be restored." The message now ends with the rule
# the file breaks. It names the kind of record and the rule, never a title, note or id.
# Amends s7 (and the s16, s18, s33 quotes of the old sentence): the damaged message gains a reason.
# "This isn't a Habit Tracker backup", the newer-version and the too-large messages are unchanged.
# Architecture note: client-only PWA by user decision 0e39a594 (SSR preference waived for this project).

Feature: A refused backup says what is wrong with it
  As a habit tracker user,
  I need a refused backup to say what is wrong with it
  so that I can tell why it won't restore.

  @error
  Scenario: A habit in a list that isn't in the file
    Given a backup whose habit "Read" is not deleted but names a list that is not in the file
    When I choose that file under "Restore from file"
    Then the message "This backup file is damaged and can't be restored: a habit, goal or to-do belongs to a list that isn't in the file." is shown
    And nothing on the phone changes

  @happy-path
  Scenario Outline: Each broken rule is named
    Given a backup in which <problem>
    When I choose that file
    Then the message "This backup file is damaged and can't be restored: <reason>." is shown

    Examples:
      | problem                                  | reason                                                       |
      | a list has no id                         | a list is incomplete                                         |
      | two lists have the same id               | two lists share an id                                        |
      | a to-do has no title                     | a habit, goal or to-do is incomplete                         |
      | two to-dos have the same id              | two habits, goals or to-dos share an id                      |
      | a check-in has a day of 2026-02-30       | a check-in is incomplete                                     |
      | a check-in names a habit not in the file | a check-in belongs to a habit or goal that isn't in the file |
      | two check-ins have the same id           | two check-ins share an id                                    |
      | a weekly target is zero                  | a weekly target is incomplete                                |
      | a weekly target names a missing goal     | a weekly target belongs to a goal that isn't in the file     |
      | a goal has two targets for one week      | a goal has two targets for the same week                     |
      | the lists are not a list                 | its lists, items, check-ins or targets are missing           |
      | the export date is missing               | its version or export date is missing                        |

  @security
  Scenario: The message never shows my data
    Given a broken backup whose to-do is titled "Call the bank" with id "t-123"
    When I choose that file
    Then the message contains neither "Call the bank" nor "t-123"

  @edge-case
  Scenario: Other refusals keep their messages
    Then a file that is not JSON still says "This file isn't a Habit Tracker backup."
    And a file from a newer version still says it was made by a newer version
    And a file over 20 MB still says it is too large

  @edge-case
  Scenario: Several broken rules name the first one found
    Given a backup with an incomplete list and an incomplete check-in
    When I choose that file
    Then the message ends with "a list is incomplete."

  @integration
  Scenario: The reason shows in the Backup section
    Given the app is open on the Lists tab
    When I choose a backup whose habit names a list that is not in the file
    Then the Backup section shows the message with that reason and no restore sheet opens

  @performance
  Scenario: Naming the reason costs nothing measurable
    Then restoring three years of history still finishes in the existing e2e budget

  @regression
  Scenario: BDD scenarios written before code, Build verification and Test coverage >=95%
    Given this feature file was committed before the code that implements it
    Then Vitest meets the tiered coverage thresholds and lint, check, unit, e2e and build pass locally before pushing, and the Actions run is confirmed green after pushing

  @regression
  Scenario: No mocks in production code; ServiceResult<T> pattern; Async/await with CancellationToken
    Then parseBackup still returns a Result and never throws for a bad file

  @regression
  Scenario: SOLID principles and Clean Architecture
    Then the reasons live in src/domain/backup.ts and src/domain imports nothing from src/data, src/platform or src/ui

  @regression
  Scenario: Proactive observation of code issues
    When a reviewer notices a god object, dead code, anti-pattern or broken test
    Then it is reported in the same session it is observed
