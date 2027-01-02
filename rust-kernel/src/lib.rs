//! TesselForge custom Rust/WASM geometry kernel.
//! Zero-dependency pure Rust geometry analysis ready for native and
//! `wasm32-unknown-unknown` builds.

use std::collections::HashMap;

const QUANT_SCALE: f64 = 1e5;
const VOLUME_EPS: f64 = 1e-12;
const AREA_EPS: f64 = 1e-12;

/// Summary of triangle mesh edge topology and winding consistency.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MeshTopologyReport {
    pub triangle_count: usize,
    pub open_edges: usize,
    pub non_manifold_edges: usize,
    pub is_watertight: bool,
}

#[inline]
fn read_vertex(positions: &[f32], index: u32) -> Option<[f64; 3]> {
    let base = (index as usize).checked_mul(3)?;
    let end = base.checked_add(3)?;
    if end > positions.len() {
        return None;
    }
    let x = positions[base] as f64;
    let y = positions[base + 1] as f64;
    let z = positions[base + 2] as f64;
    if !x.is_finite() || !y.is_finite() || !z.is_finite() {
        return None;
    }
    Some([x, y, z])
}

#[inline]
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

#[inline]
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[inline]
fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

#[inline]
fn length(v: [f64; 3]) -> f64 {
    dot(v, v).sqrt()
}

#[inline]
fn quantize_vertex(p: [f64; 3]) -> [i64; 3] {
    [
        (p[0] * QUANT_SCALE).round() as i64,
        (p[1] * QUANT_SCALE).round() as i64,
        (p[2] * QUANT_SCALE).round() as i64,
    ]
}

#[inline]
fn normalize_aabb(b: [f32; 6]) -> Option<([f32; 3], [f32; 3])> {
    for v in b {
        if !v.is_finite() {
            return None;
        }
    }
    Some((
        [b[0].min(b[3]), b[1].min(b[4]), b[2].min(b[5])],
        [b[0].max(b[3]), b[1].max(b[4]), b[2].max(b[5])],
    ))
}

/// Computes axis-aligned bounding box `[min_x, min_y, min_z, max_x, max_y, max_z]`
/// from a flat xyz vertex slice. Non-finite vertices and trailing incomplete
/// coordinates are ignored; returns `None` if no valid vertex exists.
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
    let mut found = false;

    for chunk in positions.chunks_exact(3) {
        let (x, y, z) = (chunk[0], chunk[1], chunk[2]);
        if !x.is_finite() || !y.is_finite() || !z.is_finite() {
            continue;
        }
        found = true;
        if x < min_x {
            min_x = x;
        }
        if y < min_y {
            min_y = y;
        }
        if z < min_z {
            min_z = z;
        }
        if x > max_x {
            max_x = x;
        }
        if y > max_y {
            max_y = y;
        }
        if z > max_z {
            max_z = z;
        }
    }

    if !found {
        return None;
    }

    Some([min_x, min_y, min_z, max_x, max_y, max_z])
}

/// Computes total triangle surface area for an indexed mesh.
/// Triangles referencing out-of-range or non-finite vertices are skipped.
pub fn compute_surface_area(positions: &[f32], indices: &[u32]) -> f64 {
    let mut area2 = 0.0_f64;
    for tri in indices.chunks_exact(3) {
        let (Some(a), Some(b), Some(c)) = (
            read_vertex(positions, tri[0]),
            read_vertex(positions, tri[1]),
            read_vertex(positions, tri[2]),
        ) else {
            continue;
        };
        let ab = sub(b, a);
        let ac = sub(c, a);
        area2 += length(cross(ab, ac));
    }
    0.5 * area2
}

/// Computes exact tetrahedral signed volume for an indexed mesh.
/// Positive for outward-wound closed meshes, negative for inward-wound meshes.
/// Coordinates are shifted to the first valid vertex to minimize floating-point
/// cancellation for meshes far from the origin.
pub fn compute_signed_volume(positions: &[f32], indices: &[u32]) -> f64 {
    let mut origin: Option<[f64; 3]> = None;
    let mut vol6 = 0.0_f64;

    for tri in indices.chunks_exact(3) {
        let (Some(a), Some(b), Some(c)) = (
            read_vertex(positions, tri[0]),
            read_vertex(positions, tri[1]),
            read_vertex(positions, tri[2]),
        ) else {
            continue;
        };
        let o = *origin.get_or_insert(a);
        let v0 = sub(a, o);
        let v1 = sub(b, o);
        let v2 = sub(c, o);
        vol6 += dot(v0, cross(v1, v2));
    }

    vol6 / 6.0
}

