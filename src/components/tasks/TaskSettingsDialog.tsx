import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { TaskSettings } from "../../tasks/settings";

interface TaskSettingsDialogProps {
  settings: TaskSettings;
  onChange: (changes: Partial<TaskSettings>) => void;
  onClose: () => void;
}

// todo4win's settings window, without what only a Windows program has. A
// change takes effect at once, as in To Do.
const GROUPS: { title: string; items: [keyof TaskSettings, string][] }[] = [
  {
    title: "General",
    items: [
      ["confirmDelete", "Confirm before deleting"],
      ["addOnTop", "Add new tasks on top"],
      ["starredOnTop", "Move starred tasks to top"],
      ["completionSound", "Play completion sound"],
      ["dueTodayInMyDay", "Show \u201cdue today\u201d tasks in My Day"],
    ],
  },
  {
    title: "Notifications",
    items: [["reminders", "Show reminders"]],
  },
  {
    title: "Smart lists",
    items: [
      ["showImportant", "Important"],
      ["showPlanned", "Planned"],
      ["showAssigned", "Assigned to me"],
      ["showAll", "All"],
      ["showCompleted", "Completed"],
      ["autoHideEmpty", "Auto-hide empty smart lists"],
    ],
  },
];

export function TaskSettingsDialog({ settings, onChange, onClose }: TaskSettingsDialogProps) {
  const theme = useTheme();
  const fullScreen = !useMediaQuery(theme.breakpoints.up("sm"));
  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} fullWidth maxWidth="xs">
      <DialogTitle>Tasks settings</DialogTitle>
      <DialogContent>
        {GROUPS.map((g) => (
          <FormGroup key={g.title} sx={{ mb: 2 }}>
            <Typography
              variant="caption"
              sx={{ textTransform: "uppercase", letterSpacing: 0.6, color: "text.secondary", mb: 0.5 }}
            >
              {g.title}
            </Typography>
            {g.items.map(([key, label]) => (
              <FormControlLabel
                key={key}
                control={<Checkbox checked={settings[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />}
                label={label}
              />
            ))}
          </FormGroup>
        ))}
        <Typography variant="body2" color="textSecondary">
          These settings are kept in this browser. Light and dark are in the app's Settings.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  );
}
