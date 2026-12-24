export const colors = {
  primary: "#1F6F5F",
  primaryDark: "#174F45",
  accent: "#E4A44A",
  background: "#F5F7F4",
  surface: "#FFFFFF",
  textPrimary: "#17201D",
  textSecondary: "#65716C",
  success: "#2E7D5B",
  warning: "#B87920",
  danger: "#B94A48",
  border: "#DDE5E1",
  muted: "#EEF4F0"
} as const;

export const radii = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  pill: 999
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32
} as const;

export const typography = {
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
  h1: 28,
  h2: 22,
  h3: 18,
  body: 15,
  caption: 12
} as const;

export const shadows = {
  card: "0 10px 28px rgba(23, 32, 29, 0.08)",
  soft: "0 6px 18px rgba(23, 32, 29, 0.06)"
} as const;

export const brand = {
  chineseName: "致仁Hub",
  englishName: "Zhiren Hub",
  tagline: "连接同学，协作校园",
  englishTagline: "Connect. Collaborate. Belong.",
  unofficialNotice: "本项目由南方科技大学致仁书院学生个人发起与维护，非学校官方信息系统。"
} as const;

export const cssVariables = `
:root {
  --zh-primary: ${colors.primary};
  --zh-primary-dark: ${colors.primaryDark};
  --zh-accent: ${colors.accent};
  --zh-background: ${colors.background};
  --zh-surface: ${colors.surface};
  --zh-text-primary: ${colors.textPrimary};
  --zh-text-secondary: ${colors.textSecondary};
  --zh-success: ${colors.success};
  --zh-warning: ${colors.warning};
  --zh-danger: ${colors.danger};
  --zh-border: ${colors.border};
  --zh-muted: ${colors.muted};
  --zh-radius-sm: ${radii.sm}px;
  --zh-radius-md: ${radii.md}px;
  --zh-radius-lg: ${radii.lg}px;
  --zh-shadow-card: ${shadows.card};
  --zh-font-family: ${typography.fontFamily};
}
`;

export type ZhirenColorName = keyof typeof colors;
