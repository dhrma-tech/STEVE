import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "./cn";

/** A path inside this app ("/c/…"), not a protocol-relative or external URL. */
const isAppPath = (href: string | undefined): href is string => !!href && href.startsWith("/") && !href.startsWith("//");

/**
 * Agent-written markdown. Raw HTML is not rendered (react-markdown escapes it by default). Links to app paths navigate
 * in place (Cofounder links the screens it talks about); everything else opens in a new tab.
 */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("prose-steve", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: linkChildren }) =>
            isAppPath(href) ? (
              <Link href={href}>{linkChildren}</Link>
            ) : (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {linkChildren}
              </a>
            )
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
