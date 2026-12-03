# Package B: reference room master

The bundled AQuality PRO catalog is retained unchanged (169 products, 32 unit models). The Room Compatibility tab shows ten confirmed room specializations and reference line mappings; it does not change live workstation definitions. Review proposals are stored only on explicit QA Master/admin save in catalogRelationships/compat-<productId>, using the existing revisioned draft mechanism and kind ROOM_COMPATIBILITY_DRAFT. They are not checksheet relationships or authorization. The original product IDs, relationships, bindings and approval records remain untouched.

Receiving selects a unit model and component from active live products. During manual core trial only, missing live products can be selected from the bundled reference; live inactive records suppress the corresponding reference. Manual JO stores the component and model as before, not a product binding. Digital mode still requires a live product and published GLT/Performance bindings. Cylinder is excluded from GLT receiving; its direct route, group changes, compatibility enforcement, and assembly date persistence require Package C. Existing room definitions and allocation behavior are unchanged. Dyno model limits, WA600-3 Torque Converter, and HD785-7 front axle exceptions require explicit review. No proposal authorizes testing.

No automatic import, live data change, rules update or deployment in this package. Existing Import missing AQuality PRO drafts is an explicit administrator/QA action.

## Package C rollout

Import the reference products into Product Master with the existing idempotent import. Keep the 169 product IDs and 32 unit models. Receiving uses active Firestore products, including in manual Core Trial. Register the TB-CYL operator and verify the existing TB-CYL workstation record. Keep Core Trial enabled for direct Cylinder receiving. Record the actual assembly date in WITA.

In Room Compatibility, save and review a proposal, then explicitly approve the saved revision as Admin or QA Master. Approval stores a separate `roomApprovals/{productId}` record. It authorizes only the listed Performance rooms. Approve TB-CYL alone for direct Cylinder and Suspension products. A pending edit does not replace an existing approval. Coordinate approval changes with operators before starting work. Existing JOs retain their previous authorization path. No checksheet or engineering standard is approved by this action.

D1, D2 and D3 capabilities require individual product review. WA600-3 Torque Converter and HD785-7 Front Axle exceptions require explicit resolution. No compatibility records are created automatically. New Engine and PT-PPM receipts can wait for approval before allocation. Direct Cylinder needs approval at receiving because it is immediately allocated.

Monthly reporting reads separate WITA week slices and flags a partial result at the existing per-query cap. Daily station counts use completed Performance orders and immutable GLT GOOD attempts. Missing timestamps have no inferred replacement. The deployment requires the matching Firestore rules and the application release together.
