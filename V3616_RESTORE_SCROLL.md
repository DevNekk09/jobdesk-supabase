# V3.6.16 — Restore original jobsheet scrolling

Remove only the V3.6.15 bounded results scroll wrapper and its CSS rules. Restore the previous Ticket, List and Board page layout. Preserve Complete auto-close, reopening, calendar, sidebar navigation, Settings, all server optimizations and existing data. Keep existing auto-close regression tests, replace the bounded-scroll assertion with a check that the wrapper is absent. No API or database changes.
