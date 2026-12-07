# <Feature name>

<!--
Copy this file to docs/features/<feature-name>.md and fill it in.
Write for the owner first, an agent second: plain sentences, and put code
pointers in the Code column rather than in the prose. Delete these
comments when done.

Describe what the app does TODAY. Plans belong in roadmap.md; reasons
belong in an ADR. Link to both rather than copying from them.
-->

| | |
|---|---|
| **Who** | <!-- roles that use it: Admin, Support Agent, Supplier, Platform Admin --> |
| **Where** | <!-- routes, e.g. /purchase-queue --> |
| **Decisions** | <!-- ADR links --> |
| **Code** | <!-- main service file, the route folder --> |
| **Tests** | <!-- tests/<name>.test.ts --> |

## What it's for

<!-- Two or three sentences: the job this does for the person using it,
and what they'd have to do without it. -->

## How it flows

<!-- Optional. A small diagram when there's a sequence of steps or a status
change. GitHub renders mermaid. Keep it to the states this feature
touches. -->

## Screens

<!-- One short paragraph per screen: what's on it, what you can filter or
search by, and where you can go from it. -->

## Actions

<!-- Every button or step that SAVES something. Actions that only change
what's on screen (filters, picking) can go in Screens instead.
"Tables changed" names tables, never columns — see DATA_MODEL.md. -->

| Action | Who | What happens | Tables changed | Code |
|---|---|---|---|---|
| | | | | |

## Rules

<!-- The things that are always true, and the things the app refuses.
These are what a test should check. -->

-

## Edge cases and known gaps

<!-- What happens when two people act at once, when data is missing,
when the real world doesn't fit. Be honest about what isn't handled. -->

-

## Not part of this feature

<!-- What someone might expect here but won't find, and where it lives
instead (another feature doc, or the roadmap). -->

-
