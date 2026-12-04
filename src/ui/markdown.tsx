import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "./cn";

/** Agent-written markdown. Raw HTML is not rendered (react-markdown escapes it by default). */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("prose-steve", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ a: ({ href, children: linkChildren }) => <a href={href} target="_blank" rel="noreferrer noopener">{linkChildren}</a> }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
