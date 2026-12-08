# Server-side full-match replay reference

This draft isolates the original replay implementation and the public sharing follow-up on the fork's historical account-enabled base. It is intended as a reference for [upstream #1068](https://github.com/sganggs/Stronghold-Protocol/pull/1068), not a proposed migration of the account system to upstream dev.

## Current implementation

The maintained fork implementation is pinned at [`cbc939479`](https://github.com/ForkKILLET/Stronghold-Protocol/tree/cbc9394796181c43be5eea5e6c478b16933c04d6).

- [Capture](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/server/replays/capture.js): record server-confirmed public/private views and accepted actions, all BattleSpecs, shared-pool updates and the battle end time.
- [Timeline](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/shared/replays.js): reconstruct the corresponding state at each time from view deltas.
- [Playback screen](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/public/js/screens/replay.js) and [canvas](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/public/js/replays/canvas.js): independent viewing, including preparation, round and field selection, controls and simulation.
- [Persistent storage](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/server/users/replays.js): one compressed replay per match and separate retention/pinning per account.
- [Public projection](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/server/replays/public.js) and [permissions](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/server/users/publicProfiles.js): public viewers receive the sharing player's preparation view plus all battlefields, subject to the account and individual-replay permissions.
- [Current documentation](https://github.com/ForkKILLET/Stronghold-Protocol/blob/cbc9394796181c43be5eea5e6c478b16933c04d6/docs/REPLAYS.md): configuration, storage, privacy, recovery and limitations.

## Relationship to #1068

The server records fields whether or not any player watches them, and captures the preparation timeline. The client-only proposal has a different strength: portable local recordings and explicit tick-based playback of simulation-affecting inputs. The server archive stores the server's field clock, not an exact acknowledgement of when every client's simulation received an input. The existing player requires a matching content identity for simulation and does not compare replayed outcomes against the original. A shared playback/data interface could preserve the full-match timeline and add the new local import/export, battle controls, unit inspection and outcome checks.

The account persistence and public-profile APIs in this reference are fork-specific. Integration with upstream would require an explicit decision about that persistence layer; the replay capture and timeline/player can be studied independently.
