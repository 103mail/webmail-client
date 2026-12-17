import { Box, alpha, lighten, useTheme } from "@mui/material";
import { categoryColor } from "../../tasks/categories";

/** A category's colour, lighter on a dark background so that it can be read. */
export function useCategoryColor(): (name: string) => string {
  const dark = useTheme().palette.mode === "dark";
  return (name: string) => (dark ? lighten(categoryColor(name), 0.35) : categoryColor(name));
}

// A category as a small label in its colour.
export function CategoryLabel({ name }: { name: string }) {
  const color = useCategoryColor()(name);
  return (
    <Box
      component="span"
      sx={{
        display: "inline-block",
        px: 0.75,
        borderRadius: 1,
        lineHeight: "18px",
        fontSize: 11,
        fontWeight: 600,
        color,
        bgcolor: alpha(color, 0.14),
        maxWidth: 160,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        verticalAlign: "middle",
      }}
    >
      {name}
    </Box>
  );
}
