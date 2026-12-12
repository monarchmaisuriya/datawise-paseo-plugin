import type { PluginFontSizes, PluginTheme } from "@getpaseo/plugin";

// Paseo's own sizes (packages/app/src/styles/theme.ts, FONT_SIZE). A size Datawise draws differs from Paseo's size
// for the same role, so it moves in proportion when the person changes Paseo's text size.
const PASEO_DEFAULT: PluginFontSizes = { code: 12, content: 15, sm: 12, base: 14, lg: 16, xl: 18, "2xl": 20, "3xl": 22, "4xl": 26 };

// The size to draw text that Datawise draws at `original` when Paseo is at its default size. An app older than
// Paseo 0.21 sends no sizes, so the original stays.
export function fontSize(theme: Pick<PluginTheme, "fontSize">, role: keyof PluginFontSizes, original: number): number {
  const sizes = theme.fontSize;
  if (!sizes) return original;
  return Math.round((original * sizes[role]) / PASEO_DEFAULT[role]);
}
