# Map directions

`K` is a solid diamagnetic shield in the MAGNETIC palette. In its active
layers it cuts the magnet's entire forward strip at the nearest shield edge;
boxes beyond that point receive neither attraction nor repulsion. The range
display stops there too. Other layers pass magnetic force through the shield.
It also blocks lasers, like a regular solid block. `H` and `K` are grouped in
MAGNETIC (shortcut 7); iron boxes remain in OBJECT (shortcut 6).

`H` is a solid directional magnet (default direction `2`, right). Its forward
line is one tile wide with unlimited distance. A box receives force whenever
its body overlaps that strip; the displayed filled band and edge guides show
the strip's actual width. In an active layer, it
affects only active iron boxes: receiving a laser pulls boxes toward the magnet
along the selected axis; without a laser it pushes them away along that axis. Force does not weaken with distance and
does not move the player. Any face can receive matching-layer laser input;
the selected direction controls the force area. Magnets absorb the beam.

`I` in the object layer places an iron box, colored by the color layer. Its
collision body is 0.9 × 0.9 tiles, centered in its starting cell. It falls and
can be pushed or stood on in active layers; inactive layers freeze its position
and velocity and allow other bodies to pass through. On layer changes, overlapping
active boxes with fewer RGB channels break; equal channel counts break both.
Retrying or respawning restores the boxes to their original positions.
Boxes are immune to lasers and block them at their actual 0.9-tile body in
their active layers. Moving or destroying a box updates beam paths and circuit
inputs; inactive boxes let the beam through. A player can lift an active box resting on their
head by jumping, with a loaded jump height of roughly one tile. Lifted stacks
still collide with ceilings; top contacts never count as horizontal pushes.
When a box rises into a player standing above it, collision is resolved
vertically instead of ejecting the player sideways. Boxes do not automatically
transport players horizontally.

`color` and `object` describe the color and type of each cell. The optional
`direction` layer describes orientation at the same cell position.

New directional object codes:

| Object | Tile | Default when direction is omitted or `.` |
| --- | --- | --- |
| `F` | Airflow | `0` — up |
| `L` | Laser emitter | `2` — right |
| `M` | Mirror | `2` — 45° surface |

Airflow and laser directions are clockwise: `0` up, `1` up-right, `2` right,
`3` down-right, `4` down, `5` down-left, `6` left, `7` up-left.
Mirror angles are clockwise from horizontal, in 22.5° increments:
`0` = 0°, `1` = 22.5°, …, `7` = 157.5°.

The editor exports map code using text grids:

```js
{
    width: 5,
    height: 1,
    color: `WWRBW`,
    object: `@FLM$`,
    direction: `.716.`
}
```

`direction` can be omitted entirely, including in official maps. When supplied,
it must have the same width and height as the map and contain `0`–`7` or `.`.
Use `.` for cells with no direction or to request a tile's default.
An array is also accepted in map code: `direction: [[".", 7, 1, 6, "."]]`.

Browser saves and uploaded maps use two-dimensional arrays for all three layers.
Direction cells may be digits as numbers or strings; the editor saves strings.
Painting, resizing, erasing, clipboard, undo, autosave and verification include
the direction layer.

Legacy maps remain readable: `0`–`7` in `object` encode airflow directions,
`a`–`h` encode laser directions, and `i`–`p` encode mirror angles. Their original
orientations remain intact when `direction` is absent. Loading these maps in the
editor converts the old symbols to `F`/`L`/`M` and fills in `direction`. An explicit
direction overrides the orientation encoded in an old symbol.

`Z` places a ZERO-G BOX in OBJECT. Its body fills exactly one tile. It shares
iron-box layer activation, overlap breaking, laser blocking and respawn rules,
but has no gravity and ignores airflow and black holes. Players cannot push or
lift it. Magnets accelerate it at 3000 px/s² with a 240 px/s directional cap
(iron boxes: 12000 and 900); drag on both axes lets it settle when force ends.
Riders receive no automatic horizontal transport.

`U` places a MIRROR BOX in OBJECT. It fills one entire tile and shares the
iron box's gravity, pushing, lifting, stacking, layer activation, overlap breaking
and reset behavior, and responds to magnets. Its `direction` selects the same
eight mirror angles as `M` (default `2`, 45 degrees). Lasers reflect from the
finite mirror surface at the box's current position; parallel rays or rays
missing that surface pass through, as with ordinary mirrors. The visible
surface and ray intersection both span 92% of the box along its chosen angle.
Moving boxes update laser paths and circuit inputs immediately.

`J` places a DIAMAGNETIC BOX in OBJECT. It shares iron-box physics and laser
blocking, but magnets never attract or repel it. In its active layers its
current one-tile body cuts the entire forward magnetic strip at the nearest
edge, just like a movable `K` shield. Moving, destroying or deactivating the
box updates the shield and the magnet range display. Other forces can move it.

MIRROR BOX and DIAMAGNETIC BOX have mass 2: pushing moves them half as far,
head lifting uses a reduced jump speed, and magnetic acceleration/speed limits
are divided by two (the diamagnetic box remains immune to magnets). Gravity
acceleration stays the same. Their visible dimensions, preview optics, collision
bodies and magnetic shielding all use the full 1 × 1 tile.

`B` places a LASER BOX in OBJECT. It is a heavy, full-tile magnetic box with
gravity and a glowing laser coating on all four faces. Touching any face or
corner in an active layer kills the player, including landing, head contact,
layer activation and contact caused by a moving box. Relative swept contact
prevents tunneling. Inactive boxes are harmless and intangible. Its body blocks
lasers; the coating does not emit distant beams or signal other circuit inputs.
It shares box reset and overlap-breaking rules. Players cannot push or lift it
because its surface is lethal; magnets, airflow and black holes can move it.

`G` places a pass-through GRAVITY CONTROL in FORCES. The direction layer accepts
four target directions: `0` up, `2` right, `4` down (default), `6` left.
Legacy odd values (`1`, `3`, `5`, `7`) still load as the preceding even target;
normalizing or saving a map discards their old rotation-choice bit. Touching or
crossing its active area sets the contacting player/box's gravity without
blocking movement or lasers. The trigger occupies the central 80% of the tile
(6.4 px inset on each side of a 64 px tile), so grazing its outer edge is safe.
Each body remembers its own direction after
leaving and changing layers; retry/respawn restores downwards gravity. Inactive
controllers do nothing. Zero-G boxes remain gravity-free even if their stored
direction changes.

Movement, friction, jumping, ground contact, pushing, head lifting and
pulse/lever landings follow each body's gravity frame. Gravity and the camera
snap to the new direction immediately, without a rotation animation or fade.
A player gravity change produces a 60 ms white flash at 30% opacity. Box-only
changes do not flash or rotate the view. HUD and touch controls stay upright.
The lighting mask covers the rotated viewport. Existing maps default to down.

Changing gravity preserves world-space velocity, the 2400 px/s² gravity
acceleration strength, and player movement acceleration. Only the force/input
basis changes. Retry and respawn reset gravity to down as usual.

The editor shows only the four target arrows. Clockwise/counterclockwise
selection and its curved-arrow marker have been removed because gravity and
the view change immediately.

Entering an active controller also teleports the body to the nearest solid
surface ahead in the selected gravity direction, using its full width to
select a valid landing. Static blocks and active boxes can serve as surfaces;
the controller itself is pass-through. No surface means player death/respawn,
or destruction for a box. Teleporting preserves velocity and acceleration,
and has no travel interpolation. Player teleports produce the short flash.
