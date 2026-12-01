# IDSMILE asset audit

Status: not yet investigated. This document is the first development checkpoint.

## Required inventory

| Resource | Evidence / source | Format | Verification |
| --- | --- | --- | --- |
| Song ID and Virtual Live event ID | TBD | Metadata | Pending |
| Original live cast and costumes | TBD | Model / texture | Pending |
| Body motion and root transforms | TBD | Animation | Pending |
| Facial expressions and lip sync | TBD | Animation | Pending |
| Stage geometry and lighting | TBD | Scene / timeline | Pending |
| Song audio and timing | TBD | Audio | Pending |
| Live event cues and dependencies | TBD | Timeline | Pending |

For each source, record upstream version, exact resource identifiers, local extraction or conversion commands, checksums where appropriate, and use/distribution permissions. Do not commit restricted performance data.

## Decision gates

- Native Virtual Live: verify that full song performance tracks are accessible and reconstructable, not only MC scripts.
- 3DMV adaptation: if native tracks are unavailable, inspect all root motion, actor visibility and scene changes with camera cuts disabled.
- Platform: test a representative skinned mesh and animation on the target phone before locking in WebXR versus native Unity.
- Delivery: record a full playback run, stage stability, frame rate, synchronization and any unresolved fidelity gaps.

## Candidate tooling

See the README for upstream links. Tool capabilities and compatibility with this specific song require verification.
