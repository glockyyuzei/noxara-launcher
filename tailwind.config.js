/** @type {import('tailwindcss').Config} */
const color = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const radius = {
  none: "0px",
  sm: "var(--radius-sm)",
  DEFAULT: "var(--radius)",
  md: "var(--radius)",
  lg: "var(--radius-lg)",
  xl: "var(--radius-lg)",
  "2xl": "var(--radius-xl)",
  "3xl": "var(--radius-xl)",
  full: "9999px",
};

module.exports = {
  content: ["./src/renderer/index.html", "./src/renderer/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    borderRadius: radius,
    boxShadow: { none: "none" },
    fontFamily: {
      sans: ["var(--font-ui)"],
      mono: ["var(--font-mono)"],
      display: ["var(--font-display)"],
    },
    fontSize: {
      xs: ["var(--text-xs)", "1.5"], sm: ["var(--text-sm)", "1.5"],
      base: ["var(--text-base)", "1.5"], lg: ["var(--text-lg)", "1.4"],
      xl: ["var(--text-xl)", "1.3"], "2xl": ["var(--text-2xl)", "1.25"],
    },
    transitionProperty: Object.fromEntries(["DEFAULT", "all", "colors", "opacity", "shadow", "transform"].map((key) => [key, "var(--transition-properties)"])),
    transitionDuration: Object.fromEntries(["DEFAULT", "75", "100", "150", "200", "300", "500", "700", "1000"].map((key) => [key, "var(--duration)"])),
    transitionTimingFunction: { DEFAULT: "var(--ease)", out: "var(--ease)" },
    extend: {
      // Compatibility namespace for existing components; all values live in theme.css.
      colors: { noxara: Object.fromEntries(["black", "void", "surface", "elevated", "border", "border-strong", "muted", "subtle", "text", "white", "mint", "success", "error", "warning"].map((key) => [key, color(key)])) },
      animation: {
        "toast-in": "yz-page-in var(--duration) var(--ease)",
        "dropdown-in": "yz-pop-in var(--duration) var(--ease)",
        "fade-in": "yz-fade-in var(--duration) var(--ease)",
        "modal-in": "yz-modal-in var(--duration) var(--ease)",
        "rise-in": "yz-rise-in var(--duration) var(--ease)",
        shimmer: "none",
      },
    },
  },
  plugins: [],
};
