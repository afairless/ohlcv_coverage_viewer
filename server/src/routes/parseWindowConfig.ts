import type { ParsedQs } from 'qs';
import {
  PRE_OFFSETS,
  POST_OFFSETS,
  type WindowConfig,
  type PreOffset,
  type PostOffset,
} from '@shared/types';

// Parses ?pre=X&post=Y from a route's req.query.
// Returns null (→ 400) when:
//   - both are absent or "null"
//   - either has an unrecognised value
export function parseWindowConfig(q: ParsedQs): WindowConfig | null {
  const preRaw = typeof q.pre === 'string' ? q.pre : null;
  const postRaw = typeof q.post === 'string' ? q.post : null;

  const pre: PreOffset | null =
    preRaw && preRaw !== 'null' ? (preRaw as PreOffset) : null;
  const post: PostOffset | null =
    postRaw && postRaw !== 'null' ? (postRaw as PostOffset) : null;

  if (pre !== null && !PRE_OFFSETS.includes(pre)) return null;
  if (post !== null && !POST_OFFSETS.includes(post)) return null;
  if (pre === null && post === null) return null;

  return { pre, post };
}
