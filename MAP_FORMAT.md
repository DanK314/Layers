# Map directions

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
