# Contracts

Package `lofi_climb` on Sui testnet. Published id `0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8`.

Shared objects from the publish: GameConfig, Leaderboard, Registry, BadgeArt. The admin holds AdminCap. Display for the profile lives at `0x68e61d063f849fd595476fc41ef7663570ea95eef36471dfddc57eaf803fa36b`.

Entry points players call: `create_profile`, `start_run`, `climb`, `cash_out`, `claim_mission`, `claim_badge_upgrade`. `roll_season` is public and anyone may call it after the season ends. Admin calls set the config and the badge art.

`climb` takes the shared Random object, is a private entry function, and draws on every path. A later command in that transaction may only transfer objects or merge coins.

Events use plain fields: a climb, a finished run, a rolled season. The season event carries the top players as parallel vectors, not nested structs.

`Run` has `store`, so a start and the first climb can share one transaction and the run can be transferred to the player.
