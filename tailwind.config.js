/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        darkBox: {
          800: "#27272a",
          900: "#18181b",
        },
        darkBorder: {
          700: "#3f3f46",
        },
        darkText: {
          300: "#d4d4d8",
          400: "#a1a1aa",
        },
      },
      keyframes: {
        "fade-in-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "gradient-flow": {
          "0%": { backgroundPosition: "0% 50%" },
          "100%": { backgroundPosition: "200% 50%" },
        },
        "backdrop-in": { "0%": { opacity: "0" }, "100%": { opacity: "1" } },
      },
      animation: {
        "fade-in-up": "fade-in-up 320ms ease-out both",
        "gradient-flow": "gradient-flow 6s linear infinite",
        "backdrop-in": "backdrop-in 200ms ease-out both",
      },
    },
  },
  plugins: [],
};
