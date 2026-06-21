import type { ParsedQs } from "qs";
import { resolveWindows } from "../resolveWindows";
import type { WindowConfig } from "@shared/types";

// Parses ?pre=X&post=Y from a route's req.query.
// Returns null (→ 400) when:
//   - both are absent or "null"
//   - either has an unrecognised value (not in runtime-discovered windows)
//
// When `dataset` is provided, validates against that dataset's windows;
// otherwise falls back to getActiveDir() (the first dataset).
export function parseWindowConfig(
	q: ParsedQs,
	dataset?: string,
): WindowConfig | null {
	const { pre: preOffsets, post: postOffsets } = resolveWindows(dataset);
	if (preOffsets.length === 0 && postOffsets.length === 0) return null;

	const preRaw = typeof q.pre === "string" ? q.pre : null;
	const postRaw = typeof q.post === "string" ? q.post : null;

	const pre: string | null = preRaw && preRaw !== "null" ? preRaw : null;
	const post: string | null = postRaw && postRaw !== "null" ? postRaw : null;

	if (pre !== null && !preOffsets.includes(pre)) return null;
	if (post !== null && !postOffsets.includes(post)) return null;
	if (pre === null && post === null) return null;

	return { pre, post };
}
