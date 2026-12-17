import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";

interface NameDialogProps {
  title: string;
  label: string;
  initial: string;
  action: string;
  onClose: () => void;
  onSave: (name: string) => void;
}

// Asks for the name of a new list or group, or a new name for one.
export function NameDialog({ title, label, initial, action, onClose, onSave }: NameDialogProps) {
  const [name, setName] = useState(initial);
  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed);
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          margin="dense"
          label={label}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!name.trim()}>
          {action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
