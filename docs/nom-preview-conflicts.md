# Nôm preview conflicts

A preview may contain semantic change rows or legacy character-level
diff rows. Both are validated before Confirm is enabled. A newer
server includes an opaque revision for a replace or reorder preview.
The client uses only the revision returned for the exact draft the
user is confirming.

If another edit intervened and the server reports a stale revision,
the form keeps the draft and asks for a fresh preview. It never
repeats the save automatically. An older server may omit the revision;
its saves retain the legacy behavior. A successful save with a
recovery-log warning is reported as saved, not as an unsaved change.
