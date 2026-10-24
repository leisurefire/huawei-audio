//! Logical panel coordinates and the inverse of the native parent transform.
pub const WIDTH: f32 = 420.;
pub const HEIGHT: f32 = 600.;
pub const PAD: f32 = 40.;
pub const RADIUS: f32 = 24.;

pub fn local(x: f32, y: f32, dpi: f32, progress: f32) -> (f32, f32) {
    let scale = 0.8 + 0.2 * progress;
    (
        (x / dpi - PAD - WIDTH / 2.) / scale + WIDTH / 2.,
        (y / dpi - PAD - 32. * (1. - progress) - HEIGHT) / scale + HEIGHT,
    )
}

pub fn inside(x: f32, y: f32) -> bool {
    if !(0.0..WIDTH).contains(&x) || !(0.0..HEIGHT).contains(&y) {
        return false;
    }
    let cx = x.clamp(RADIUS, WIDTH - RADIUS);
    let cy = y.clamp(RADIUS, HEIGHT - RADIUS);
    (x - cx).powi(2) + (y - cy).powi(2) <= RADIUS * RADIUS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inverse_transform_keeps_clicks_on_content_at_each_dpi() {
        for dpi in [1., 1.25, 1.5, 2., 2.5] {
            for progress in [0., 0.45, 1., 1.025] {
                for (x, y) in [(24., 24.), (200., 220.), (380., 540.)] {
                    let scale = 0.8 + 0.2 * progress;
                    let physical_x = (PAD + WIDTH / 2. + (x - WIDTH / 2.) * scale) * dpi;
                    let physical_y =
                        (PAD + 32. * (1. - progress) + HEIGHT + (y - HEIGHT) * scale) * dpi;
                    let actual = local(physical_x, physical_y, dpi, progress);
                    assert!((actual.0 - x).abs() < 0.001);
                    assert!((actual.1 - y).abs() < 0.001);
                }
            }
        }
    }

    #[test]
    fn rounded_corners_do_not_intercept_background_clicks() {
        for (x, y) in [
            (0., 0.),
            (WIDTH - 1., 0.),
            (0., HEIGHT - 1.),
            (WIDTH - 1., HEIGHT - 1.),
            (-1., 200.),
            (WIDTH, 200.),
        ] {
            assert!(!inside(x, y));
        }
        for (x, y) in [
            (24., 0.),
            (0., 24.),
            (WIDTH / 2., HEIGHT / 2.),
            (WIDTH - 24., HEIGHT - 1.),
        ] {
            assert!(inside(x, y));
        }
    }
}