/// Computes the center of mass of an indexed mesh.
/// Uses the volume-weighted tetrahedral centroid for watertight closed meshes
/// where `|volume| > 1e-12`, falling back to the area-weighted surface centroid
/// and finally to the arithmetic mean of valid finite vertices.
pub fn compute_center_of_mass(positions: &[f32], indices: &[u32]) -> Option<[f64; 3]> {
    let mut origin: Option<[f64; 3]> = None;
    let mut vol6_sum = 0.0_f64;
    let mut vol_moment = [0.0_f64; 3];
    let mut area2_sum = 0.0_f64;
    let mut area_moment = [0.0_f64; 3];

    for tri in indices.chunks_exact(3) {
        let (Some(a), Some(b), Some(c)) = (
            read_vertex(positions, tri[0]),
            read_vertex(positions, tri[1]),
            read_vertex(positions, tri[2]),
        ) else {
            continue;
        };
        let o = *origin.get_or_insert(a);
        let v0 = sub(a, o);
        let v1 = sub(b, o);
        let v2 = sub(c, o);

        let tet_vol6 = dot(v0, cross(v1, v2));
        vol6_sum += tet_vol6;
        vol_moment[0] += tet_vol6 * (v0[0] + v1[0] + v2[0]) * 0.25;
        vol_moment[1] += tet_vol6 * (v0[1] + v1[1] + v2[1]) * 0.25;
        vol_moment[2] += tet_vol6 * (v0[2] + v1[2] + v2[2]) * 0.25;

        let tri_area2 = length(cross(sub(v1, v0), sub(v2, v0)));
        if tri_area2 > 0.0 {
            area2_sum += tri_area2;
            let third = 1.0 / 3.0;
            area_moment[0] += tri_area2 * (v0[0] + v1[0] + v2[0]) * third;
            area_moment[1] += tri_area2 * (v0[1] + v1[1] + v2[1]) * third;
            area_moment[2] += tri_area2 * (v0[2] + v1[2] + v2[2]) * third;
        }
    }

    if let Some(o) = origin {
        let vol = vol6_sum / 6.0;
        if vol.abs() > VOLUME_EPS && check_winding_watertight(positions, indices).is_watertight {
            let com = [
                o[0] + vol_moment[0] / vol6_sum,
                o[1] + vol_moment[1] / vol6_sum,
                o[2] + vol_moment[2] / vol6_sum,
            ];
            if com.iter().all(|v| v.is_finite()) {
                return Some(com);
            }
        }

        let area = 0.5 * area2_sum;
        if area > AREA_EPS {
            let com = [
                o[0] + area_moment[0] / area2_sum,
                o[1] + area_moment[1] / area2_sum,
                o[2] + area_moment[2] / area2_sum,
            ];
            if com.iter().all(|v| v.is_finite()) {
                return Some(com);
            }
        }
    }

    let mut sum = [0.0_f64; 3];
    let mut count = 0_usize;
    for chunk in positions.chunks_exact(3) {
        let x = chunk[0] as f64;
        let y = chunk[1] as f64;
        let z = chunk[2] as f64;
        if !x.is_finite() || !y.is_finite() || !z.is_finite() {
            continue;
        }
        sum[0] += x;
        sum[1] += y;
        sum[2] += z;
        count += 1;
    }

    if count == 0 {
        return None;
    }
    let inv = 1.0 / (count as f64);
    Some([sum[0] * inv, sum[1] * inv, sum[2] * inv])
}

/// Computes signed clearance between two AABBs `[min_x, min_y, min_z, max_x, max_y, max_z]`.
/// - Positive: Euclidean minimum distance between separated boxes.
/// - Zero: boxes touch on a face, edge, or corner.
/// - Negative: negated penetration depth along the shallowest overlap axis.
/// Returns `f32::NAN` if any input coordinate is non-finite.
pub fn aabb_clearance(a: [f32; 6], b: [f32; 6]) -> f32 {
    let (Some((a_min, a_max)), Some((b_min, b_max))) = (normalize_aabb(a), normalize_aabb(b))
    else {
        return f32::NAN;
    };

    let dx = a_min[0].max(b_min[0]) - a_max[0].min(b_max[0]);
    let dy = a_min[1].max(b_min[1]) - a_max[1].min(b_max[1]);
    let dz = a_min[2].max(b_min[2]) - a_max[2].min(b_max[2]);

    if dx > 0.0 || dy > 0.0 || dz > 0.0 {
        let px = dx.max(0.0);
        let py = dy.max(0.0);
        let pz = dz.max(0.0);
        (px * px + py * py + pz * pz).sqrt()
    } else {
        let max_d = dx.max(dy).max(dz);
        if max_d == 0.0 {
            0.0
        } else {
            max_d
        }
    }
}

