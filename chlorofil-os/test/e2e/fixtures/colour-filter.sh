#!/bin/sh
# Colour utilities in src and the host-page fixtures (test/e2e/fixtures/host) name only contract tokens.
cd "$(dirname "$0")/../../.." && [ -d src ] || { echo "colour-filter: chlorofil-os/src not found"; exit 1; }
# Comments are stripped first (block and line; `//` after `:` is a URL, kept), so prose such as
# "shadow-root" in a doc comment is not read as a utility. SVG attribute and CSS property
# names in string literals (`stroke-width`, `fill-rule`, `stroke-linecap`, `stroke-linejoin` in the
# IconRef sanitiser, `border-radius`, `text-align` and `text-overflow` in the vanilla dev-probe's
# inline styles) are not utilities.
# core/browser/appHost.ts is left out; its `--color-text-*` / `--border-radius-*` strings
# are the MCP Apps standard style variables the host sends to an app frame, not utilities.
# `text-delta` is the assistant provider stream's event type (core/assistant/provider.ts),
# not a utility. Text-wrap and overflow utilities (`text-balance`, `text-pretty`, `text-wrap`,
# `text-nowrap`, `text-ellipsis`, `text-clip`), the box-sizing value `border-box` and the table
# gap `border-spacing-*` are no colours.
# Tailwind's own variables set as arbitrary properties (`[--tw-ring-shadow:0_0_#0000]`, which clear a
# tile shape's shadow and ring, decision 257) are stripped with the comments: they name no utility.
find src test/e2e/fixtures/host \( -name '*.ts' -o -name '*.tsx' \) ! -name appHost.ts | xargs perl -0777 -pe 's{/\*.*?\*/}{}gs; s{(?<![:"\x27])//[^\n]*}{}g; s{\[--tw-[a-z-]+:[^\]]*\]}{}g' \
  | grep -oE '\b(bg|text|border|ring|ring-offset|outline|fill|stroke|divide|caret|accent|placeholder|from|via|to|decoration|shadow)-[a-z]+(-[a-z0-9]+)*' \
  | sed -E 's/^(bg|text|border|ring-offset|ring|outline|fill|stroke|divide|caret|accent|placeholder|from|via|to|decoration|shadow)-//' \
  | sort -u \
  | grep -vE '^(xs|sm|base|lg|xl|2xl|3xl|left|center|right|start|end|b|t|l|r|x|y|none|inset|transparent|current|inherit|black|white|offset|dashed|solid|md)$' \
  | grep -vE '^(background|foreground|card|card-foreground|popover|popover-foreground|primary|primary-foreground|secondary|secondary-foreground|muted|muted-foreground|accent|accent-foreground|destructive|destructive-foreground|border|input|ring|chlorofil-(desktop|success|warning|info))$' \
  | grep -vE '^(y-0|l-0|r-0|t-0|b-0|offset-[0-9]+)$' \
  | sed -E 's/^[lrtbxy]-([a-z0-9])/\1/' \
  | grep -vE '^([0-9]+|collapse|separate)$' \
  | grep -vE '^(background|foreground|card|card-foreground|popover|popover-foreground|primary|primary-foreground|secondary|secondary-foreground|muted|muted-foreground|accent|accent-foreground|destructive|destructive-foreground|border|input|ring|chlorofil-(desktop|success|warning|info))$' \
  | grep -vE '^(width|radius|rule|linecap|linejoin|delta|align|overflow)$' \
  | grep -vE '^(balance|pretty|wrap|nowrap|ellipsis|clip|box)$' \
  | grep -vE '^spacing(-[xy])?(-[0-9]+)?$'
