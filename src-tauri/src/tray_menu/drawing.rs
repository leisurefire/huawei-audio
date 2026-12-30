//! Text-only rows like the three-item shortcut bar menu in Huawei's PC guide
//! https://consumer.huawei.com/cn/support/content/zh-cn16049025/
//! Dimensions are approximations in DIPs. DWM supplies the live backdrop.
use super::{px, Material, DRAWITEMSTRUCT, INSET};
use windows::{
    core::{w, Result, PCWSTR},
    Win32::{
        Foundation::RECT,
        Graphics::{
            Direct2D::{Common::*, *},
            DirectWrite::*,
            Dxgi::Common::DXGI_FORMAT_B8G8R8A8_UNORM,
            Gdi::HDC,
        },
    },
};
use windows_numerics::Vector2;
use windows_sys::Win32::UI::Controls::{ODS_DISABLED, ODS_GRAYED, ODS_SELECTED};

const TEXT_INSET: f32 = 16.;

pub(super) struct Drawing {
    target: ID2D1DCRenderTarget,
    layouts: Vec<(IDWriteTextLayout, f32)>,
    ink: ID2D1SolidColorBrush,
    hover: ID2D1SolidColorBrush,
    divider: ID2D1SolidColorBrush,
    surface: D2D1_COLOR_F,
    pub dpi: u32,
    pub width: i32,
    pub row: i32,
    pub background: u32,
    pub foreground: u32,
}

fn rect(left: f32, top: f32, right: f32, bottom: f32) -> D2D_RECT_F {
    D2D_RECT_F {
        left,
        top,
        right,
        bottom,
    }
}
fn round(rect: D2D_RECT_F, r: f32) -> D2D1_ROUNDED_RECT {
    D2D1_ROUNDED_RECT {
        rect,
        radiusX: r,
        radiusY: r,
    }
}
fn color(rgb: u32, a: f32) -> D2D1_COLOR_F {
    D2D1_COLOR_F {
        r: (rgb >> 16) as f32 / 255.,
        g: ((rgb >> 8) & 255) as f32 / 255.,
        b: (rgb & 255) as f32 / 255.,
        a,
    }
}

unsafe fn family(write: &IDWriteFactory, english: bool) -> PCWSTR {
    let fallback = if english {
        w!("Segoe UI")
    } else {
        w!("Microsoft YaHei UI")
    };
    let mut fonts = None;
    if write.GetSystemFontCollection(&mut fonts, false).is_ok() {
        if let Some(fonts) = fonts {
            for name in [w!("HarmonyOS Sans SC"), w!("HarmonyOS Sans")] {
                let mut found = Default::default();
                if fonts.FindFamilyName(name, &mut 0, &mut found).is_ok() && found.as_bool() {
                    return name;
                }
            }
        }
    }
    fallback
}

impl Drawing {
    pub(super) unsafe fn new(
        dpi: u32,
        size: f32,
        dark: bool,
        material: Material,
        labels: &[Vec<u16>; 3],
    ) -> Result<Self> {
        let factory: ID2D1Factory = D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None)?;
        let target = factory.CreateDCRenderTarget(&D2D1_RENDER_TARGET_PROPERTIES {
            pixelFormat: D2D1_PIXEL_FORMAT {
                format: DXGI_FORMAT_B8G8R8A8_UNORM,
                alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
            },
            dpiX: dpi as f32,
            dpiY: dpi as f32,
            ..Default::default()
        })?;
        target.SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        let write: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)?;
        let english = labels[0].iter().all(|&c| c < 128);
        let font = write.CreateTextFormat(
            family(&write, english),
            None,
            DWRITE_FONT_WEIGHT_NORMAL,
            DWRITE_FONT_STYLE_NORMAL,
            DWRITE_FONT_STRETCH_NORMAL,
            size,
            if english { w!("en-us") } else { w!("zh-cn") },
        )?;
        font.SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP)?;
        let mut layouts = Vec::with_capacity(3);
        let mut width = 184f32;
        let mut row = 34f32;
        for label in labels {
            let layout = write.CreateTextLayout(label, &font, 2048., 512.)?;
            let mut metrics = DWRITE_TEXT_METRICS::default();
            layout.GetMetrics(&mut metrics)?;
            width = width.max(metrics.widthIncludingTrailingWhitespace + 2. * TEXT_INSET);
            row = row.max(metrics.height + 10.);
            layouts.push((layout, metrics.height));
        }
        let tint = earpan_composition::panel_tint(dark, material != Material::Glass);
        let surface = if material == Material::Canvas {
            // Match --canvas in src/tokens.css when the center uses the WebView fallback.
            if dark {
                0
            } else {
                0xf1f3f5
            }
        } else {
            u32::from_be_bytes([0, tint.R, tint.G, tint.B])
        };
        let ink = if dark { 0xffffff } else { 0 };
        let brush = |alpha| target.CreateSolidColorBrush(&color(ink, alpha), None);
        Ok(Self {
            dpi,
            layouts,
            width: px(dpi, width.ceil() as i32),
            row: px(dpi, row.ceil() as i32),
            background: surface.swap_bytes() >> 8, // GDI COLORREF is BGR
            foreground: if dark { 0xf5f5f5 } else { 0x191919 },
            surface: color(surface, tint.A as f32 / 255.),

            ink: brush(0.90)?,
            hover: brush(if dark { 0.095 } else { 0.055 })?,
            divider: brush(if dark { 0.16 } else { 0.127 })?,
            target,
        })
    }

    pub unsafe fn draw(&self, item: &DRAWITEMSTRUCT, row: usize, glass: bool) -> Result<()> {
        let r = item.rcItem;
        let dc = &self.target;
        dc.BindDC(
            HDC(item.hDC),
            &RECT {
                left: r.left,
                top: r.top,
                right: r.right,
                bottom: r.bottom,
            },
        )?;
        let pixel = 96. / self.dpi as f32;
        let width = (r.right - r.left) as f32 * pixel;
        let height = (r.bottom - r.top) as f32 * pixel;
        dc.BeginDraw();
        let mut bg = self.surface;
        if !glass {
            bg.a = 1.;
        }
        dc.Clear(Some(&bg));
        if row == super::DIVIDER {
            // Reference: a single physical pixel, inset about 9% on each side.
            // Snap all four edges before converting to DIPs at fractional scales.
            let inset = ((r.right - r.left) as f32 * 0.09).round() * pixel;
            let y = ((r.bottom - r.top) / 2) as f32 * pixel;
            dc.FillRectangle(&rect(inset, y, width - inset, y + pixel), &self.divider);
        } else if let Some(index) = super::ACTIONS.iter().position(|&pos| pos == row) {
            let disabled = item.itemState & (ODS_DISABLED | ODS_GRAYED) != 0;
            if !disabled && item.itemState & ODS_SELECTED != 0 {
                let pad = px(self.dpi, INSET) as f32 * pixel;
                dc.FillRoundedRectangle(
                    &round(rect(pad, 0., width - pad, height), 9.),
                    &self.hover,
                );
            }
            self.ink.SetOpacity(if disabled { 0.4 } else { 1. });
            let (layout, h) = &self.layouts[index];
            dc.DrawTextLayout(
                Vector2::new(TEXT_INSET, (height - h) * 0.5),
                layout,
                &self.ink,
                D2D1_DRAW_TEXT_OPTIONS_NONE,
            );
        }
        dc.EndDraw(None, None)
    }
}
