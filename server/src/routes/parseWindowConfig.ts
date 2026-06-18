import type { ParsedQs } from "qs";
import { discoverWindows } from "../windows";
import { getActiveDir } from "../startupSource";
import type { WindowConfig } from "@shared/types";

// Parses ?pre=X&post=Y from a route's req.query.
// Returns null (→ 400) when:
//   - both are absent or "null"
//   - either has an unrecognised value (not in runtime-discovered windows)
export function parseWindowConfig(q: ParsedQs): WindowConfig | null {
	const dir = getActiveDir();
	if (!dir) return null;
	const { pre: preOffsets, post: postOffsets } = discoverWindows(dir);

	const preRaw = typeof q.pre === "string" ? q.pre : null;
	const postRaw = typeof q.post === "string" ? q.post : null;

	const pre: string | null = preRaw && preRaw !== "null" ? preRaw : null;
	const post: string | null = postRaw && postRaw !== "null" ? postRaw : null;

	if (pre !== null && !preOffsets.includes(pre)) return null;
	if (post !== null && !postOffsets.includes(post)) return null;
	if (pre === null && post === null) return null;

	return { pre, post };
}
