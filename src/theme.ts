// The client's theme: MUI's own light and dark, chosen by the user or by the
// system (the default), with CSS variables so that the switch needs no reload.

import { createTheme } from "@mui/material/styles";

declare module "@mui/material/styles" {
  interface CssThemeVariables {
    enabled: true;
  }
  interface TypeBackground {
    /** Behind cards and papers: the grey of the mail and chat panes. */
    sunken: string;
  }
}

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "data-mui-color-scheme" },
  colorSchemes: {
    light: { palette: { background: { sunken: "#f5f5f5" } } },
    dark: { palette: { background: { sunken: "#0b0b0b" } } },
  },
});
