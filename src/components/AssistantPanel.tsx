import { Bot, ChevronDown, Maximize2, Minimize2, Paperclip, Send, Sparkles } from "lucide-react";
import type { AssistantMessage, Attachment } from "../types";

interface AssistantPanelProps {
  expanded: boolean;
  messages: AssistantMessage[];
  prompt: string;
  attachments: Attachment[];
  busy: boolean;
  onPromptChange: (value: string) => void;
  onSubmit: () => void;
  onToggle: () => void;
  onAttach: (files: FileList | null) => void;
}

export function AssistantPanel({
  expanded,
  messages,
  prompt,
  attachments,
  busy,
  onPromptChange,
  onSubmit,
  onToggle,
  onAttach,
}: AssistantPanelProps) {
  return (
    <aside className={expanded ? "assistant expanded" : "assistant"} aria-label="AI assistant">
      <header className="assistant-head">
        <div>
          <span className="assistant-icon">
            <Bot size={18} />
          </span>
          <strong>AI Analyst</strong>
        </div>
        <button type="button" className="icon-button" onClick={onToggle} aria-label={expanded ? "Collapse chat" : "Expand chat"}>
          {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
      </header>
      <div className="assistant-body">
        <div className="quick-actions">
          <button type="button" onClick={() => onPromptChange("Flag partial vendor quotes and explain the lowest complete bid")}>
            <Sparkles size={15} /> Quote gaps
          </button>
          <button type="button" onClick={() => onPromptChange("Make a chart of vendor totals and quote coverage")}>
            <Sparkles size={15} /> Chart
          </button>
          <button type="button" onClick={() => onPromptChange("Change square feet units to SF")}>
            <Sparkles size={15} /> Units
          </button>
        </div>
        <div className="messages">
          {messages.map((message) => (
            <div key={message.id} className={`message ${message.role}`}>
              {message.text}
            </div>
          ))}
        </div>
        {attachments.length > 0 && (
          <div className="attachments">
            {attachments.map((attachment) => (
              <span key={attachment.id}>{attachment.name}</span>
            ))}
          </div>
        )}
      </div>
      <footer className="assistant-compose">
        <label className="icon-button attach-button" aria-label="Attach files">
          <Paperclip size={17} />
          <input
            type="file"
            multiple
            accept=".xlsx,.xls,.csv,.pdf,.txt,.md"
            onChange={(event) => onAttach(event.currentTarget.files)}
          />
        </label>
        <textarea
          aria-label="Ask AI"
          value={prompt}
          placeholder="Ask AI to clean units, fill values from attachments, flag partial quotes, or build a chart..."
          onChange={(event) => onPromptChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              onSubmit();
            }
          }}
        />
        <button type="button" className="send-button" onClick={onSubmit} disabled={busy || !prompt.trim()} aria-label="Send">
          {busy ? <ChevronDown size={18} /> : <Send size={18} />}
        </button>
      </footer>
    </aside>
  );
}
