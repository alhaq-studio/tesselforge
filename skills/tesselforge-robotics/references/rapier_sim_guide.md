# Rapier WASM Simulation Guide

Focused reference for deterministic offline rigid-body and articulated multibody simulation via `tesselforge_simulate` (`@dimforge/rapier3d-compat`).

## 1. Collider Selection
- `box`, `sphere`, `cylinder`: fastest and most stable for simple links, bumpers, wheels, and ground contacts.
- `convexHull`: tight convex wrapper around explicit `vertices[]` (or centered mesh vertices via `colliderMode: "convexHull"`). Best for dynamic irregular parts like brackets, teeth, and housings.
- `trimesh`: exact triangle surface (`vertices[]` + `indices[]` or `colliderMode: "trimesh"`). Use primarily for **static (`mass: 0`)** ramps, chutes, terrain, and fixtures.

## 2. Articulated Joints
- Pass `joints[]` with `type`: `"fixed"`, `"revolute"`, or `"prismatic"`, referencing existing body IDs (`bodyA`, `bodyB`), local anchors (`anchorA`, `anchorB`), optional `axis` (normalized unit vector), and optional `limits: [min, max]`.
- Ensure connected bodies do **not** start overlapping at initialization; offset `carriage`/`link` geometry cleanly relative to the parent anchor so depenetration impulses do not mask joint-limit behavior.
- Verify `jointCount` in the tool response matches the intended number of constraints.

## 3. Done Means Measured After Settle
- Never declare a mechanism stable based solely on the final step count or initial placement.
- Always check `finalBodies`:
  - `asleep === true` (or near-zero `linearVelocity` magnitude) for resting checks,
  - expected `groundContacts` and body-to-body `contacts`,
  - `displacement` within tolerance (no tipping, drift, or tunneling).
- Keep `recordKeyframes: false` (default) during routine checks to keep context lean; enable `recordKeyframes: true` with `keyframeStride: 10` when debugging trajectories.

## 4. Friction & Contact Gotchas
- Rapier combines friction coefficients across colliding pairs. Lowering floor friction alone may still produce high effective friction if the moving body keeps a high default `friction`.
- Set `friction` explicitly on **both** contacting bodies (and test against a known slope/ramp) when validating slip or rolling behavior.
