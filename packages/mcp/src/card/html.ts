// The card's page. build.mjs bundles src/card/main.ts with the design tokens into one HTML file
// and puts it here as __LW_CARD_HTML__; the tests run on the source, without it.
declare const __LW_CARD_HTML__: string | undefined;

export const CARD_HTML: string =
  typeof __LW_CARD_HTML__ === 'string'
    ? __LW_CARD_HTML__
    : '<!doctype html><title>Layerwise</title><p>pnpm --filter layerwise-mcp build makes the card</p>';
