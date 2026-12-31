import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#1c2430", soft: "#4a5566", faint: "#8a94a3" },
        paper: { DEFAULT: "#fbfaf7", card: "#ffffff", line: "#e6e2da" },
        brick: { DEFAULT: "#b4462f", dark: "#8f3522", light: "#f6e7e2" },
        sage: { DEFAULT: "#3f6b55", light: "#e5efe9" },
        amber: { light: "#fbf1dc", DEFAULT: "#a86b0c" },
      },
      fontFamily: {
        serif: ["Georgia", "Cambria", "Times New Roman", "serif"],
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
