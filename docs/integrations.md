# Integration status

The preview reads bundled examples. It needs no credentials or external permissions. Do not connect it to a production network.

| Planned source | Evidence expected | Permission boundary |
| --- | --- | --- |
| Linux | Inventory, heartbeat and selected audit events | Dedicated read-only agent with explicit enrollment |
| Applications | Sanitized errors, request timings and release markers | Optional project-scoped ingestion, no repository access |
| Identity provider | Users, roles and access changes | Selected directory read permissions |
| Database | Changes to selected tables and separate audit events | Independent read, change-stream and action accounts |
| Mail and network gateway | Approved metadata and delivery status | Explicit policy and source selection |

A change stream alone cannot establish who read a record or which roles an application enforced. Each connector will need verified permissions, field mapping, a test event, rotation and removal instructions. No connector or SDK is available to install yet.
