# V3.6.5 — frontend performance

Memoize workspace snapshot and filtered list independently of modal input and save animation. Compute designer counts in one pass, use indexed desk lookup, reuse top-three sort and skip all-month array copy. Cache Malaysia calendar day only, invalidated by local midnight or clock changes. No application data caching, API/schema/PIN change, or visual redesign. New tests verify date cache call count and midnight/rollback correctness; full CI gates publication. Real network/LCP speed has not been measured.
