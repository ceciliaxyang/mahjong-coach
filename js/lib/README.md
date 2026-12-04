The 3D version's libraries, as published on npm (unchanged):

- three.js 0.170.0 (MIT): three.module.min.js, RoundedBoxGeometry.js, RoomEnvironment.js
- @dimforge/rapier3d-compat 0.14.0 (Apache 2.0): rapier.es.js

room.png is three.js's RoomEnvironment, already blurred for reflections (PMREMGenerator.fromScene, sigma 0.04), so it isn't
worked out again on every visit. Each channel is log2(1 + 16v) / 9.8162.
