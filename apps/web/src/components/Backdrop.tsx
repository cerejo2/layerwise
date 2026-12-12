/**
 * The page behind every screen but the tool: the landing's set, still (index.css → .lw-cove).
 * The pages stay calm; the landing is where things move. The page's own content sits above it
 * (z-index 1). The tool has none: its 3D view is the whole show there.
 */
export function Backdrop() {
  return <div aria-hidden="true" className="lw-cove pointer-events-none fixed inset-0 z-0" />;
}
