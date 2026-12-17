import { useState, useEffect, useCallback, useRef } from "react";
import {
  Alert,
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  Autocomplete,
  Chip,
} from "@mui/material";
import SendIcon from "@mui/icons-material/Send";
import DeleteIcon from "@mui/icons-material/Delete";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import { FileAttachments } from "./FileAttachments";
import { useSession } from "../auth/AuthContext";
import { useContacts } from "../api/hooks";
import { toUploads } from "../api/adapt";
import type { Contact } from "../types";
import { loadComposeDraft, saveComposeDraft, clearComposeDraft } from "../drafts";

interface ComposeScreenProps {
  folderId: string;
  onDiscard: () => void;
  onSent: () => void;
}

export function ComposeScreen({ folderId, onDiscard, onSent }: ComposeScreenProps) {
  const { api } = useSession();
  const { data: sampleContacts } = useContacts();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const draft = loadComposeDraft(folderId);
  const [to, setTo] = useState<Contact[]>(draft?.to ?? []);
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [showAttachments, setShowAttachments] = useState(false);
  const discardedRef = useRef(false);

  const saveDraft = useCallback(() => {
    if (!discardedRef.current) {
      saveComposeDraft(folderId, { to, subject, body });
    }
  }, [folderId, to, subject, body]);

  useEffect(() => {
    return () => saveDraft();
  }, [saveDraft]);

  useEffect(() => {
    const d = loadComposeDraft(folderId);
    setTo(d?.to ?? []);
    setSubject(d?.subject ?? "");
    setBody(d?.body ?? "");
    setAttachments([]);
    setShowAttachments(false);
  }, [folderId]);

  // POST /email/thread/{folderId} writes the canonical thread once and fans it
  // out to each subscriber's own projection. A recipient without an account is
  // onboarded by the server with a content-free invite (ADR 6); nothing here
  // has to know which recipients those are.
  const handleSend = async () => {
    if (to.length === 0) return;
    setSending(true);
    setError("");
    try {
      const threadId = await api.addThread(
        Number(folderId),
        subject,
        to.map((c) => c.email),
        body,
        await toUploads(attachments)
      );
      if (threadId === null) throw new Error("The server refused the message.");
      discardedRef.current = true; // the draft is sent, do not save it on unmount
      clearComposeDraft(folderId);
      setTo([]);
      setSubject("");
      setBody("");
      setAttachments([]);
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the message.");
    } finally {
      setSending(false);
    }
  };

  const handleDiscard = () => {
    discardedRef.current = true;
    clearComposeDraft(folderId);
    onDiscard();
  };

  return (
    <Box sx={{ height: "100%", overflow: "auto", bgcolor: "background.sunken" }}>
    <Box sx={{ px: { xs: 1, sm: 1.5 }, pt: 1.5, pb: 1, display: "flex", flexDirection: "column", gap: 1.5 }}>
      <Paper variant="outlined" sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.5 }}>
        {error && <Alert severity="error">{error}</Alert>}
        <Autocomplete
          multiple
          freeSolo
          autoSelect
          options={sampleContacts}
          getOptionLabel={(option) =>
            typeof option === "string" ? option : `${option.name} <${option.email}>`
          }
          filterSelectedOptions
          value={to}
          onChange={(_e, value) => {
            setTo(
              value.map((v) =>
                typeof v === "string" ? { name: v, email: v } : v
              )
            );
          }}
          isOptionEqualToValue={(option, value) =>
            typeof option === "string" || typeof value === "string"
              ? option === value
              : option.email === value.email
          }
          renderValue={(value, getItemProps) =>
            (value as Contact[]).map((contact, index) => {
              const { key, ...rest } = getItemProps({ index });
              return (
                <Chip
                  key={key}
                  label={contact.name === contact.email ? contact.email : contact.name}
                    {...rest}
                />
              );
            })
          }
          renderOption={(props, option) => {
            const { key, ...rest } = props;
            return (
              <li key={key} {...rest}>
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {option.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {option.email}
                  </Typography>
                </Box>
              </li>
            );
          }}
          renderInput={(params) => (
            <TextField {...params} label="To" placeholder="Add recipients…" sx={{ "& .MuiInputBase-root": { bgcolor: "background.paper" } }} />
          )}
        />

        <TextField
          label="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          fullWidth
          sx={{ "& .MuiInputBase-root": { bgcolor: "background.paper" } }}
        />

        <TextField
          placeholder="Write your message…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          fullWidth
          multiline
          minRows={5}
          sx={{ "& .MuiInputBase-root": { bgcolor: "background.paper" } }}
        />
        {/attach/i.test(body) && attachments.length === 0 && (
          <Alert severity="warning">
            It looks like you mentioned an attachment but haven't attached any files.
          </Alert>
        )}
        {(showAttachments || attachments.length > 0) && (
          <FileAttachments files={attachments} onChange={(files) => { setAttachments(files); if (files.length === 0) setShowAttachments(false); }} />
        )}

        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            variant="contained"
            startIcon={<SendIcon />}
            onClick={() => void handleSend()}
            disabled={to.length === 0 || sending}
          >
            {sending ? "Sending…" : "Send"}
          </Button>
          <Button
            variant="text"
            color="inherit"
            startIcon={<DeleteIcon />}
            onClick={handleDiscard}
          >
            Discard
          </Button>
          {!showAttachments && attachments.length === 0 && (
            <>
              <Box sx={{ flex: 1 }} />
              <Button
                variant="text"
                startIcon={<AttachFileIcon fontSize="small" />}
                onClick={() => setShowAttachments(true)}
                color="inherit"
              >
                Attach
              </Button>
            </>
          )}
        </Box>
      </Paper>
    </Box>
    </Box>
  );
}