/// Returns `true` when two AABBs overlap or touch (closed-interval intersection).
/// Returns `false` if any input coordinate is non-finite.
pub fn aabb_intersects(a: [f32; 6], b: [f32; 6]) -> bool {
    let (Some((a_min, a_max)), Some((b_min, b_max))) = (normalize_aabb(a), normalize_aabb(b))
    else {
        return false;
    };

    a_min[0] <= b_max[0]
        && a_max[0] >= b_min[0]
        && a_min[1] <= b_max[1]
        && a_max[1] >= b_min[1]
        && a_min[2] <= b_max[2]
        && a_max[2] >= b_min[2]
}

/// Inspects edge topology and directed winding consistency using quantized
/// vertex positions so duplicate seam/flat-shaded vertices are matched accurately.
pub fn check_winding_watertight(positions: &[f32], indices: &[u32]) -> MeshTopologyReport {
    let mut edges: HashMap<([i64; 3], [i64; 3]), (usize, usize)> = HashMap::new();
    let mut triangle_count = 0_usize;

    for tri in indices.chunks_exact(3) {
        let (Some(a), Some(b), Some(c)) = (
            read_vertex(positions, tri[0]),
            read_vertex(positions, tri[1]),
            read_vertex(positions, tri[2]),
        ) else {
            continue;
        };

        let ka = quantize_vertex(a);
        let kb = quantize_vertex(b);
        let kc = quantize_vertex(c);
        if ka == kb || kb == kc || kc == ka {
            continue;
        }

        triangle_count += 1;
        for (u, v) in [(ka, kb), (kb, kc), (kc, ka)] {
            if u < v {
                edges.entry((u, v)).or_insert((0, 0)).0 += 1;
            } else {
                edges.entry((v, u)).or_insert((0, 0)).1 += 1;
            }
        }
    }

    let mut open_edges = 0_usize;
    let mut non_manifold_edges = 0_usize;
    let mut winding_mismatch = false;

    for &(fwd, rev) in edges.values() {
        let total = fwd + rev;
        if total == 1 {
            open_edges += 1;
        } else if total > 2 {
            non_manifold_edges += 1;
        } else if fwd != 1 || rev != 1 {
            winding_mismatch = true;
        }
    }

    let is_watertight =
        triangle_count > 0 && open_edges == 0 && non_manifold_edges == 0 && !winding_mismatch;

    MeshTopologyReport {
        triangle_count,
        open_edges,
        non_manifold_edges,
        is_watertight,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EPS: f64 = 1e-5;
    const F32_EPS: f32 = 1e-5;

    fn assert_close(actual: f64, expected: f64, tol: f64, label: &str) {
        assert!(
            (actual - expected).abs() <= tol,
            "{label}: expected {expected}, got {actual} (diff {})",
            (actual - expected).abs()
        );
    }

    fn assert_close_f32(actual: f32, expected: f32, tol: f32, label: &str) {
        assert!(
            (actual - expected).abs() <= tol,
            "{label}: expected {expected}, got {actual} (diff {})",
            (actual - expected).abs()
        );
    }

    fn make_box(ox: f32, oy: f32, oz: f32, sx: f32, sy: f32, sz: f32) -> (Vec<f32>, Vec<u32>) {
        let x0 = ox;
        let y0 = oy;
        let z0 = oz;
        let x1 = ox + sx;
        let y1 = oy + sy;
        let z1 = oz + sz;

        let positions = vec![
            x0, y0, z0, // 0
            x1, y0, z0, // 1
            x1, y1, z0, // 2
            x0, y1, z0, // 3
            x0, y0, z1, // 4
            x1, y0, z1, // 5
            x1, y1, z1, // 6
            x0, y1, z1, // 7
        ];

        // Outward CCW winding
        let indices = vec![
            // -Z
            0, 2, 1, 0, 3, 2,
            // +Z
            4, 5, 6, 4, 6, 7,
            // -Y
            0, 1, 5, 0, 5, 4,
            // +Y
            3, 6, 2, 3, 7, 6,
            // -X
            0, 4, 7, 0, 7, 3,
            // +X
            1, 2, 6, 1, 6, 5,
        ];

        (positions, indices)
    }

    fn make_tetrahedron() -> (Vec<f32>, Vec<u32>) {
        // Right tetrahedron at origin with legs 1, 1, 1 -> volume = 1/6
        let positions = vec![
            0.0, 0.0, 0.0, // 0
            1.0, 0.0, 0.0, // 1
            0.0, 1.0, 0.0, // 2
            0.0, 0.0, 1.0, // 3
        ];
        // Outward CCW winding
        let indices = vec![
            0, 2, 1, // -Z face
            0, 1, 3, // -Y face
            0, 3, 2, // -X face
            1, 2, 3, // diagonal face
        ];
        (positions, indices)
    }

    #[test]
    fn computes_expected_bounds() {
        let pts = [0.0_f32, -1.0, 2.0, 3.0, 4.0, -5.0];
        assert_eq!(compute_aabb(&pts), Some([0.0, -1.0, -5.0, 3.0, 4.0, 2.0]));
    }

    #[test]
    fn aabb_handles_non_finite_and_short_inputs() {
        assert_eq!(compute_aabb(&[]), None);
        assert_eq!(compute_aabb(&[1.0, 2.0]), None);
        assert_eq!(
            compute_aabb(&[f32::NAN, 0.0, 0.0, f32::INFINITY, 1.0, 2.0]),
            None
        );
        let pts = [
            f32::NAN,
            0.0,
            0.0,
            1.0,
            2.0,
            3.0,
            f32::NEG_INFINITY,
            -5.0,
            -5.0,
            4.0,
            -1.0,
            0.0,
            99.0, // trailing incomplete float ignored
        ];
        assert_eq!(compute_aabb(&pts), Some([1.0, -1.0, 0.0, 4.0, 2.0, 3.0]));
    }

    #[test]
    fn unit_cube_metrics_and_watertight() {
        let (pos, idx) = make_box(0.0, 0.0, 0.0, 1.0, 1.0, 1.0);
        assert_close(compute_surface_area(&pos, &idx), 6.0, EPS, "unit cube area");
        assert_close(compute_signed_volume(&pos, &idx), 1.0, EPS, "unit cube volume");

        let com = compute_center_of_mass(&pos, &idx).expect("unit cube CoM");
        assert_close(com[0], 0.5, EPS, "unit cube CoM x");
        assert_close(com[1], 0.5, EPS, "unit cube CoM y");
        assert_close(com[2], 0.5, EPS, "unit cube CoM z");

        let report = check_winding_watertight(&pos, &idx);
        assert_eq!(report.triangle_count, 12);
        assert_eq!(report.open_edges, 0);
        assert_eq!(report.non_manifold_edges, 0);
        assert!(report.is_watertight);
    }

    #[test]
    fn rectangular_box_2x3x4_metrics() {
        let (pos, idx) = make_box(1.0, -2.0, 5.0, 2.0, 3.0, 4.0);
        assert_close(compute_surface_area(&pos, &idx), 52.0, EPS, "box area");
        assert_close(compute_signed_volume(&pos, &idx), 24.0, EPS, "box volume");

        let com = compute_center_of_mass(&pos, &idx).expect("box CoM");
        assert_close(com[0], 2.0, EPS, "box CoM x");
        assert_close(com[1], -0.5, EPS, "box CoM y");
        assert_close(com[2], 7.0, EPS, "box CoM z");

        let report = check_winding_watertight(&pos, &idx);
        assert_eq!(report.triangle_count, 12);
        assert_eq!(report.open_edges, 0);
        assert_eq!(report.non_manifold_edges, 0);
        assert!(report.is_watertight);
    }

    #[test]
    fn tetrahedron_metrics_and_winding() {
        let (pos, idx) = make_tetrahedron();
        let expected_area = 1.5 + 3.0_f64.sqrt() * 0.5;
        let expected_vol = 1.0 / 6.0;
        assert_close(
            compute_surface_area(&pos, &idx),
            expected_area,
            EPS,
            "tet area",
        );
        assert_close(
            compute_signed_volume(&pos, &idx),
            expected_vol,
            EPS,
            "tet volume",
        );

        let com = compute_center_of_mass(&pos, &idx).expect("tet CoM");
        assert_close(com[0], 0.25, EPS, "tet CoM x");
        assert_close(com[1], 0.25, EPS, "tet CoM y");
        assert_close(com[2], 0.25, EPS, "tet CoM z");

        let report = check_winding_watertight(&pos, &idx);
        assert_eq!(report.triangle_count, 4);
        assert_eq!(report.open_edges, 0);
        assert_eq!(report.non_manifold_edges, 0);
        assert!(report.is_watertight);

        // Inverted winding flips signed volume sign and still yields exact CoM.
        let mut flipped = idx.clone();
        for tri in flipped.chunks_exact_mut(3) {
            tri.swap(1, 2);
        }
        assert_close(
            compute_signed_volume(&pos, &flipped),
            -expected_vol,
            EPS,
            "flipped tet volume",
        );
        let flipped_com = compute_center_of_mass(&pos, &flipped).expect("flipped tet CoM");
        assert_close(flipped_com[0], 0.25, EPS, "flipped tet CoM x");
        assert!(check_winding_watertight(&pos, &flipped).is_watertight);
    }

    #[test]
    fn single_flipped_triangle_fails_winding_check() {
        let (pos, mut idx) = make_tetrahedron();
        idx.swap(1, 2); // flip only the first triangle
        let report = check_winding_watertight(&pos, &idx);
        assert_eq!(report.triangle_count, 4);
        assert_eq!(report.open_edges, 0);
        assert_eq!(report.non_manifold_edges, 0);
        assert!(!report.is_watertight);
    }

    #[test]
    fn quantized_vertices_match_unindexed_cube() {
        let (indexed_pos, indexed_idx) = make_box(0.0, 0.0, 0.0, 1.0, 1.0, 1.0);
        let mut unindexed_pos = Vec::with_capacity(indexed_idx.len() * 3);
        let mut unindexed_idx = Vec::with_capacity(indexed_idx.len());
        for (i, &vi) in indexed_idx.iter().enumerate() {
            let b = (vi as usize) * 3;
            unindexed_pos.extend_from_slice(&indexed_pos[b..b + 3]);
            unindexed_idx.push(i as u32);
        }
        let report = check_winding_watertight(&unindexed_pos, &unindexed_idx);
        assert_eq!(report.triangle_count, 12);
        assert_eq!(report.open_edges, 0);
        assert_eq!(report.non_manifold_edges, 0);
        assert!(report.is_watertight);
    }

    #[test]
    fn open_quad_and_triangle_report_open_edges() {
        let pos = vec![
            0.0_f32, 0.0, 0.0,
            2.0, 0.0, 0.0,
            2.0, 1.0, 0.0,
            0.0, 1.0, 0.0,
        ];
        let quad_idx = vec![0, 1, 2, 0, 2, 3];
        let quad_report = check_winding_watertight(&pos, &quad_idx);
        assert_eq!(quad_report.triangle_count, 2);
        assert_eq!(quad_report.open_edges, 4);
        assert_eq!(quad_report.non_manifold_edges, 0);
        assert!(!quad_report.is_watertight);

        assert_close(compute_surface_area(&pos, &quad_idx), 2.0, EPS, "quad area");
        let com = compute_center_of_mass(&pos, &quad_idx).expect("quad CoM");
        assert_close(com[0], 1.0, EPS, "quad CoM x");
        assert_close(com[1], 0.5, EPS, "quad CoM y");
        assert_close(com[2], 0.0, EPS, "quad CoM z");

        let tri_idx = vec![0, 1, 2];
        let tri_report = check_winding_watertight(&pos, &tri_idx);
        assert_eq!(tri_report.triangle_count, 1);
        assert_eq!(tri_report.open_edges, 3);
        assert_eq!(tri_report.non_manifold_edges, 0);
        assert!(!tri_report.is_watertight);
    }

    #[test]
    fn non_manifold_shared_edge_detected() {
        // Three triangles sharing edge (0, 1).
        let pos = vec![
            0.0_f32, 0.0, 0.0, // 0
            1.0, 0.0, 0.0, // 1
            0.0, 1.0, 0.0, // 2
            0.0, -1.0, 0.0, // 3
            0.0, 0.0, 1.0, // 4
        ];
        let idx = vec![0, 1, 2, 0, 1, 3, 0, 1, 4];
        let report = check_winding_watertight(&pos, &idx);
        assert_eq!(report.triangle_count, 3);
        assert!(report.non_manifold_edges >= 1);
        assert_eq!(report.non_manifold_edges, 1);
        assert_eq!(report.open_edges, 6);
        assert!(!report.is_watertight);
    }

    #[test]
    fn aabb_clearance_and_intersection_cases() {
        let a = [0.0_f32, 0.0, 0.0, 2.0, 2.0, 2.0];

        // Separated along X by 3.0
        let sep_x = [5.0_f32, 0.5, 0.5, 7.0, 1.5, 1.5];
        assert_close_f32(aabb_clearance(a, sep_x), 3.0, F32_EPS, "separated x");
        assert!(!aabb_intersects(a, sep_x));

        // Separated diagonally (3, 4, 0) -> Euclidean distance 5.0
        let sep_diag = [5.0_f32, 6.0, 0.0, 6.0, 7.0, 1.0];
        assert_close_f32(aabb_clearance(a, sep_diag), 5.0, F32_EPS, "separated diag");
        assert!(!aabb_intersects(a, sep_diag));

        // Touching face
        let touch = [2.0_f32, 0.0, 0.0, 4.0, 2.0, 2.0];
        let c_touch = aabb_clearance(a, touch);
        assert_eq!(c_touch, 0.0);
        assert!(!c_touch.is_sign_negative());
        assert!(aabb_intersects(a, touch));

        // Overlapping: overlap extents (0.5, 1.0, 2.0) -> min axis penetration 0.5
        let overlap = [1.5_f32, 1.0, 0.0, 3.5, 3.0, 2.0];
        assert_close_f32(aabb_clearance(a, overlap), -0.5, F32_EPS, "overlap min axis");
        assert!(aabb_intersects(a, overlap));

        // Fully contained: box [0,0,0,10,10,10] and [2,3,4,4,6,8] -> extents (2,3,4) -> -2.0
        let outer = [0.0_f32, 0.0, 0.0, 10.0, 10.0, 10.0];
        let inner = [2.0_f32, 3.0, 4.0, 4.0, 6.0, 8.0];
        assert_close_f32(aabb_clearance(outer, inner), -2.0, F32_EPS, "contained box");
        assert!(aabb_intersects(outer, inner));

        // Non-finite inputs
        let bad = [f32::NAN, 0.0, 0.0, 1.0, 1.0, 1.0];
        assert!(aabb_clearance(a, bad).is_nan());
        assert!(!aabb_intersects(a, bad));
    }

    #[test]
    fn empty_degenerate_and_out_of_range_indices() {
        assert_eq!(compute_surface_area(&[], &[]), 0.0);
        assert_eq!(compute_signed_volume(&[], &[]), 0.0);
        assert_eq!(compute_center_of_mass(&[], &[]), None);
        let empty_report = check_winding_watertight(&[], &[]);
        assert_eq!(empty_report.triangle_count, 0);
        assert_eq!(empty_report.open_edges, 0);
        assert_eq!(empty_report.non_manifold_edges, 0);
        assert!(!empty_report.is_watertight);

        // Degenerate zero-area triangle: CoM falls back to vertex mean.
        let degen_pos = vec![0.0_f32, 0.0, 0.0, 3.0, 0.0, 0.0, 6.0, 0.0, 0.0];
        let degen_idx = vec![0, 1, 2, 0, 0, 1];
        assert_close(compute_surface_area(&degen_pos, &degen_idx), 0.0, EPS, "degen area");
        assert_close(compute_signed_volume(&degen_pos, &degen_idx), 0.0, EPS, "degen vol");
        let degen_com = compute_center_of_mass(&degen_pos, &degen_idx).expect("degen CoM fallback");
        assert_close(degen_com[0], 3.0, EPS, "degen CoM x");
        assert_close(degen_com[1], 0.0, EPS, "degen CoM y");
        assert_close(degen_com[2], 0.0, EPS, "degen CoM z");
        assert!(!check_winding_watertight(&degen_pos, &degen_idx).is_watertight);

        // Out-of-range indices are skipped safely without panicking.
        let pos = vec![
            0.0_f32, 0.0, 0.0,
            2.0, 0.0, 0.0,
            0.0, 2.0, 0.0,
        ];
        let bad_idx = vec![0, 1, 999, u32::MAX, 0, 1, 0, 1, 2, 0, 1]; // trailing incomplete pair ignored
        assert_close(compute_surface_area(&pos, &bad_idx), 2.0, EPS, "oor area");
        let oor_report = check_winding_watertight(&pos, &bad_idx);
        assert_eq!(oor_report.triangle_count, 1);
        assert_eq!(oor_report.open_edges, 3);
        assert!(!oor_report.is_watertight);
    }
}
