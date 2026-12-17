import { useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import PersonRemoveOutlinedIcon from "@mui/icons-material/PersonRemoveOutlined";
import type { TaskList } from "../../tasks/model";

interface ShareDialogProps {
  list: TaskList;
  myAddresses: Set<string>;
  onAdd: (email: string) => Promise<boolean>;
  onRemove: (email: string) => Promise<void>;
  onLeave: () => void;
  onClose: () => void;
}

// Members of a list, and for its owner a way to add and remove them. A list
// can be shared with anyone on a Domain that does tasks (RFC 16.1).
export function ShareDialog({ list, myAddresses, onAdd, onRemove, onLeave, onClose }: ShareDialogProps) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ severity: "success" | "warning"; text: string } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const owner = list.ownerEmail.toLowerCase();
  const members = [...(list.members ?? [])].sort((a, b) =>
    a.email.toLowerCase() === owner ? -1 : b.email.toLowerCase() === owner ? 1 : 0,
  );
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const add = async () => {
    const address = email.trim();
    if (!valid || busy) return;
    setBusy(true);
    setNotice(null);
    const added = await onAdd(address);
    setBusy(false);
    if (added) {
      setEmail("");
      setNotice({ severity: "success", text: `${address} can now see and change this list.` });
    } else {
      setNotice({
        severity: "warning",
        text: `${address} was not added. The address does not exist, or its Domain does not do tasks. Your inbox has the details.`,
      });
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" fullScreen={fullScreen}>
      <DialogTitle>{list.isOwner ? "Share list" : "Members"}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
          {list.name}
        </Typography>
        <List dense disablePadding>
          {members.map((m) => {
            const isOwner = m.email.toLowerCase() === owner;
            const isMe = myAddresses.has(m.email.toLowerCase());
            return (
              <ListItem
                key={m.email}
                disableGutters
                secondaryAction={
                  list.isOwner && !isOwner ? (
                    <Tooltip title="Remove from list">
                      <IconButton edge="end" aria-label={`remove ${m.email}`} onClick={() => void onRemove(m.email)}>
                        <PersonRemoveOutlinedIcon />
                      </IconButton>
                    </Tooltip>
                  ) : undefined
                }
              >
                <ListItemAvatar>
                  <Avatar>{(m.name || m.email).charAt(0).toUpperCase()}</Avatar>
                </ListItemAvatar>
                <ListItemText
                  primary={`${m.name || m.email}${isMe ? " (you)" : ""}`}
                  secondary={[m.name ? m.email : "", isOwner ? "Owner" : ""].filter(Boolean).join(", ") || undefined}
                />
              </ListItem>
            );
          })}
        </List>
        {list.isOwner ? (
          <Box sx={{ display: "flex", gap: 1, mt: 2 }}>
            <TextField
              size="small"
              fullWidth
              type="email"
              label="Add by email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void add();
              }}
            />
            <Button variant="contained" disabled={!valid || busy} onClick={() => void add()}>
              Add
            </Button>
          </Box>
        ) : (
          <Typography variant="body2" color="textSecondary" sx={{ mt: 2 }}>
            Only {list.ownerName || list.ownerEmail} can add or remove members.
          </Typography>
        )}
        {notice && (
          <Alert severity={notice.severity} sx={{ mt: 2 }} onClose={() => setNotice(null)}>
            {notice.text}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        {!list.isOwner && (
          <Button color="error" onClick={() => setConfirmLeave(true)} sx={{ mr: "auto" }}>
            Leave list
          </Button>
        )}
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
      <Dialog open={confirmLeave} onClose={() => setConfirmLeave(false)}>
        <DialogTitle>Leave list</DialogTitle>
        <DialogContent>
          <Typography>
            You will no longer see "{list.name}". It goes on for its other members.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmLeave(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setConfirmLeave(false);
              onLeave();
            }}
          >
            Leave
          </Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
}
