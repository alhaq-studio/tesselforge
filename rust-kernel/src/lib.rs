//! TesselForge custom Rust/WASM geometry kernel.
//! Reserved for compute-heavy spatial indexing, clearance checks,
//! procedural displacement, and batch mesh transforms.

/// Computes axis-aligned bounding box [min_x, min_y, min_z, max_x, max_y, max_z]
/// from a flat xyz vertex slice.
pub fn compute_aabb(positions: &[f32]) -> Option<[f32; 6]> {
    if positions.len() < 3 {
        return None;
    }
    let mut min_x = f32::INFINITY;
    let mut min_y = f32::INFINITY;
    let mut min_z = f32::INFINITY;
    let mut max_x = f32::NEG_INFINITY;
    let mut max_y = f32::NEG_INFINITY;
    let mut max_z = f32::NEG_INFINITY;

    for chunk in positions.chunks_exact(3) {
        let (x, y, z) = (chunk[0], chunk[1], chunk[2]);
        if x < min_x { min_x = x; }
        if y < min_y { min_y = y; }
        if z < min_z { min_z = z; }
        if x > max_x { max_x = x; }
        if y > max_y { max_y = y; }
        if z > max_z { max_z = z; }
    }

    Some([min_x, min_y, min_z, max_x, max_y, max_z])
}

#[cfg(test)]
mod tests {
    use super::compute_aabb;

    #[test]
    fn computes_expected_bounds() {
        let pts = [0.0_f32, -1.0, 2.0, 3.0, 4.0, -5.0];
        assert_eq!(compute_aabb(&pts), Some([0.0, -1.0, -5.0, 3.0, 4.0, 2.0]));
    }
}
