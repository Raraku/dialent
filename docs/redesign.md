# Redesign implementation

## Conversation attachments

Open conversation setup from an agent, then choose **Add attachment**.
The iPhone Files picker accepts PDFs, Word documents, JPEG/PNG/HEIC images,
and text files such as TXT, Markdown, CSV, TSV, JSON, YAML, and XML. The browser
preview accepts Word and text files. The iPhone extracts selectable PDF text
and uses on-device text recognition for scanned PDF pages and images.

Users can review, edit, and remove each excerpt before starting. Setup accepts
five files of up to 10 MB each, with up to 2,800 characters per file and 4,000
characters across all attachments. PDF extraction considers up to eight pages.
Longer sources show an excerpt label. Attachments share the existing model
context budget with the brief and notes.

Practice sends filenames and reviewed excerpts as reference material for the
opening and later turns. The excerpts stay available through pause and resume
and are discarded when the conversation ends. Files are read in place. There
is no database migration. Existing transcript and recap settings govern the
conversation that follows.

A standalone check using synthetic fixtures verified selectable PDFs, scanned
PDFs, and image text with Apple's frameworks.

## Save context from a conversation

Say “Remember that…” to save an existing fact, or ask the agent to create
something and save it for next time. For example, “Create a short checklist
and save it for next time.” The connected model uses the `save_context` tool
on explicit requests. Repartee confirms a successful local write aloud and can
reuse the note within the conversation and in later conversations with that
agent. The tool requires Chat Completions function calling support.

Each agent can keep six context notes of up to 500 characters each. They are
saved independently of the transcript preference and appear with their source
conversation in **Conversation memory**. Removing a note, deleting its source
conversation, resetting memory, or repurposing the agent clears it from future
context. Practice includes the notes that fit the model request budget. The app
uses the existing local session records.
