/** @type {import('tailwindcss').Config} */
function semanticColor(cssVar) {
  return `color-mix(in srgb, var(${cssVar}) calc(100% * <alpha-value>), transparent)`;
}

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        canvas: semanticColor("--bg-canvas"),
        sidebar: semanticColor("--bg-sidebar"),
        surface: {
          DEFAULT: semanticColor("--bg-surface"),
          2: semanticColor("--bg-surface-2"),
          3: semanticColor("--bg-surface-3"),
        },
        primary: semanticColor("--text-primary"),
        secondary: semanticColor("--text-secondary"),
        muted: semanticColor("--text-muted"),
        faint: semanticColor("--text-faint"),
        accent: semanticColor("--accent"),
        hairline: semanticColor("--border-hairline"),
        strong: semanticColor("--border-strong"),
        "emerald-tone": semanticColor("--emerald-text"),
        "amber-tone": semanticColor("--amber-text"),
        "rose-tone": semanticColor("--rose-text"),
        "cyan-tone": semanticColor("--cyan-text"),
      },
      textColor: {
        accent: semanticColor("--accent-text"),
      },
      opacity: {
        12: "0.12",
        18: "0.18",
        92: "0.92",
      },
      boxShadow: {
        xs: "0 1px 2px rgba(0, 0, 0, 0.06)",
      },
      spacing: {
        "0.2": "0.05rem",
        "5.5": "1.375rem",
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Text",
          "Inter",
          "PingFang SC",
          "Hiragino Sans GB",
          "sans-serif",
        ],
        mono: [
          "SF Mono",
          "JetBrains Mono",
          "Menlo",
          "Monaco",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};
